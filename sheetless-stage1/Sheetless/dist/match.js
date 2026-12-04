function matchDialog(){
  openDialog('Match two sheets');
  body.append(el('p','Choose a lookup file and a key from each sheet. Unmatched rows stay in the result. Multiple matches create one row per match.'));
  const file=el('input');file.type='file';file.accept='.csv,.xlsx';file.setAttribute('aria-label','Lookup file');
  const keys=el('div');body.append(file,keys);let lookup;
  file.onchange=guard(async()=>{
    const f=file.files[0];if(!f)return;if(f.size>4000000)throw Error('Use a lookup file under 4 MB.');
    lookup=/\.xlsx$/i.test(f.name)?importExcel(await f.arrayBuffer()):parseTable(new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer()));
    keys.replaceChildren();
    const choose=(title,headers)=>{const label=el('label',title),s=el('select');for(const h of headers)s.append(el('option',h));label.append(s);keys.append(label);return s;};
    const left=choose('Current sheet key',state.sheet.headers),right=choose('Lookup key',lookup.headers);
    const common=state.sheet.headers.find(h=>lookup.headers.includes(h));if(common){left.value=right.value=common;}
    actions.replaceChildren(button('Cancel',close),button('Preview match',guard(async()=>{
      const a={action:'match',column:left.value,by:right.value,lookup,name:f.name};const sheet=execute(state.sheet,a);
      preview({...state,original:state.original||state.sheet,steps:[...(state.steps||[]),a],sheet},'Match '+f.name,describe(a)+' Saved recipes retain this lookup file.');
    }),'primary'));
  });
}



