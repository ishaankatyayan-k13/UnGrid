/* Minimal, uncompressed OOXML workbook writer. All text cells use inline strings. */
(function(root){
  const encode = s => new TextEncoder().encode(s);
  const crcTable = Array.from({length:256},(_,i)=>{
    let n=i;
    for(let j=0;j<8;j++) n=(n>>>1)^((n&1)?0xedb88320:0);
    return n>>>0;
  });
  function zip(files) {
    const parts=[], directory=[];
    let offset=0, centralSize=0;
    function header(size,signature) {
      const bytes=new Uint8Array(size), view=new DataView(bytes.buffer);
      view.setUint32(0,signature,true);
      return {bytes,u16:(p,n)=>view.setUint16(p,n,true),u32:(p,n)=>view.setUint32(p,n,true)};
    }
    for(const [path,xml] of Object.entries(files)) {
      const name=encode(path), data=encode(xml);
      let crc=0xffffffff;
      for(const byte of data) crc=(crc>>>8)^crcTable[(crc^byte)&255];
      crc=(~crc)>>>0;
      const local=header(30,0x04034b50);
      local.u16(4,20); local.u16(12,33); local.u32(14,crc); local.u32(18,data.length); local.u32(22,data.length); local.u16(26,name.length);
      parts.push(local.bytes,name,data);
      const central=header(46,0x02014b50);
      central.u16(4,20); central.u16(6,20); central.u16(14,33); central.u32(16,crc); central.u32(20,data.length); central.u32(24,data.length); central.u16(28,name.length); central.u32(42,offset);
      directory.push(central.bytes,name); centralSize+=46+name.length; offset+=30+name.length+data.length;
    }
    const end=header(22,0x06054b50), count=Object.keys(files).length;
    end.u16(8,count); end.u16(10,count); end.u32(12,centralSize); end.u32(16,offset);
    return new Blob([...parts,...directory,end.bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  }
  function workbook(s,safeText) {
    const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
    const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const pkg='http://schemas.openxmlformats.org/package/2006/relationships';
    const cellText=v=>{
      const safe=safeText(v);
      if(safe.length>32767) throw Error('Excel supports 32,767 characters per cell. Shorten this field in a copy of your CSV.');
      return safe.replace(/_x([a-f\d]{4})_/gi,'_x005F_x$1_').replace(/[\x00-\x08\x0b-\x1f\ufffe\uffff]/g,c=>'_x'+c.charCodeAt(0).toString(16).padStart(4,'0')+'_').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    };
    const rowXml=(row,i)=>'<row r="'+(i+1)+'">'+row.map((v,j)=>i && s.types[j]==='number' && /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(v)?'<c><v>'+v+'</v></c>':'<c t="inlineStr"><is><t xml:space="preserve">'+cellText(v)+'</t></is></c>').join('')+'</row>';
    return zip({
      '[Content_Types].xml':'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
      '_rels/.rels':'<Relationships xmlns="'+pkg+'"><Relationship Id="r1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>',
      'xl/workbook.xml':'<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><sheets><sheet name="Sheet" sheetId="1" r:id="r1"/></sheets></workbook>',
      'xl/_rels/workbook.xml.rels':'<Relationships xmlns="'+pkg+'"><Relationship Id="r1" Type="'+rel+'/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
      'xl/worksheets/sheet1.xml':'<worksheet xmlns="'+ns+'"><sheetData>'+rowXml(s.headers,0)+s.rows.map((r,i)=>rowXml(r,i+1)).join('')+'</sheetData></worksheet>'
    });
  }
  if(typeof module!=='undefined') module.exports=workbook;
  else {root.makeWorkbook=workbook;root.zipDocuments=zip;}
})(globalThis);


