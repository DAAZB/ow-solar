'use strict';
const icons=(id,name,title)=>{
  $(id).querySelector('use').setAttribute('href','#'+name);
  $(id).setAttribute('aria-label',title);
};
let popup=null,drag=null,toastId,idleId;
let last=0,frame=0,ticker=0;
let moonVisible=true, unobserved=false;
let pointer=null;
const tip=document.createElement('div');
tip.id='tip';document.body.append(tip);
function toast(s){
  $('toast').textContent=s;$('toast').classList.add('show');clearTimeout(toastId);
  toastId=setTimeout(()=>$('toast').classList.remove('show'),2600);
}
function closePopup(){
  if(popup){
    $(popup).hidden=true;
    const node=$({options:'settings',catalog:'atlas',speeds:'speed',timeline:'time'}[popup]);
    node.setAttribute('aria-expanded','false');popup=null;
  }
}
function toggleButton(id,panel){
  $(id).onclick=()=>{
    const same=popup===panel;
    closePopup();
    if(!same){
      popup=panel;$(panel).hidden=false;
      $(id).setAttribute('aria-expanded','true');
    }
  };
}
function wake(){
  $('hud').classList.remove('asleep');
  clearTimeout(idleId);
  if(options.autoHide)idleId=setTimeout(()=>{
    if(!popup&&!sim.focus&&!drag){
      $('hud').classList.add('asleep');tip.classList.remove('show');
    }
  },5000);
}
function setHover(id){
  sim.hover=id;
  $('space').classList.toggle('hot',!!id);
}
function reset(){
  // Keep the pivot on screen while returning to the overview's coordinates.
  if(tracked?.original){
    view.dx+=(tracked.x-tracked.original.x)*unit*view.z;
    view.dy+=(tracked.y-tracked.original.y)*unit*view.z;
    tracked=undefined;
  }
  sim.focus=null;sim.inspectScout=sim.followTower=sim.inside=sim.interior=false;
  inspect.yaw=inspect.pitch=0;inspect.zoom=1;
  $('detail').hidden=true;closePopup();setHover(null);
  Object.assign(goal,{yaw:0,pitch:0,dx:0,dy:0,z:1});wake();
}
function stepMoon(){
  if(sim.photo)return;
  const choices=[0,1,2,3,4,5].filter(n=>n!==sim.moon&&(n!==0||sim.t<900));
  sim.moon=choices[Math.floor(Math.random()*choices.length)];
  unobserved=false;
}
function holdPhoto(active){
  sim.photo=active;
  $('photo').textContent=active?'收起照片':'拍照';
  $('print').hidden=!active;
  if(!active)return;
  const c=$('snapshot').getContext('2d'),q=byId.quantum;
  const s=q.sr*dpr*1.47;
  c.fillStyle='#040a14';c.fillRect(0,0,216,144);
  c.drawImage(screenMap,q.sx*dpr-1.5*s,q.sy*dpr-s,3*s,2*s,0,0,216,144);
}
function restartLoop(){
  cycle.begin();lastLayout=undefined;
  reset();holdPhoto(false);sim.moon=3;moonVisible=true;
}
function blink(){
  if($('shutter').classList.contains('shut'))return;
  $('shutter').classList.add('shut');
  setTimeout(()=>{
    if(!sim.photo){
      // The camera is still leaving the old position under the shutter.
      // The new moon must enter the frame before another loss of sight counts.
      reset();stepMoon();moonVisible=false;
      toast(sim.moon===5?'星图上暂时找不到量子卫星':'量子卫星在'+bodiesInfo[primary[sim.moon][0]][0]+'附近');
    }
    setTimeout(()=>$('shutter').classList.remove('shut'),150);
  },185);
}
function focusBody(id){
  closePopup();setHover(null);
  if(id==='quantum'&&sim.moon===5){blink();return}
  if(id!=='stranger'&&!byId[id]){
    toast('此刻看不到'+(twinInfo[id]||bodiesInfo[id])[0]+'，试着将时间往回调。');
    return;
  }
  if(groupId(id)!=='twins'||groupId(sim.focus)!=='twins')inspect.yaw=inspect.pitch=0;
  inspect.zoom=1;
  sim.focus=id;sim.inspectScout=sim.followTower=sim.inside=sim.interior=false;
  if(id==='stranger'){
    goal.yaw=strangerYaw;goal.pitch=strangerTilt-base;
  }
  showDetail();
}
function showDetail(){
  const id=sim.focus,shadow=id==='stranger'&&!sim.inside;
  const [title,sub,desc]=sim.inspectScout?['挪麦探测器','NOMAI PROBE','飞出星图边缘以后，它还会遇到什么？']:shadow?anomaly:twinInfo[id]||bodiesInfo[id];
  $('twinTarget').hidden=groupId(id)!=='twins';
  if(!$('twinTarget').hidden)$('twinTarget').querySelector('[value="'+id+'"]').checked=true;
  $('inspectScout').hidden=id!=='probe';
  $('inspectScout').textContent=sim.inspectScout?'返回轨道探测炮':'查看探测器';
  const box=$('detail');
  box.querySelector('h2').textContent=title;
  box.querySelector('.eyebrow').textContent=sub;
  box.querySelector('p').textContent=desc;
  $('atmosphere').hidden=id!=='giant';
  $('quantum').hidden=id!=='quantum';$('approach').hidden=!shadow;
  $('interior').hidden=!sim.inside||typeof proxyData==='undefined'||!scene3D.accelerated;
  $('interior').textContent=sim.interior?'查看外壳':'查看环内';
  $('dragTip').hidden=shadow;
  updateObservation();box.hidden=false;
}
// These are observations of the current loop. Jumping back must not roll
// another trajectory, undo a quantum photo or lose the selected object.
function nextFragment(id){
  const key=id==='brittle'?'hit':'arrival';
  const list=cycle.events;
  let next=null,first=list[0];
  for(const g of list){
    if(g[key]<first[key])first=g;
    if(g[key]>sim.t+2.1&&(!next||g[key]<next[key]))next=g;
  }
  return next||first;
}
const metreFormat=new Intl.NumberFormat('zh-CN');
function measurements(id,t){
  if(!options.realScale)return '';
  const metres=x=>metreFormat.format(Math.round(x))+' m';
  if(sim.inspectScout)return '探测器全长约 40 m';
  if(id==='sun')return '半径 '+metres(sunMetres(t));
  if(twinInfo[id])return '距双星质心 '+metres(satellites.twins.r)+'　互绕周期 '+satellites.twins.period+' s';
  if(id==='quantum')return '轨道半径 '+metres(quantumRadii[sim.moon])+'　云顶半径 110 m';
  if(id==='white')return '空间站距白洞 462 m';
  if(id==='stranger')return sim.inside?'日心距 '+metres(strangerDistance(t)):'';
  const orbit=id==='deep'?deepSatellite:orbits[id]||satellites[id];
  const distance=id==='comet'?byId.comet?.distance:orbit?.r;
  if(!distance)return '';
  const period=id==='comet'?interloper.period:orbit.period;
  const label=id==='comet'?'日心距 ':id==='twins'?'质心轨道半径 ':'轨道半径 ';
  return label+metres(distance)+'　周期 '+period.toFixed(2)+' s';
}
function updateObservation(){
  const id=sim.focus,t=sim.t,box=$('eventInfo');
  if(!id)return;
  const readings=$('readings'),summary=measurements(id,t);
  if(readings.textContent!==summary)readings.textContent=summary;
  if(readings.hidden===!!summary)readings.hidden=!summary;
  let text='',action='';
  if(id==='probe'&&!sim.inspectScout){
    action='重看清晨的闪光';
  }else if(id==='deep'){
    text='轨道角度 '+deepDegrees(t).toFixed(1)+'°';
    action='查看异常影像';
  }else if(id==='brittle'||id==='white'){
    const white=id==='white';
    let count=0;
    for(const g of cycle.events)if((white?g.arrival:g.hit)<=t)count++;
    text=white?'附近的岩块 · '+count:'已脱落的岩块 · '+count;
    action=white?'观察下一块岩石':'观察下一次撞击';
  }else if(id==='giant'){
    action='追踪浮岛';
  }else if(groupId(id)==='twins'){
    text=t<120?'沙柱尚未形成':t<130?'沙柱正在形成':t<1210?'沙子正流向余烬双星':t<1220?'沙柱逐渐变细':'沙柱已消失';
  }else if(id==='comet'){
    action='观察近日点';
  }else if(id==='stranger'&&sim.inside){
    action=sim.interior||typeof proxyData==='undefined'||!scene3D.accelerated?'观察河道':'观察外壳';
  }
  const jump=$('eventJump'),label=$('eventText');
  box.hidden=!text&&!action;
  label.hidden=!text;
  if(label.textContent!==text)label.textContent=text;
  jump.hidden=!action;
  if(jump.textContent!==action)jump.textContent=action;
  $('towerJump').hidden=id!=='brittle'&&id!=='white';
}
function replay(tower){
  const id=sim.focus;
  if(id==='deep'){focusBody('stranger');return}
  if(!['probe','brittle','white','giant','comet','stranger'].includes(id))return;
  inspect.yaw=inspect.pitch=0;inspect.zoom=1;
  sim.followTower=tower;
  if(id==='probe')sim.t=0;
  else if(id==='giant'){
    sim.t=cycle.islands[0].delay;
    inspect.yaw=-surfaceAngles('giant')[0];
  }else if(id==='comet'){
    sim.t=interloper.period/2-12;
    inspect.yaw=Math.PI/2;
  }else if(id==='stranger'){
    sim.t=sim.interior||typeof proxyData==='undefined'||!scene3D.accelerated?schedule.dam-2:schedule.sails-2;
  }else{
    const g=tower?cycle.events.find(g=>g.tower):nextFragment(id);
    sim.t=(id==='white'?g.arrival:g.hit)-2;
    if(id==='brittle'){
      const angles=surfaceAngles(id,g.hit);
      const [x,y,z]=options.orbitFocus?scene3D.rotate(scene3D.basis(...angles),g.center):g.center;
      inspect.yaw=Math.atan2(-x,z)-(options.orbitFocus?0:angles[0]);
      inspect.pitch=Math.atan2(y,hypot(x,z))-(options.orbitFocus?0:angles[1]);
    }
  }
  lastLayout=undefined;sim.paused=false;setSpeed(1);pauseState();wake();
}
function catalog(){
  for(const [key,[title]] of Object.entries(bodiesInfo)){
    const button=document.createElement('button'),c=surface(80);
    const name=key==='stranger'?'深空信号':title;
    button.append(c.canvas,name);
    button.onclick=()=>focusBody(key);
    scene3D.begin(c,80,80,1,0);
    if(key==='twins'){
      scene3D.draw('ash',21,46,19);scene3D.draw('ember',58,31,19);
    }else if(key==='deep'){
      scene3D.draw('deep',40,31,39,.32,.18,.16);
    }else if(key==='stranger'){
      circle(c,40,40,30,'#ffd384');circle(c,44,40,29,'#080d13');
    }else scene3D.draw(key,40,40,key==='white'||key==='comet'?22:31,key==='brittle'?.66:key==='sunstation'?1.43:0,.15,key==='probe'?.63:0);
    scene3D.end();
    $('entries').append(button);
  }
}
function timeString(sec){
  const pad=n=>String(n).padStart(2,'0');
  return pad(Math.floor(sec/60))+':'+pad(Math.floor(sec%60));
}
function pauseState(){
  icons('run',sim.paused?'play':'pause',sim.paused?'继续循环':'暂停循环');
}
function setSpeed(speed){
  sim.speed=speed;$('speed').querySelector('span').textContent=speed+'×';
  for(const b of $('speeds').children)b.setAttribute('aria-pressed',Number(b.value)===speed);
}
function updateTime(){
  const ending=sim.t>=schedule.collapse;
  const s=ending?Math.floor(sim.t-schedule.collapse):Math.ceil(schedule.collapse-sim.t);
  const clock=(ending?'+':'')+timeString(s);
  if($('count').textContent!==clock){
    $('timeLabel').textContent=ending?'循环末段':'循环剩余';
    $('count').textContent=clock;
    $('arc').style.strokeDashoffset=100*clamp(sim.t/schedule.collapse);
    $('seek').value=Math.floor(sim.t);$('elapsed').textContent=timeString(Math.floor(sim.t));
  }
  const zoom=view.z>=1000?Math.round(view.z)+'×':Math.round(view.z*100)+'%';
  if($('zoom').textContent!==zoom)$('zoom').textContent=zoom;
}
function zoomTo(z,x=W/2,y=H/2){
  if(sim.focus){
    inspect.zoom=clamp(inspect.zoom*z/goal.z,.53,1.63);
    return;
  }
  z=clamp(z,.52,9);
  const k=z/goal.z;
  goal.dx=(goal.dx+W*.5-x)*k+x-W*.5;
  goal.dy=(goal.dy+H*.5-y)*k+y-H*.5;
  goal.z=z;
}
function setupEvents(){
  $('reset').onclick=reset;$('out').onclick=()=>zoomTo(goal.z/1.27);
  $('in').onclick=()=>zoomTo(goal.z*1.27);
  $('zoom').onclick=()=>{if(sim.focus)reset();else {zoomTo(1);goal.dx=goal.dy=0}};
  $('eventJump').onclick=()=>replay(false);
  $('towerJump').onclick=()=>replay(true);
  $('run').onclick=()=>{sim.paused=!sim.paused;pauseState()};
  $('restart').onclick=()=>{restartLoop();sim.t=0;sim.paused=false;pauseState();toast('新的循环开始了')};
  $('seek').oninput=e=>{sim.followTower=false;lastLayout=undefined;sim.t=Number(e.target.value)};
  for(const v of [.25,.5,1,2,5,10,30,60]){
    const b=document.createElement('button');b.value=v;b.textContent=v+'×';
    b.onclick=()=>{setSpeed(v);closePopup()};$('speeds').append(b);
  }
  setSpeed(sim.speed);pauseState();
  toggleButton('speed','speeds');toggleButton('time','timeline');
  toggleButton('atlas','catalog');toggleButton('settings','options');
  $('signal').onclick=()=>focusBody('stranger');
  $('twinTarget').onchange=e=>focusBody(e.target.value);
  $('approach').onclick=()=>{sim.inside=true;showDetail()};
  $('interior').onclick=()=>{
    sim.interior=!sim.interior;
    inspect.pitch=inspect.yaw=0;showDetail();
  };
  $('cloudRange').oninput=({target})=>{
    sim.transparency=target.valueAsNumber/100;
    $('cloudValue').value=target.value+'%';
    target.setAttribute('aria-valuetext',$('cloudValue').value);
  };
  $('inspectScout').onclick=()=>{
    sim.inspectScout=!sim.inspectScout;
    inspect.pitch=inspect.yaw=0;inspect.zoom=1;
    showDetail();
  };
  $('blink').onclick=blink;
  $('print').onclick=$('photo').onclick=()=>{
    holdPhoto(!sim.photo);
    toast(sim.photo?'已拍照':'已收起照片');
  };
  for(const b of document.querySelectorAll('.close'))b.onclick=b.closest('#detail')?reset:closePopup;
  $('full').onclick=async()=>{
    try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
    catch{toast('当前环境无法切换全屏')}
  };
  document.addEventListener('fullscreenchange',()=>icons('full',document.fullscreenElement?'contract':'expand',document.fullscreenElement?'退出全屏':'进入全屏'));
  $('sound').onclick=()=>setSound(!soundOn);
  for(const id of Object.keys(options)){
    const node=$(id);
    node.oninput=()=>setOption(id,node.type==='checkbox'?node.checked:Number(node.value));
  }
  for(const b of document.querySelectorAll('#hud button[aria-label]')){
    b.onpointerenter=e=>{
      if(e.pointerType==='touch'||popup)return;
      const box=b.getBoundingClientRect();
      tip.textContent=b.getAttribute('aria-label');
      tip.style.left=clamp(box.x+box.width*.5,60,W-60)+'px';
      tip.style.top=(box.top<H*.5?box.bottom+8:box.top-40)+'px';
      tip.classList.add('show');
    };
    b.onpointerleave=b.onpointerdown=()=>tip.classList.remove('show');
  }
  document.addEventListener('pointerdown',e=>{
    wake();if(!e.target.closest('.popup,#atlas,#settings,#speed,#time'))closePopup();
  },true);
  document.addEventListener('pointermove',wake);
  const space=$('space');
  space.onwheel=e=>{
    e.preventDefault();zoomTo(goal.z*Math.exp(-clamp(e.deltaY,-120,120)*.00186),e.clientX,e.clientY);
  };
  space.onpointerdown=e=>{
    if(e.target.closest('button')||!e.isPrimary)return;
    space.setPointerCapture(e.pointerId);
    drag={x:e.clientX,y:e.clientY,panning:e.shiftKey||e.button!==0||goal.z>1.08,start:{...goal},angles:{...inspect},moved:false,id:hit(e.clientX,e.clientY)};
  };
  space.oncontextmenu=e=>e.preventDefault();
  space.onpointermove=e=>{
    if(e.target.closest('button'))return;
    const x=e.clientX,y=e.clientY;
    pointer={x,y};
    if(!drag){setHover(hit(x,y));return}
    const dx=x-drag.x,dy=y-drag.y;
    if(!drag.moved&&hypot(dx,dy)<5)return;
    drag.moved=true;space.classList.add('drag');setHover(null);
    const sign=options.inverted?-1:1;
    if(sim.focus){
      inspect.yaw=drag.angles.yaw-sign*dx*.009;
      inspect.pitch=drag.angles.pitch-sign*dy*.009;
      return;
    }
    const start=drag.start;
    if(drag.panning){
      goal.dx=start.dx+dx;goal.dy=start.dy+dy;
    }else{
      goal.yaw=start.yaw+sign*dx*.006;goal.pitch=clamp(start.pitch-sign*dy*.002,minTilt-base,.99-base);
    }
  };
  space.onpointerup=e=>{
    if(!drag)return;
    if(!drag.moved){
      if(drag.id&&drag.id!==sim.focus)focusBody(drag.id);
      else if(sim.focus&&!drag.id)reset();
    }
    drag=null;space.classList.remove('drag');
  };
  space.onlostpointercapture=()=>{drag=null;space.classList.remove('drag')};
  space.onpointerleave=()=>{setHover(null);pointer=null};
  document.addEventListener('keydown',e=>{
    wake();
    if(e.key==='Escape'){if(popup)closePopup();else reset()}
    if(e.target.matches('input[type=range]'))return;
    if(e.target.closest('input,button')&&[' ','Enter','ArrowLeft','ArrowRight'].includes(e.key))return;
    if(e.key===' '){e.preventDefault();$('run').click()}
    if(e.key==='Home')reset();
    if(e.key==='+'||e.key==='=')$('in').click();
    if(e.key==='-')$('out').click();
    if(e.key==='ArrowLeft')(sim.focus?inspect:goal).yaw-=.15;
    if(e.key==='ArrowRight')(sim.focus?inspect:goal).yaw+=.15;
    if(e.key.toLowerCase()==='b')blink();
  });
}


