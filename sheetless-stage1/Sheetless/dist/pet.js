'use strict';
(()=>{
  const launch=$('petLaunch'),panel=$('petPanel'),question=$('petQuestion'),log=$('petLog');
  const history=[];
  function toggle(open){
    panel.hidden=!open;
    launch.hidden=open;
    launch.setAttribute('aria-expanded',String(open));
    (open?question:launch).focus();
  }
  launch.onclick=()=>toggle(true);
  $('petClose').onclick=()=>toggle(false);
  panel.addEventListener('keydown',e=>{if(e.key==='Escape')toggle(false);});
  function message(text,role){
    const p=document.createElement('p');
    p.className=role;p.textContent=text;log.append(p);log.scrollTop=log.scrollHeight;
    return p;
  }
  question.onkeydown=e=>{
    if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('petForm').requestSubmit();}
  };
  $('petForm').onsubmit=async e=>{
    e.preventDefault();
    const text=question.value.trim();
    if(!text||$('petSend').disabled)return;
    const turn={role:'user',content:text};
    const data={messages:[...history.slice(-8),turn]};
    if($('petShare').checked){
      const sheet=state.sheet,clip=row=>row.slice(0,12).map(v=>String(v).slice(0,60));
      data.sample=JSON.stringify({totalRows:sheet.rows.length,totalColumns:sheet.headers.length,headers:clip(sheet.headers),firstRows:sheet.rows.slice(0,5).map(clip)}).slice(0,6000);
    }
    const entry=message(text,'user');
    question.readOnly=true;$('petSend').disabled=true;$('petStatus').textContent='Pip is thinking…';
    try{
      const {reply}=await api('pet',data);
      message(reply,'assistant');
      history.push(turn,{role:'assistant',content:reply.slice(0,4000)});
      if(history.length>8)history.splice(0,history.length-8);
      question.value='';$('petStatus').textContent='';
    }catch(err){entry.remove();$('petStatus').textContent=err.message;}
    finally{question.readOnly=false;$('petSend').disabled=false;if(!panel.hidden)question.focus();}
  };
})();
