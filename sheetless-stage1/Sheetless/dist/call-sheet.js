'use strict';
function meetingWorkbook(owner, publish, report) {
  const pageSize = 25;
  const column = index => XLSX.utils.encode_col(index);
  const address = (r,c) => column(c)+(r+1);
  let book, slide, row=1, col=0, offset=0, query='', order=0, sortCol=0;
  let prior=[], future=[], dirty=false;
  if(owner){
    const saved=state.callBook;
    book=saved && saved.sheet===state.sheet ? structuredClone(saved.book) : {
      cells:[state.sheet.headers,...state.sheet.rows].map(r=>r.slice()), styles:{}, formulas:{}
    };
    row=Math.min(row,book.cells.length-1);
  }
  const root=el('section',undefined,'callSheet'), title=el('strong'), marker=el('span');
  const banner=el('div',undefined,'bookBanner');
  banner.append(el('span','▦','bookIcon'),title,marker);
  const tools=el('div',undefined,'sheetRibbon'), bar=el('div',undefined,'formulaBar');
  const ref=el('input'), input=el('input'), scroll=el('div',undefined,'bookScroll'), grid=el('table');
  ref.setAttribute('aria-label','Cell address');input.setAttribute('aria-label','Cell value or formula');
  ref.readOnly=input.readOnly=!owner;
  bar.append(ref,el('i','ƒx'),input);scroll.append(grid);
  const foot=el('div',undefined,'bookFoot'), status=el('span');
  root.append(banner,tools,bar,scroll,foot);
  function value(r,c,visited=new Set()){
    const key=address(r,c), raw=book.cells[r]?.[c]??'', formula=book.formulas[key];
    if(!formula)return raw;
    if(visited.has(key)||visited.size>64)return '#CIRC!';
    const next=new Set(visited).add(key);
    const m=/^=(SUM|AVERAGE|MIN|MAX|COUNT)\(([A-Z]+[1-9]\d*):([A-Z]+[1-9]\d*)\)$/i.exec(formula);
    if(m){
      const a=XLSX.utils.decode_cell(m[2].toUpperCase()), b=XLSX.utils.decode_cell(m[3].toUpperCase());
      let sum=0,count=0,min=Infinity,max=-Infinity;
      for(let i=Math.min(a.r,b.r);i<=Math.min(book.cells.length-1,Math.max(a.r,b.r));i++)
        for(let j=Math.min(a.c,b.c);j<=Math.min(book.cells[0].length-1,Math.max(a.c,b.c));j++){
          const v=value(i,j,next);if(v.startsWith('#') && book.formulas[address(i,j)])return v;
          if(v.trim()===''||!Number.isFinite(Number(v)))continue;
          const n=Number(v);sum+=n;count++;min=Math.min(min,n);max=Math.max(max,n);
        }
      return String(({SUM:sum,COUNT:count,MIN:count?min:0,MAX:count?max:0,AVERAGE:count?sum/count:'#DIV/0!'})[m[1].toUpperCase()]);
    }
    const expr=/^=\s*([A-Z]+[1-9]\d*|-?\d+(?:\.\d+)?)\s*(?:([+*/-])\s*([A-Z]+[1-9]\d*|-?\d+(?:\.\d+)?))?\s*$/i.exec(formula);
    if(!expr)return '#FORMULA!';
    function operand(token){
      if(!/^[a-z]/i.test(token))return Number(token);
      const {r,c}=XLSX.utils.decode_cell(token.toUpperCase());return value(r,c,next);
    }
    const a=operand(expr[1]), b=expr[3]?operand(expr[3]):0;
    for(const n of [a,b])if(String(n).startsWith('#'))return String(n);
    if(!expr[2])return String(a);
    const x=Number(a),y=Number(b);
    if(!Number.isFinite(x)||!Number.isFinite(y))return '#VALUE!';
    return String(({'+':x+y,'-':x-y,'*':x*y,'/':y?x/y:'#DIV/0!'})[expr[2]]);
  }
  function snapshot(){
    const indices=book.cells.map((_,i)=>i).slice(1).filter(i=>!query||book.cells[i].some((_,j)=>value(i,j).toLowerCase().includes(query)));
    if(order)indices.sort((a,b)=>order*value(a,sortCol).localeCompare(value(b,sortCol),undefined,{numeric:true}));
    offset=Math.min(offset,Math.max(0,Math.floor((indices.length-1)/pageSize)*pageSize));
    return {revision:crypto.randomUUID(),name:state.name,width:book.cells[0].length,selected:address(row,col),
      offset,count:indices.length,rows:[0,...indices.slice(offset,offset+pageSize)].map(i=>({number:i+1,cells:book.cells[i].map((_,j)=>{
        const k=address(i,j);const style=book.styles[k]||0, raw=value(i,j);
        let display=raw;
        if(raw.trim() && Number.isFinite(Number(raw))){
          if(style&16)display=Number(raw).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2});
          if(style&32)display=Number(raw).toLocaleString(undefined,{style:'percent',maximumFractionDigits:2});
        }
        return [display,book.formulas[k]||book.cells[i][j],style];
      })}))};
  }
  function draw(data){
    if(!data)return;
    slide=data;title.textContent=data.name;marker.textContent=owner?'Presenting':'Following presenter';
    ref.value=data.selected;input.value='';grid.replaceChildren();
    const head=grid.createTHead().insertRow();head.append(el('th',''));
    for(let i=0;i<data.width;i++)head.append(el('th',column(i)));
    const body=grid.createTBody();
    for(const line of data.rows){
      const tr=body.insertRow();tr.append(el('th',String(line.number)));
      line.cells.forEach(([display,raw,style],j)=>{
        const cell=tr.insertCell(),key=address(line.number-1,j);
        cell.textContent=display;
        if(style&1)cell.style.fontWeight='bold';if(style&2)cell.style.fontStyle='italic';
        if(style&4)cell.style.textDecoration='underline';if(style&8)cell.style.backgroundColor='#fff0aa';
        if(key===data.selected){cell.className='picked';input.value=raw;if(owner)tools.querySelector('select').value=style&48;}
        if(owner){
          cell.onclick=()=>{
            grid.querySelector('.picked')?.classList.remove('picked');cell.classList.add('picked');
            row=line.number-1;col=j;ref.value=key;input.value=raw;formatForSelection(style);
            slide={...slide,selected:key,revision:crypto.randomUUID()};publish(slide);scroll.focus();
          };
          cell.ondblclick=()=>{input.focus();input.select();};
        }
      });
    }
    status.textContent=data.count?(data.offset+1)+'–'+Math.min(data.count,data.offset+pageSize)+' of '+data.count+' rows':'0 rows';
  }
  function formatForSelection(style){tools.querySelector('select').value=style&48;}
  function refresh(){draw(snapshot());publish(slide);}
  function edit(change){
    prior.push(structuredClone(book));if(prior.length>20)prior.shift();future=[];change();dirty=true;refresh();
  }
  function commit(text){
    const k=address(row,col);
    if(row===0 && (!text.trim()||book.cells[0].some((h,j)=>j!==col&&h.trim().toLowerCase()===text.trim().toLowerCase()))){report('Enter a unique, nonempty column name.');return;}
    if(text===(book.formulas[k]??book.cells[row][col]))return;
    edit(()=>{delete book.formulas[k];if(row && text.startsWith('='))book.formulas[k]=text;
      book.cells[row][col]=text;});
  }
  function restore(from,to){
    if(!from.length)return;
    to.push(book);book=from.pop();row=Math.min(row,book.cells.length-1);col=Math.min(col,book.cells[0].length-1);dirty=true;refresh();
  }
  function move(r,c){
    if(r<0||c<0||r>=book.cells.length||c>=book.cells[0].length)return;
    if(r && (query||order)){query='';filter.value='';order=0;}
    row=r;col=c;offset=Math.floor(Math.max(0,r-1)/pageSize)*pageSize;refresh();
    grid.querySelector('.picked')?.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  const filter=el('input');
  if(owner){
    scroll.tabIndex=0;
    const cmd=(name,fn,label=name)=>{const b=button(name,fn);b.title=label;b.setAttribute('aria-label',label);tools.append(b);return b;};
    cmd('Undo',()=>restore(prior,future));cmd('Redo',()=>restore(future,prior));
    for(const [label,name,flag] of [['B','Bold',1],['I','Italic',2],['U','Underline',4],['Fill','Highlight cell',8]])
      cmd(label,()=>edit(()=>{const k=address(row,col);book.styles[k]=(book.styles[k]||0)^flag;}),name);
    cmd('Σ',()=>{if(row<2){report('Select a cell below the numbers to total.');return;}commit('=SUM('+address(1,col)+':'+address(row-1,col)+')');},'AutoSum');
    const format=el('select');format.setAttribute('aria-label','Number format');
    for(const [label,n] of [['General',0],['Number',16],['Percentage',32]]){
      const option=el('option',label);option.value=n;format.append(option);
    }
    format.onchange=()=>edit(()=>{const key=address(row,col);book.styles[key]=((book.styles[key]||0)&15)|Number(format.value);});tools.append(format);
    cmd('+ Row',()=>{if(book.cells.length>50000)return report('Row limit reached.');query='';filter.value='';order=0;edit(()=>{book.cells.push(Array(book.cells[0].length).fill(''));row=book.cells.length-1;offset=Math.floor((row-1)/pageSize)*pageSize;});});
    cmd('+ Column',()=>{if(book.cells[0].length>=256)return report('Column limit reached.');edit(()=>{col=book.cells[0].length;let h='Column '+column(col);while(book.cells[0].some(v=>v.toLowerCase()===h.toLowerCase()))h+=' 1';book.cells.forEach((r,i)=>r.push(i?'':h));});});
    for(const [name,dir] of [['Sort A–Z',1],['Sort Z–A',-1]])cmd(name,()=>{sortCol=col;order=dir;offset=0;row=0;refresh();});
    filter.type='search';filter.placeholder='Filter rows';filter.setAttribute('aria-label','Filter rows');
    filter.oninput=()=>{query=filter.value.trim().toLowerCase();offset=0;row=0;refresh();};tools.append(filter);
    cmd('Download .xlsx',()=>{
      const ws=XLSX.utils.aoa_to_sheet(book.cells.map((r,i)=>r.map((_,j)=>{
        const v=value(i,j);return i && /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(v)?Number(v):v;
      })));
      for(const [k,style] of Object.entries(book.styles)){if(ws[k] && (style&48))ws[k].z=style&32?'0.00%':'#,##0.00';}
      for(const k of Object.keys(book.formulas)){const target=ws[k];if(target && !String(target.v).startsWith('#')){target.f=book.formulas[k].slice(1);if(Number.isFinite(Number(target.v))){target.t='n';target.v=Number(target.v);}}}
      const file=XLSX.utils.book_new();XLSX.utils.book_append_sheet(file,ws,'Sheet1');XLSX.writeFile(file,state.name+'.xlsx');
    });
    input.onchange=()=>commit(input.value);
    input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();commit(input.value);scroll.focus();}if(e.key==='Escape'){input.value=book.formulas[address(row,col)]??book.cells[row][col];scroll.focus();}};
    ref.onkeydown=e=>{if(e.key==='Enter'){const key=ref.value.trim().toUpperCase();if(/^[A-Z]{1,3}[1-9]\d*$/.test(key)){const dest=XLSX.utils.decode_cell(key);move(dest.r,dest.c);}ref.value=address(row,col);scroll.focus();}};
    scroll.oncopy=e=>{e.clipboardData.setData('text/plain',book.formulas[address(row,col)]??book.cells[row][col]);e.preventDefault();};
    scroll.onpaste=e=>{
      e.preventDefault();
      const text=e.clipboardData.getData('text/plain').replace(/\r\n?/g,'\n').replace(/\n$/,'');
      const block=text.split('\n').map(line=>line.split('\t'));
      if(block.length===1&&block[0].length===1){commit(text);return;}
      if(row+block.length>book.cells.length || block.some(line=>col+line.length>book.cells[0].length)){report('Add rows or columns to fit the pasted cells.');return;}
      if(!row){const names=book.cells[0].slice();names.splice(col,block[0].length,...block[0]);const keys=names.map(h=>h.trim().toLowerCase());if(keys.includes('')||new Set(keys).size!==keys.length){report('Column names must be unique and nonempty.');return;}}
      edit(()=>block.forEach((line,i)=>line.forEach((v,j)=>{
        const r=row+i,c=col+j,k=address(r,c);book.cells[r][c]=v;delete book.formulas[k];
        if(r && v.startsWith('='))book.formulas[k]=v;
      })));
    };
    scroll.onkeydown=e=>{
      if((e.ctrlKey||e.metaKey)&&['z','y'].includes(e.key.toLowerCase())){
        e.preventDefault();const redo=e.shiftKey||e.key.toLowerCase()==='y';restore(redo?future:prior,redo?prior:future);return;
      }
      const delta={ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1],Tab:[0,e.shiftKey?-1:1]};
      if(delta[e.key]){e.preventDefault();move(row+delta[e.key][0],col+delta[e.key][1]);}
      else if(e.key==='Enter'||e.key==='F2'){e.preventDefault();input.focus();input.select();}
      else if(e.key==='Delete'){commit('');}
      else if(e.key.length===1&&!e.ctrlKey&&!e.metaKey&&!e.altKey){input.focus();input.value=e.key;e.preventDefault();}
    };
  }else tools.hidden=true;
  foot.append(el('strong','Sheet1'),status);
  if(owner)for(const [label,dir] of [['Previous',-1],['Next',1]])foot.append(button(label,()=>{offset=Math.max(0,offset+dir*pageSize);row=0;refresh();}));
  if(owner)draw(snapshot());else title.textContent='Opening shared worksheet…';
  function save(){
    if(!owner||!dirty)return;
    const rows=book.cells.slice(1).map((r,i)=>r.map((_,j)=>value(i+1,j)));
    const sheet={headers:book.cells[0].slice(),rows,types:book.cells[0].map((_,j)=>rows.some(r=>r[j]!=='')&&rows.every(r=>r[j]===''||/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(r[j]))?'number':'text')};
    stack.push(state);state={name:slide.name,sheet,sample:false,original:sheet,steps:[],callBook:{book,sheet}};
    page=0;version++;record('Edit meeting worksheet');render();dirty=false;
  }
  return {root,draw,save,get slide(){return slide;}};
}
