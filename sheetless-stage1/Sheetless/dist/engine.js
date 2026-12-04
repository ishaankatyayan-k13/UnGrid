(function (root) {
  'use strict';
  const fail = message => { throw new Error(message); };
  const norm = value => value.trim().toLowerCase();
  const decimal = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/;
  function numeric(value) {
    return decimal.test(value) && value.replace(/[-.]/g, '').length <= 15;
  }
  function parseTable(input, delimiter = ',') {
    const text = input.replace(/^\uFEFF/, '');
    if (text.length > 4_000_000) fail('This file is too large. Split it into files under 4 MB.');
    const records = [];
    let row = [], value = '', quoted = false, closed = false, ended = true;
    function endRow() {
      row.push(value);
      if (row.length > 1 || row[0] !== '') records.push(row);
      if (records.length > 50001) fail('Split the file into sheets of 50,000 rows or fewer.');
      row = []; value = ''; closed = false; ended = true;
    }
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      ended = false;
      if (quoted) {
        if (c !== '"') value += c;
        else if (text[i + 1] === '"') { value += '"'; i++; }
        else { quoted = false; closed = true; }
      } else if (c === delimiter) {
        row.push(value); value = ''; closed = false;
        if (row.length >= 256) fail('Use at most 256 columns per sheet.');
      } else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        endRow();
      } else if (c === '"' && !value && !closed) quoted = true;
      else if (closed || c === '"') fail('Check the quotation marks near record ' + (records.length + 1) + '. Quote the whole field and double any quotes inside it.');
      else value += c;
    }
    if (quoted) fail('A quoted field is unfinished. Close the quotation mark and import again.');
    if (!ended) endRow();
    const headers = records.shift();
    if (!headers || headers.some(h => !h.trim()) || new Set(headers.map(norm)).size !== headers.length)
      fail('Give every column a non-empty, unique header in the first row.');
    const bad = records.findIndex(r => r.length !== headers.length);
    if (bad >= 0) fail('Record ' + (bad + 2) + ' has ' + records[bad].length + ' fields. It needs ' + headers.length + '. Check its separators and quotes.');
    const types = headers.map((h, i) => {
      const values = records.map(r => r[i]).filter(v => v !== '');
      const identifier = /(?:\bid\b|code|postal|zip|phone|sku|account|identifier)/i.test(h.replace(/_/g,' '));
      return !identifier && values.length && values.every(numeric) ? 'number' : 'text';
    });
    return { headers, types, rows: records };
  }
  function interpret(command, sheet) {
    const q = command.trim().replace(/^(?:please\s+|can you\s+)/i,'').replace(/[?.!]$/,'').trim();
    let m;
    if ((m = /^(?:convert|change) (.+?) to (numbers?|text)$/i.exec(q)))
      return {action:'convert',column:m[1],type:/number/i.test(m[2])?'number':'text'};
    if ((m = /^(?:show|keep)(?: only)? (?:the )?rows where (.+?) (?:is|equals|=) (.+)$/i.exec(q)))
      return {action:'filter',column:m[1],equals:m[2]};
    if ((m = /^(?:sort|order|arrange)\s+(?:the (?:rows|data)\s+)?(?:by\s+)?(.+?)\s+(?:from\s+)?(highest to lowest|largest to smallest|high to low|z to a|lowest to highest|smallest to largest|low to high|a to z)$/i.exec(q)))
      return {action:'sort',column:m[1],direction:/^(highest|largest|high|z)/i.test(m[2])?'desc':'asc'};
    if ((m = /^(?:convert|change|make)\s+(.+?)\s+(?:to\s+)?(uppercase|lowercase|upper case|lower case)$/i.exec(q)))
      return {action:'case',column:m[1],mode:m[2].toLowerCase().startsWith('upper')?'upper':'lower'};
    if ((m = /^(?:filter|show only)\s+(.+?)\s+(?:equals|is|=)\s*(.+)$/i.exec(q))) return {action:'filter',column:m[1],equals:m[2]};
    if ((m = /^show only (.+) (.+)$/i.exec(q))) return {action:'filter',column:m[2],equals:m[1]};
    if ((m = /^sort (?:by )?(.+?)(?: (ascending|descending|asc|desc|highest first|lowest first))?$/i.exec(q))) return {action:'sort',column:m[1],direction:/desc|highest/i.test(m[2] || '')?'desc':'asc'};
    if ((m = /^(?:total|sum) (.+?) by (.+)$/i.exec(q))) return {action:'group',column:m[1],by:m[2]};
    if ((m = /^(?:clean|trim)(?:\s+(.+))?$/i.exec(q))) return {action:'clean',column:m[1] || '*'};
    fail('Try “filter Region equals North”, “sort Amount descending”, “total Amount by Customer”, or “clean Customer”.');
  }
  function execute(s, a) {
    if(a?.action==='convert'){
      const i=s.headers.findIndex(h=>norm(h)===norm(a.column));
      if(i<0 || !['number','text'].includes(a.type))fail('Choose an existing column and convert it to numbers or text.');
      const types=s.types.slice();types[i]=a.type;
      if(a.type==='text')return {...s,types};
      const rows=s.rows.map((row,n)=>{
        const raw=row[i].trim(),v=raw.replace(/^([+-]?)[£€$₹]\s*/, '$1').replace(/^\+/,'');
        if(raw && !/^-?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(v))fail('Row '+(n+2)+' contains a value that cannot be converted to a number.');
        const number=v.replace(/,/g,'').replace(/^(-?)0+(?=\d)/,'$1');
        if(number && !numeric(number))fail('Row '+(n+2)+' exceeds the supported numeric precision.');
        const copy=row.slice();copy[i]=number;return copy;
      });
      return {...s,rows,types};
    }
    if(a?.action==='appendRow'){
      if(s.rows.length>=50000)fail('The sheet already contains 50,000 rows.');
      return {...s,rows:[...s.rows,s.headers.map(()=> '')]};
    }
    if(a?.action==='appendColumn'){
      if(s.headers.length>=256 || typeof a.name!=='string' || !a.name.trim() || s.headers.some(h=>norm(h)===norm(a.name)))fail('Use a unique column name, up to 256 columns per sheet.');
      return {headers:[...s.headers,a.name.trim()],types:[...s.types,'text'],rows:s.rows.map(r=>[...r,''])};
    }
    if(a?.action==='case'){
      const i=s.headers.findIndex(h=>norm(h)===norm(a.column));
      if(i<0 || s.types[i]!=='text' || !['upper','lower'].includes(a.mode))fail('Choose a text column to change its capitalization.');
      return {...s,rows:s.rows.map(row=>row.map((v,j)=>j!==i?v:a.mode==='upper'?v.toUpperCase():v.toLowerCase()))};
    }
    if(a?.action==='edit'){
      const i=s.headers.indexOf(a.column);
      if(i<0 || !Number.isInteger(a.row) || a.row<0 || a.row>=s.rows.length || typeof a.value!=='string')fail('Choose an existing data cell to edit.');
      const rows=s.rows.slice();rows[a.row]=rows[a.row].slice();rows[a.row][i]=a.value;
      const types=s.types.slice();if(types[i]==='number' && a.value!=='' && !numeric(a.value))types[i]='text';
      return {...s,rows,types};
    }
    if(a?.action==='match'){
      const other=a.lookup, left=s.headers.indexOf(a.column), right=other?.headers?.indexOf(a.by);
      if(left<0 || !Number.isInteger(right) || right<0 || !Array.isArray(other.rows))fail('The match key is missing. Choose a column present in both files.');
      const indexes=other.headers.map((_,j)=>j).filter(j=>j!==right);
      const headers=[...s.headers], types=[...s.types];
      for(const j of indexes){
        let h=other.headers[j];while(headers.some(x=>norm(x)===norm(h)))h+=' (matched)';
        headers.push(h);types.push(other.types[j]);
      }
      if(headers.length>256)fail('The matched sheet would exceed 256 columns. Remove unused lookup columns first.');
      const lookup=new Map();
      for(const row of other.rows){const k=norm(row[right]);if(!k)continue;if(!lookup.has(k))lookup.set(k,[]);lookup.get(k).push(row);}
      const rows=[];
      for(const row of s.rows){
        for(const hit of lookup.get(norm(row[left]))||[null]){
          if(rows.length>=50000 || (rows.length+1)*headers.length>1500000)fail('This match would create too many cells. Filter the sheet or remove duplicate lookup keys.');
          rows.push([...row,...indexes.map(j=>hit?hit[j]:'')]);
        }
      }
      return {headers,types,rows};
    }
    const fields = {filter:['column','equals'], sort:['column','direction'], group:['column','by'], clean:['column']};
    if (!a || !Object.hasOwn(fields,a.action) || Object.keys(a).length !== fields[a.action].length+1 || !fields[a.action].every(k=>Object.hasOwn(a,k) && typeof a[k]==='string')) fail('This command needs a supported action. Try a suggested command.');
    function index(name) {
      const i = s.headers.findIndex(h => norm(h) === norm(name));
      if(i < 0) fail('Column “' + name + '” was not found. Use a header shown in the sheet.');
      return i;
    }
    const i = a.action==='clean' && a.column==='*' ? -1 : index(a.column);
    if (a.action==='filter') return {...s,rows:s.rows.filter(r=>norm(r[i])===norm(a.equals))};
    if (a.action==='clean') return {...s,rows:s.rows.map(r=>r.map((v,j)=>(i===-1||i===j) && s.types[j]==='text'?v.trim():v))};
    if (a.action==='sort') {
      if (!['asc','desc'].includes(a.direction)) fail('Choose ascending or descending order.');
      const sign = a.direction==='asc'?1:-1;
      return {...s,rows:[...s.rows].sort((x,y)=>{
        if(x[i]==='' || y[i]==='') return Number(x[i]==='')-Number(y[i]==='');
        return sign*(s.types[i]==='number'?Number(x[i])-Number(y[i]):x[i].localeCompare(y[i]));
      })};
    }
    const by = index(a.by);
    if (s.types[i]!=='number') fail('Totals need a numeric column. Check for currency symbols, mixed text, or extra spaces.');
    const totals = new Map();
    let digits = 0;
    for(const r of s.rows) digits = Math.max(digits,(r[i].split('.')[1] || '').length);
    for(const r of s.rows) {
      const [whole, fraction='']=(r[i] || '0').split('.');
      const n=BigInt(whole+fraction.padEnd(digits,'0'));
      totals.set(r[by],(totals.get(r[by]) || 0n)+n);
    }
    const rows = [...totals].map(([key,n])=>{
      let v=(n<0n?-n:n).toString().padStart(digits+1,'0');
      if(digits) v=v.slice(0,-digits)+'.'+v.slice(-digits);
      return [key,(n<0n?'-':'')+v];
    });
    let label='Total '+s.headers[i];
    if(norm(label)===norm(s.headers[by])) label+=' (sum)';
    return {headers:[s.headers[by],label],types:[s.types[by],rows.every(r=>numeric(r[1]))?'number':'text'],rows};
  }
  function safeText(value) { return /^[\s\uFEFF]*[=+@-]/.test(value) ? "'"+value : value; }
  const api={parseTable,interpret,execute,safeText};
  if(typeof module!=='undefined') module.exports=api;
  else root.SheetEngine=api;
})(globalThis);

