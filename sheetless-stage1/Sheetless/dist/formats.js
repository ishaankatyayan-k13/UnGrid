'use strict';
function delimited(rows,separator){
  return rows.map(row=>row.map(value=>'"'+String(value).replaceAll('"','""')+'"').join(separator)).join('\r\n');
}
function saveBlob(blob,name){
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
function checkExcelArchive(buffer){
  const view=new DataView(buffer);let end=buffer.byteLength-22;
  while(end>=Math.max(0,buffer.byteLength-65557)&&view.getUint32(end,true)!==0x06054b50)end--;
  if(end<0||view.getUint32(end,true)!==0x06054b50)throw Error('Choose an unencrypted .xlsx workbook, or save the sheet as CSV.');
  let offset=view.getUint32(end+16,true),unpacked=0;
  const count=view.getUint16(end+10,true);
  if(count>2000)throw Error('This workbook contains too many parts. Export one sheet as CSV.');
  for(let i=0;i<count;i++){
    if(offset+46>view.byteLength||view.getUint32(offset,true)!==0x02014b50)throw Error('The workbook directory is damaged. Save a fresh copy.');
    unpacked+=view.getUint32(offset+24,true);
    if(unpacked>16000000)throw Error('The expanded workbook exceeds 16 MB. Import a smaller sheet.');
    offset+=46+view.getUint16(offset+28,true)+view.getUint16(offset+30,true)+view.getUint16(offset+32,true);
  }
}
function importExcel(buffer){
  checkExcelArchive(buffer);
  const wb=XLSX.read(buffer,{type:'array',cellFormula:true,cellText:true});
  const ws=wb.Sheets[wb.SheetNames[0]];
  if(!ws?.['!ref'])throw Error('The first worksheet is empty.');
  const range=XLSX.utils.decode_range(ws['!ref']);
  if(range.e.r-range.s.r>50000||range.e.c-range.s.c>=256||(range.e.r-range.s.r+1)*(range.e.c-range.s.c+1)>750000)throw Error('Use a smaller first worksheet, or export the needed columns as CSV.');
  const rows=[];
  for(let i=range.s.r;i<=range.e.r;i++){
    const row=[];
    for(let j=range.s.c;j<=range.e.c;j++){
      const c=ws[XLSX.utils.encode_cell({r:i,c:j})];
      if(c?.t==='e'||(c?.f && c.v==null))throw Error('Fix or paste values for the formula at '+XLSX.utils.encode_cell({r:i,c:j})+' and reimport.');
      row.push(c==null?'':String(c.w??c.v??''));
    }
    rows.push(row);
  }
  return parseTable(delimited(rows,','));
}
function wordDocument(s){
  const esc=v=>v.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const ns='http://schemas.openxmlformats.org/';
  const p=v=>'<w:p><w:r><w:t xml:space="preserve">'+esc(v)+'</w:t></w:r></w:p>';
  const table=[s.headers,...s.rows].map(row=>'<w:tr>'+row.map(v=>'<w:tc>'+p(v)+'</w:tc>').join('')+'</w:tr>').join('');
  const fields=zipDocuments({'[Content_Types].xml':'<Types xmlns="'+ns+'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>','_rels/.rels':'<Relationships xmlns="'+ns+'package/2006/relationships"><Relationship Id="rId1" Type="'+ns+'officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>','word/document.xml':'<w:document xmlns:w="'+ns+'wordprocessingml/2006/main"><w:body>'+p(state.name)+'<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/></w:tblPr><w:tblGrid>'+s.headers.map(()=>'<w:gridCol/>').join('')+'</w:tblGrid>'+table+'</w:tbl><w:sectPr/></w:body></w:document>'});
  return new Blob([fields],{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'});
}
async function pngPage(s){
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  const rows=[s.headers,...s.rows.slice(page*size,(page+1)*size)];
  ctx.font='16px sans-serif';
  const widths=s.headers.map((_,j)=>Math.max(92,...rows.map(r=>ctx.measureText(r[j]).width+24)));
  const w=Math.ceil(widths.reduce((a,b)=>a+b,0));
  if(w>8000||rows.some(r=>r.some(v=>/[\r\n]/.test(v))))throw Error('This view is too wide or has multiline text. Use Word or Excel to preserve the full table.');
  canvas.width=w;canvas.height=64+rows.length*36;ctx.fillStyle='#fff';ctx.fillRect(0,0,w,canvas.height);ctx.fillStyle='#164639';ctx.font='bold 22px sans-serif';ctx.fillText(state.name,12,38);
  rows.forEach((row,i)=>{const y=64+36*i;ctx.fillStyle=i===0?'#214d40':i%2?'#f3f7f3':'#fff';ctx.fillRect(0,y,w,36);ctx.fillStyle=i===0?'#fff':'#173d30';ctx.font='16px sans-serif';let x=12;row.forEach((v,j)=>{ctx.fillText(v,x,y+24);x+=widths[j];});});
  return new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Image export failed. Try a smaller sheet.')),'image/png'));
}
$('export').onclick=()=>{
  openDialog('Export sheet');body.append(el('p',state.name+' · '+state.sheet.rows.length+' rows'));
  const choices=[['Excel workbook','.xlsx',()=>makeWorkbook(state.sheet,safeText)],['CSV file','.csv',()=>new Blob(['\uFEFF'+delimited([state.sheet.headers.map(safeText),...state.sheet.rows.map(r=>r.map((v,j)=>state.sheet.types[j]==='number'?v:safeText(v)))],',')],{type:'text/csv;charset=utf-8'})],['Word document','.docx',()=>wordDocument(state.sheet)],['PNG of current page','.png',()=>pngPage(state.sheet)]];
  const list=el('div',undefined,'choiceList');for(const [title,suffix,make] of choices)list.append(button(title,async()=>{try{saveBlob(await make(),state.name.replace(/\.(csv|xlsx)$/i,'')+suffix);close();notice('Exported '+title+'.');}catch(e){error(e);}}));
  list.append(button('Copy table with headers',async()=>{try{await navigator.clipboard.writeText(delimited([state.sheet.headers,...state.sheet.rows].map(r=>r.map(safeText)),'\t'));close();notice('Copied the table.');}catch{error(Error('Clipboard access was unavailable. Use the CSV export.'));}}));body.append(list);
};


$('downloadExcel').onclick = () => ExcelDownload.deliver($('downloadExcel'), () => {
  if (!state.excel) {
    ExcelDownload.checkSize([[state.sheet.headers], state.sheet.rows]);
    return makeWorkbook(state.sheet, safeText);
  }
  const source = window.sheetlessExcel.read();
  return ExcelDownload.encodeBook(ExcelDownload.fromWorkspace(source).book);
});
