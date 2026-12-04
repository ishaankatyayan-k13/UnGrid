'use strict';
(()=>{
  const dlg=el('dialog');dlg.setAttribute('aria-label','Sheetless call room');document.body.append(dlg);
  const head=el('div',undefined,'dialogHead'),heading=el('h2','Call room'),panel=el('div'),alert=el('p','','err');
  alert.setAttribute('role','status');head.append(heading,button('Close',()=>dlg.close(),'close'));dlg.append(head,panel,alert);
  let session=null,poller,peers=new Map(),localTracks={},processing=false,localTile,tiles,chatlog,board,roomFrame,inviteField;
  const seen=new Set();
  let workbook, pendingSlide, sending=false, drawer, drawerTitle, panes;
  dlg.addEventListener('cancel',event=>{if(session)event.preventDefault();});
  function queueSlide(slide){pendingSlide=slide;flushSlide();}
  async function flushSlide(){
    if(sending||!session?.owner||!pendingSlide)return;
    sending=true;const current=session;
    try{
      while(session===current && pendingSlide){
        const next=pendingSlide;pendingSlide=null;
        try{await rpc('present',{presentation:next});}
        catch(e){if(session===current){pendingSlide=pendingSlide||next;alert.textContent='Worksheet sync delayed. '+e.message;}break;}
      }
    }finally{sending=false;}
  }
  function openPane(key){
    const hide=!drawer.hidden && drawer.dataset.pane===key;
    drawer.hidden=hide;drawer.dataset.pane=key;
    drawerTitle.textContent=key;
    for(const [name,pane] of Object.entries(panes))pane.hidden=name!==key;
  }
  const handle=fn=>async(...args)=>{try{alert.textContent='';await fn(...args);}catch(e){alert.textContent=e.message;}};
  const rpc=(op,payload={})=>api('rooms/'+op,{...session,...payload});
  function show(){if(!dlg.open)dlg.showModal();if(!session)lobby();}
  function lobby(){
    dlg.classList.remove('inCall');head.lastChild.hidden=false;heading.textContent='Call room';panel.replaceChildren();alert.textContent='';
    const name=el('input');name.className='field';name.placeholder='Your name';name.value=sessionStorage.getItem('call-name')||'Shop owner';name.maxLength=90;name.setAttribute('aria-label','Your display name');
    const code=el('input');code.className='field';code.placeholder='Paste an invitation link or room code';code.setAttribute('aria-label','Meeting invitation');code.value=new URLSearchParams(location.hash.slice(1)).get('room')||'';
    const create=button('Start meeting',handle(()=>start(true)),'primary'),join=button('Join meeting',handle(()=>start(false)));
    const row=el('div',undefined,'line');row.append(code,join);panel.append(el('p','Starting a meeting presents your current worksheet to everyone who joins. Your camera and microphone start off.'),el('h3','Display name'),name,el('h3','New meeting'),create,el('h3','Join by invitation'),row);
    async function start(host){
      create.disabled=join.disabled=true;
      try{
        let room=code.value.trim();if(room.includes('#'))room=new URLSearchParams(room.split('#').pop()).get('room');
        workbook=meetingWorkbook(host,queueSlide,message=>alert.textContent=message);
        const data=await api(host?'rooms/create':'rooms/join',{name:name.value.trim(),room,...(host?{presentation:workbook.slide}:{})});
        sessionStorage.setItem('call-name',name.value.trim());session=data;seen.clear();active(name.value.trim());
        for(const ev of await rpc('board'))display(ev);
        await poll();if(session)poller=setInterval(poll,1700);
      }finally{create.disabled=join.disabled=false;}
    }
  }
  function tile(name,local){
    const element=el('div',undefined,'tile'),initial=el('span',name.charAt(0).toUpperCase(),'initial'),video=el('video');
    video.autoplay=true;video.playsInline=true;video.muted=local;video.style.display='none';
    element.append(initial,video,el('label',name+(local?' · You':'')));tiles.append(element);return {element,video};
  }
  function active(name){
    dlg.classList.add('inCall');head.lastChild.hidden=true;
    heading.textContent='Sheetless meeting';$('meeting').lastChild.textContent=' Return to call';panel.replaceChildren();
    roomFrame=el('div',undefined,'roomFrame');
    const stage=el('div',undefined,'callStage');
    tiles=el('div',undefined,'tiles');stage.append(workbook.root,tiles);localTile=tile(name,true);
    drawer=el('section',undefined,'callDrawer');drawer.hidden=true;
    const drawerHead=el('div',undefined,'drawerHead');drawerTitle=el('h3');
    drawerHead.append(drawerTitle,button('Close',()=>drawer.hidden=true));drawer.append(drawerHead);
    panes={People:el('div'),Chat:el('div'),Board:el('div')};drawer.append(...Object.values(panes));
    const controls=el('div',undefined,'roomControls');
    for(const kind of ['audio','video']){
      const label=kind==='audio'?'microphone':'camera';
      const btn=button('Enable '+label,handle(async()=>{
        btn.disabled=true;
        try{
          const prev=localTracks[kind];
          if(prev){await replace(kind,null);prev.stop();delete localTracks[kind];btn.textContent='Enable '+label;}
          else{
            if(!navigator.mediaDevices?.getUserMedia)throw Error('Open this call over HTTPS or localhost to enable media.');
            const stream=await navigator.mediaDevices.getUserMedia({[kind]:true}),track=stream.getTracks()[0];
            if(!session){track.stop();return;}
            try{await replace(kind,track);}catch(e){track.stop();throw e;}
            localTracks[kind]=track;btn.textContent='Turn off '+label;
          }
          localTile.video.srcObject=new MediaStream(Object.values(localTracks));localTile.video.style.display=localTracks.video?'block':'none';
        }finally{btn.disabled=false;}
      }));controls.append(btn);
    }
    for(const key of Object.keys(panes))controls.append(button(key,()=>openPane(key)));
    controls.append(button(session.owner?'End meeting':'Leave call',handle(async()=>{await rpc('leave');reset();lobby();}),'hangup'));
    roomFrame.append(stage,drawer,controls);panel.append(roomFrame);
    inviteField=el('input');inviteField.readOnly=true;inviteField.setAttribute('aria-label','Invitation link');inviteField.value=location.origin+location.pathname+'#room='+session.room;
    const invite=el('div',undefined,'line');invite.append(inviteField,button('Copy invitation',handle(async()=>{inviteField.select();await navigator.clipboard.writeText(inviteField.value);alert.textContent='Invitation copied.';})));panes.People.append(invite);
    board=el('div','No annotation yet.','annotation');panes.Board.append(board);
    if(session.owner){
      const note=el('input');note.maxLength=1000;note.placeholder='Annotate the meeting board';note.setAttribute('aria-label','Owner annotation');
      const row=el('div',undefined,'line');row.append(note,button('Post annotation',handle(async()=>{await rpc('broadcast',{kind:'annotation',text:note.value});note.value='';await poll();})));panes.Board.append(row);
      const packages=el('select');packages.setAttribute('aria-label','Meeting package');
      for(const [value,title] of [['forest','Forest theme · v1'],['midnight','Midnight theme · v1'],['sans','System Sans font · v1'],['serif','Editorial Serif font · v1']]){const o=el('option',title);o.value=value;packages.append(o);}
      const line=el('div',undefined,'line');line.append(packages,button('Install / update',handle(async()=>{await rpc('broadcast',{kind:'package',text:packages.value});await poll();})));panes.Board.append(line);
    }
    chatlog=el('div',undefined,'chatlog');chatlog.setAttribute('role','log');const msg=el('input');msg.maxLength=1000;msg.placeholder='Message the room';msg.setAttribute('aria-label','Chat message');
    const send=button('Send',handle(async()=>{const text=msg.value.trim();if(!text)return;await rpc('broadcast',{kind:'chat',text});msg.value='';await poll();}),'primary');
    msg.onkeydown=e=>{if(e.key==='Enter')send.click();};const line=el('div',undefined,'line');line.append(msg,send);panes.Chat.append(chatlog,line);
  }
  async function replace(kind,track){await Promise.all([...peers.values()].map(p=>p.trans[kind]?.sender.replaceTrack(track)));}
  function display(ev){
    if(ev.kind==='annotation')board.textContent=ev.from+' · '+ev.text;
    if(ev.kind==='package'){
      if(['forest','midnight'].includes(ev.text))roomFrame.style.background=ev.text==='midnight'?'#182035':'#183e2e';
      else dlg.style.fontFamily=ev.text==='serif'?'Georgia, serif':'inherit';
    }
    if(ev.kind==='chat'){const p=el('p');p.append(el('strong',ev.from+'  '),document.createTextNode(ev.text));chatlog.append(p);chatlog.scrollTop=chatlog.scrollHeight;}
  }
  function reset(){
    clearInterval(poller);workbook?.save();pendingSlide=null;session=null;
    for(const track of Object.values(localTracks))track.stop();localTracks={};
    for(const p of peers.values())p.pc?.close();peers.clear();seen.clear();
    $('meeting').lastChild.textContent=' Call room';dlg.style.fontFamily='';history.replaceState(null,'',location.pathname+location.search);
  }
  function participant(info){
    if(peers.has(info.id))return peers.get(info.id);
    const t=tile(info.name+(info.owner?' · Owner':''),false),p={...t,pc:null,trans:{},started:false};peers.set(info.id,p);
    if(!window.RTCPeerConnection){alert.textContent='Video is unavailable in this browser. Meeting chat is available.';return p;}
    const pc=new RTCPeerConnection({iceServers:session.iceServers});p.pc=pc;
    const remote=new MediaStream();p.video.srcObject=remote;
    pc.ontrack=e=>{remote.addTrack(e.track);p.video.style.display='block';p.video.play().catch(()=>{if(session&&p.element.isConnected&&p.pc.connectionState!=='closed')alert.textContent='Tap the remote tile to hear the meeting.';});};p.element.onclick=()=>p.video.play().catch(()=>{});
    pc.onconnectionstatechange=()=>{if(pc.connectionState==='failed')alert.textContent='Media connection failed. Rejoin or switch networks. This network may require a TURN relay.';};
    return p;
  }
  async function publishDescription(p,id,description){
    const current=session;await p.pc.setLocalDescription(description);
    if(p.pc.iceGatheringState!=='complete')await new Promise(resolve=>{
      const done=()=>{clearTimeout(timer);p.pc.removeEventListener('icegatheringstatechange',onChange);resolve();};
      const onChange=()=>{if(p.pc.iceGatheringState==='complete')done();};
      const timer=setTimeout(done,4500);p.pc.addEventListener('icegatheringstatechange',onChange);
    });
    if(session===current&&p.pc.localDescription)await rpc('signal',{to:id,description:p.pc.localDescription.toJSON()});
  }
  async function setup(p,offer){
    for(const kind of ['audio','video']){
      const trans=offer?p.pc.addTransceiver(kind,{direction:'sendrecv'}):p.pc.getTransceivers().find(t=>t.receiver.track.kind===kind);
      trans.direction='sendrecv';p.trans[kind]=trans;if(localTracks[kind])await trans.sender.replaceTrack(localTracks[kind]);
    }
  }
  async function poll(){
    if(!session||processing)return;processing=true;const current=session;
    try{
      flushSlide();
      const result=await rpc('poll',{revision:workbook.slide?.revision});if(session!==current)return;
      if(result.presentation)workbook.draw(result.presentation);
      let list=panes.People.querySelector('ul');
      if(!list){list=el('ul');panes.People.prepend(list);}
      list.replaceChildren(...result.peers.map(p=>el('li',p.name+(p.owner?' - Presenter':'')+(p.id===current.peer?' - You':''))));
      for(const [id,p] of peers)if(!result.peers.some(m=>m.id===id)){p.pc?.close();p.element.remove();peers.delete(id);}
      for(const info of result.peers){
        if(info.id===current.peer)continue;
        const p=participant(info);
        if(p.pc&&!p.started&&current.peer<info.id){p.started=true;await setup(p,true);await publishDescription(p,info.id,await p.pc.createOffer());}
      }
      const ack=[];for(const m of result.messages.sort((a,b)=>(a.payload?.time||0)-(b.payload?.time||0))){
        if(session!==current)return;
        const ev=m.payload;if(!ev||seen.has(m.key)){ack.push(m.key);continue;}
        if(ev.description){
          const p=peers.get(ev.from);
          if(p?.pc){await p.pc.setRemoteDescription(ev.description);if(ev.description.type==='offer'){await setup(p,false);await publishDescription(p,ev.from,await p.pc.createAnswer());}}
        }else display(ev);
        seen.add(m.key);ack.push(m.key);
      }
      if(ack.length)await rpc('ack',{keys:ack.slice(0,200)});
    }catch(e){if(session===current){if(e.message.includes('ended')){reset();lobby();}alert.textContent=e.message;}}
    finally{processing=false;}
  }
  $('meeting').onclick=show;
  if(location.hash.startsWith('#room='))show();
})();