let audio,master,soundOn=false;
function updateSound(){
  if(!audio)return;
  master.gain.setTargetAtTime(soundOn?options.level*.00125:0,audio.currentTime,.25);
  if(document.hidden||sim.skipped)audio.suspend();
  else if(soundOn)audio.resume();
  else setTimeout(()=>{if(!soundOn)audio.suspend()},1100);
}
function setSound(on){
  soundOn=on;
  if(!audio&&on){
    audio=new AudioContext();master=audio.createGain();
    master.gain.value=0;master.connect(audio.destination);
    // A quiet ambient chord, with independently breathing overtones.
    [73.42,110,146.83,220.3,277.18,329.63,440].forEach((f,i)=>{
      const osc=audio.createOscillator(),level=audio.createGain();
      const wave=audio.createOscillator(),amp=audio.createGain();
      level.gain.value=.68/(1+i*.44);amp.gain.value=level.gain.value*.88;
      wave.frequency.value=.027+i*.0093;wave.connect(amp).connect(level.gain);
      osc.frequency.value=f;osc.connect(level).connect(master);osc.start();wave.start();
    });
  }
  updateSound();
  $('sound').setAttribute('aria-pressed',on);
  icons('sound',on?'volume':'mute',on?'关闭环境音':'开启环境音');
}
function setOption(key,value){
  const el=$(key);
  if(el.type==='checkbox')el.checked=!!value;
  else {el.value=value;value=+el.value}
  if(key==='realScale'&&options.realScale!==value){
    $('scaleNote').textContent=value?'按米制比例显示 · 投影中可能互相遮挡':'便于浏览 · 放大小天体，错开相邻轨道';
    lastLayout=tracked=undefined;
    frozenKey='';
  }
  if(key==='orbitFocus'){
    $('orbitNote').textContent=value?'拖动时绕天体转动视角，保持天体与周围环境的相对朝向。':'拖动时只旋转选中的模型，周围的星图保持原视角。';
    $('dragText').textContent=value?'拖动环绕观察':'拖动旋转模型';
    frozenKey='';
  }
  options[key]=value;
  if(key==='light')$('stars').style.opacity=clamp(value/85);
  if(key==='level')updateSound();
  if(key==='autoHide')wake();
}
function visibility(){
  const blocked=document.hidden||sim.skipped;
  cancelAnimationFrame(frame);last=0;
  if(blocked)unobserved=true;
  else{
    if(unobserved&&!sim.photo){
      if(sim.focus==='quantum')reset();
      stepMoon();
    }
    unobserved=false;frame=requestAnimationFrame(render);
  }
  updateSound();
}
let frozenKey='';
function render(now){
  frame=requestAnimationFrame(render);
  const ms=1000/(scene3D.accelerated?sim.fps:min(sim.fps,12));
  if(last&&now-ticker<ms-.5)return;
  const dt=last?min((now-last)/1000,max(.25,1.2/sim.fps)):0;
  ticker=last?min(now,max(ticker+ms,now-ms*.5)):now;last=now;
  if(!sim.paused)sim.t+=dt*sim.speed;
  if(sim.t>=LOOP){
    sim.t%=LOOP;restartLoop();
  }
  if(sim.moon===0&&sim.t>=900&&!sim.photo)stepMoon();
  if(sim.followTower&&sim.focus==='brittle'&&sim.t>=cycle.events.find(g=>g.tower).arrival){
    focusBody('white');sim.followTower=true;
  }
  const k=1-Math.exp(-dt*(drag?23:7));
  for(const key in view)view[key]=abs(view[key]-goal[key])<.00001?goal[key]:mix(view[key],goal[key],k);
  blend=mix(blend,sim.focus?1:0,k);
  layout();
  if(sim.focus&&!byId[sim.focus])reset();
  positionCamera();
  const q=byId.quantum;
  const seen=!!q&&q.sx>-q.sr&&q.sx<W+q.sr&&q.sy>-q.sr&&q.sy<H+q.sr;
  if(moonVisible&&!seen&&q&&!sim.photo&&sim.focus!=='quantum'){
    stepMoon();
    frozenKey='';
    layout();positionCamera();
  }
  moonVisible=seen;
  if(pointer&&!drag&&!sim.focus&&!document.querySelector('.name:hover'))setHover(hit(pointer.x,pointer.y));
  // A paused desktop with a stationary camera can keep its last canvas frame.
  const settled=sim.paused&&abs(blend-(sim.focus?1:0))<.001&&Object.keys(view).every(key=>goal[key]===view[key]);
  const key=settled?[sim.t,sim.hover,sim.focus,sim.transparency,sim.photo,sim.inside,sim.interior,sim.inspectScout,options.realScale,sim.moon,W,H,dpr,options.labels,options.orbits,options.poles,options.light,...Object.values(view),inspect.yaw,inspect.pitch].join('|'):'';
  if(key&&key===frozenKey)return;
  frozenKey=key;
  draw(sim.t);updateTime();updateObservation();
}
window.addEventListener('resize',()=>{frozenKey='';resize();if(sim.focus==='stranger')goal.pitch=strangerTilt-base});
document.addEventListener('visibilitychange',visibility);
$('space').addEventListener('contentvisibilityautostatechange',e=>{sim.skipped=e.skipped;visibility()});
resize();labelNodes();setupEvents();
catalog();
visibility();
