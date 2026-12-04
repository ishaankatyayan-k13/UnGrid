export default {async fetch(request,env){
  const path=new URL(request.url).pathname;
  if(path.startsWith('/api/'))return backend(request,env);
  const key=path==='/'?'index.html':path.slice(1);
  if(!Object.hasOwn(assets,key))return new Response('Not found',{status:404});
  if(key==='sample-workbook.xlsx')return new Response(Uint8Array.from(atob(assets[key]),c=>c.charCodeAt(0)),{headers:{'content-type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','content-disposition':'attachment; filename="Sheetless-Business-Intelligence.xlsx"'}});
  const types={html:'text/html',js:'application/javascript',css:'text/css'};
  return new Response(assets[key],{headers:{'content-type':types[key.split('.').pop()]+'; charset=utf-8','cache-control':'no-cache','x-content-type-options':'nosniff','referrer-policy':'no-referrer'}});
}};

