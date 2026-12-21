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
let manualHide=false;
function hideInterface(hidden){
  if(sim.quiet===hidden)return;
  sim.quiet=hidden;
  $('hud').classList.toggle('asleep',hidden);
  $('space').classList.toggle('quiet',hidden);
  for(const id of ['hud','names','detail','print'])$(id).inert=hidden;
  tip.classList.remove('show');
  setHover(null);
  frozenKey='';
}
function wake(){
  if(manualHide)return;
  hideInterface(false);
  clearTimeout(idleId);
  if(options.autoHide)idleId=setTimeout(()=>{
    if(!popup&&!drag)hideInterface(true);
  },5000);
}
function setHover(id){
  sim.hover=id;
  $('space').classList.toggle('hot',!!id);
}
function reset(){
  frozenKey='';
  if(sim.focus&&focusRotation){
    const wrap=a=>Math.atan2(sin(a),cos(a));
    returning={yaw:wrap(inspect.yaw),pitch:wrap(inspect.pitch),start:blend};
  }
  manualHide=false;
  sim.focus=null;sim.inspectScout=sim.followTower=sim.inside=sim.interior=false;
  inspect.yaw=inspect.pitch=0;inspect.zoom=1;
  $('detail').hidden=true;closePopup();setHover(null);
  Object.assign(goal,{yaw:0,pitch:0,dx:0,dy:0,dz:0,shiftX:0,shiftY:0,perspective:0,z:1});wake();
}
function stepMoon(){
  if(sim.photo)return;
  const choices=[0,1,2,3,4,5].filter(n=>n!==sim.moon&&(n!==0||sim.t<900));
  sim.moon=choices[Math.floor(Math.random()*choices.length)];
  unobserved=false;
}
function photoLabel(){
  $('photo').textContent=sim.photo?tr('收起照片','Put away photo'):tr('拍照','Take photo');
}
function holdPhoto(active){
  sim.photo=active;
  photoLabel();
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
      if(sim.moon===5)toast(tr('星图上暂时找不到量子卫星','The Quantum Moon is off the map for now.'));
      else{
        const host=bodyName(bodiesInfo[primary[sim.moon][0]]);
        toast(tr('量子卫星在'+host+'附近','The Quantum Moon is near '+host+'.'));
      }
    }
    setTimeout(()=>$('shutter').classList.remove('shut'),150);
  },185);
}
function focusBody(id,keepView=false){
  closePopup();setHover(null);
  if(id==='quantum'&&sim.moon===5){
    toast(tr('星图上暂时找不到量子卫星','The Quantum Moon is off the map for now.'));
    return;
  }
  if(id!=='stranger'&&!byId[id]){
    const name=bodyName(twinInfo[id]||bodiesInfo[id]);
    toast(tr('此刻看不到'+name+'，试着将时间往回调。',name+' is out of view. Try rewinding the loop.'));
    return;
  }
  frozenKey='';returning=null;
  if(!(keepView&&options.orbitFocus)&&!(groupId(id)==='twins'&&groupId(sim.focus)==='twins'))inspect.yaw=inspect.pitch=0;
  inspect.zoom=1;
  sim.focus=id;sim.inspectScout=sim.followTower=sim.inside=sim.interior=false;
  if(id==='stranger'){
    goal.yaw=strangerYaw;goal.pitch=strangerTilt-base;
  }
  showDetail();
}
function showDetail(){
  const id=sim.focus,shadow=id==='stranger'&&!sim.inside;
  const info=sim.inspectScout?scoutInfo:shadow?anomaly:twinInfo[id]||bodiesInfo[id];
  $('twinTarget').hidden=groupId(id)!=='twins';
  if(!$('twinTarget').hidden)$('twinTarget').querySelector('[value="'+id+'"]').checked=true;
  $('inspectScout').hidden=id!=='probe';
  $('inspectScout').textContent=sim.inspectScout?tr('返回轨道探测炮','Back to cannon'):tr('查看探测器','Inspect probe');
  const box=$('detail');
  box.querySelector('h2').textContent=bodyName(info);
  box.querySelector('.eyebrow').textContent=shadow?'DEEP SPACE':info[1].toUpperCase();
  box.querySelector('p').textContent=tr(info[2],info[3]);
  $('atmosphere').hidden=id!=='giant';
  $('quantum').hidden=id!=='quantum';$('approach').hidden=!shadow;
  $('interior').hidden=!sim.inside||typeof proxyData==='undefined'||!scene3D.accelerated;
  $('interior').textContent=sim.interior?tr('查看外壳','View exterior'):tr('查看环内','View interior');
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
  if(sim.inspectScout)return tr('探测器全长约 40 m','Probe length ≈ 40 m');
  if(id==='sun')return tr('半径 ','Radius ')+metres(sunMetres(t));
  if(twinInfo[id])return tr('距双星质心 ','From barycenter ')+metres(satellites.twins.r)+tr('　互绕周期 ',' · Mutual period ')+satellites.twins.period+' s';
  if(id==='quantum')return tr('轨道半径 ','Orbital radius ')+metres(quantumRadii[sim.moon])+tr('　云顶半径 110 m',' · Cloud radius 110 m');
  if(id==='white')return tr('空间站距白洞 462 m','462 m from the white hole');
  if(id==='stranger')return sim.inside?tr('日心距 ','From Sun ')+metres(strangerDistance(t)):'';
  const orbit=id==='deep'?deepSatellite:orbits[id]||satellites[id];
  const distance=id==='comet'?byId.comet?.distance:orbit?.r;
  if(!distance)return '';
  const period=id==='comet'?interloper.period:orbit.period;
  const label=id==='comet'?tr('日心距 ','From Sun '):id==='twins'?tr('质心轨道半径 ','Barycenter orbit radius '):tr('轨道半径 ','Orbital radius ');
  return label+metres(distance)+tr('　周期 ',' · Period ')+period.toFixed(2)+' s';
}
function updateObservation(){
  const id=sim.focus,t=sim.t,box=$('eventInfo');
  if(!id)return;
  const readings=$('readings'),summary=measurements(id,t);
  if(readings.textContent!==summary)readings.textContent=summary;
  if(readings.hidden===!!summary)readings.hidden=!summary;
  let text='',action='';
  if(id==='probe'&&!sim.inspectScout){
    action=tr('重看清晨的闪光','Replay the flash');
  }else if(id==='deep'){
    text=tr('轨道角度 ','Orbital angle ')+deepDegrees(t).toFixed(1)+'°';
    action=tr('查看异常影像','View anomaly');
  }else if(id==='brittle'||id==='white'){
    const white=id==='white';
    let count=0;
    for(const g of cycle.events)if((white?g.arrival:g.hit)<=t)count++;
    text=white?tr('附近的岩块 · ','Nearby fragments · ')+count:tr('已脱落的岩块 · ','Detached fragments · ')+count;
    action=white?tr('观察下一块岩石','Next fragment'):tr('观察下一次撞击','Next impact');
  }else if(id==='giant'){
    action=tr('追踪浮岛','Track an island');
  }else if(groupId(id)==='twins'){
    text=t<120?tr('沙柱尚未形成','The sand column has yet to form'):t<130?tr('沙柱正在形成','The sand column is forming'):t<1210?tr('沙子正流向余烬双星','Sand flows toward Ember Twin'):t<1220?tr('沙柱逐渐变细','The sand column is thinning'):tr('沙柱已消失','The sand column has vanished');
  }else if(id==='comet'){
    action=tr('观察近日点','View perihelion');
  }else if(id==='stranger'&&sim.inside){
    action=sim.interior||typeof proxyData==='undefined'||!scene3D.accelerated?tr('观察河道','Watch the river'):tr('观察外壳','Watch the hull');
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
  for(const key of Object.keys(bodiesInfo)){
    const button=document.createElement('button'),c=surface(80);
    button.append(c.canvas,document.createElement('span'));
    button.dataset.id=key;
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
  icons('run',sim.paused?'play':'pause',sim.paused?tr('继续循环','Resume loop'):tr('暂停循环','Pause loop'));
}
function setSpeed(speed){
  sim.speed=speed;$('speed').querySelector('span').textContent=speed+'×';
  for(const b of $('speeds').children)b.setAttribute('aria-pressed',Number(b.value)===speed);
}
function updateTime(force=false){
  const ending=sim.t>=schedule.collapse;
  const s=ending?Math.floor(sim.t-schedule.collapse):Math.ceil(schedule.collapse-sim.t);
  const clock=(ending?'+':'')+timeString(s);
  if($('count').textContent!==clock||force){
    $('timeLabel').textContent=ending?tr('循环末段','Final phase'):tr('循环剩余','Time left');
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
// Invert the clockwise rotation of the entire page on a portrait phone.
function mapPoint(x,y){
  return turned?{x:y,y:H-x}:{x,y};
}
function setupEvents(){
  $('reset').onclick=reset;$('out').onclick=()=>zoomTo(goal.z/1.27);
  $('in').onclick=()=>zoomTo(goal.z*1.27);
  $('zoom').onclick=()=>{if(sim.focus)reset();else {zoomTo(1);goal.dx=goal.dy=0}};
  $('eventJump').onclick=()=>replay(false);
  $('towerJump').onclick=()=>replay(true);
  $('run').onclick=()=>{sim.paused=!sim.paused;pauseState()};
  $('restart').onclick=()=>{restartLoop();sim.t=0;sim.paused=false;pauseState();toast(tr('新的循环开始了','A new loop begins'))};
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
    toast(sim.photo?tr('已拍照','Photo taken'):tr('已收起照片','Photo put away'));
  };
  for(const b of document.querySelectorAll('.close'))b.onclick=b.closest('#detail')?reset:closePopup;
  $('full').onclick=async()=>{
    try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
    catch{toast(tr('当前环境无法切换全屏','Fullscreen is unavailable'))}
  };
  document.addEventListener('fullscreenchange',fullLabel);
  $('sound').onclick=()=>setSound(!soundOn);
  for(const id of Object.keys(options)){
    const node=$(id);
    node.oninput=()=>setOption(id,node.type==='checkbox'?node.checked:node.value);
  }
  for(const b of document.querySelectorAll('#hud button[aria-label]')){
    b.onpointerenter=e=>{
      if(e.pointerType==='touch'||popup)return;
      const box=b.getBoundingClientRect();
      const center=mapPoint(box.x+box.width/2,box.y+box.height/2);
      const half=(turned?box.width:box.height)/2;
      tip.textContent=b.getAttribute('aria-label');
      tip.style.left=clamp(center.x,60,W-60)+'px';
      tip.style.top=(center.y<H*.5?center.y+half+8:center.y-half-40)+'px';
      tip.classList.add('show');
    };
    b.onpointerleave=b.onpointerdown=()=>tip.classList.remove('show');
  }
  document.addEventListener('pointerdown',e=>{
    wake();if(!e.target.closest('.popup,#atlas,#settings,#speed,#time'))closePopup();
  },true);
  document.addEventListener('pointermove',wake);
  document.addEventListener('pointerup',wake);
  document.addEventListener('wheel',wake,{passive:true});
  const space=$('space');
  space.onwheel=e=>{
    const {x,y}=mapPoint(e.clientX,e.clientY);
    e.preventDefault();zoomTo(goal.z*Math.exp(-clamp(e.deltaY,-120,120)*.00186),x,y);
  };
  space.onpointerdown=e=>{
    if(e.target.closest('button')||!e.isPrimary)return;
    space.setPointerCapture(e.pointerId);
    const {x,y}=mapPoint(e.clientX,e.clientY);
    drag={x,y,panning:e.shiftKey||e.button!==0||goal.z>1.08,start:{...goal},angles:{...inspect},moved:false,id:hit(x,y,true)};
  };
  space.oncontextmenu=e=>e.preventDefault();
  space.onpointermove=e=>{
    if(e.target.closest('button'))return;
    const {x,y}=mapPoint(e.clientX,e.clientY);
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
      if(drag.id&&drag.id!==sim.focus)focusBody(drag.id,!!sim.focus);
      else if(sim.focus&&!drag.id)reset();
    }
    drag=null;space.classList.remove('drag');
  };
  space.onlostpointercapture=()=>{drag=null;space.classList.remove('drag')};
  space.onpointerleave=()=>{setHover(null);pointer=null};
  document.addEventListener('keydown',e=>{
    if(e.key.toLowerCase()==='h'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.repeat){
      closePopup();manualHide=!sim.quiet;
      if(manualHide)hideInterface(true);else wake();
      return;
    }
    if(e.key==='Tab')manualHide=false;
    wake();
    if(e.target.matches('select'))return;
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
  if(document.hidden||sim.sleeping||sim.skipped)audio.suspend();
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
  soundLabel();
}
function fullLabel(){
  icons('full',document.fullscreenElement?'contract':'expand',document.fullscreenElement?tr('退出全屏','Exit fullscreen'):tr('进入全屏','Enter fullscreen'));
}
function soundLabel(){
  icons('sound',soundOn?'volume':'mute',soundOn?tr('关闭环境音','Mute ambience'):tr('开启环境音','Enable ambience'));
}
function optionLabels(){
  $('scaleNote').textContent=options.realScale?
    tr('按米制比例显示 · 投影中可能互相遮挡','True scale. Objects may obscure one another.'):
    tr('便于浏览 · 放大小天体，错开相邻轨道','Enlarge small objects and spread out nearby orbits.');
  $('orbitNote').textContent=options.orbitFocus?
    tr('拖动时绕天体转动视角，保持天体与周围环境的相对朝向。','Drag to orbit the object with its surroundings in view.'):
    tr('拖动时只旋转选中的模型，周围的星图保持原视角。','Drag to rotate only the model. The rest of the map stays still.');
  $('dragText').textContent=options.orbitFocus?tr('拖动环绕观察','Drag to orbit'):tr('拖动旋转模型','Drag to rotate the model');
  $('hint').textContent=$('full').hidden?
    tr('拖动旋转星图，放大后拖动平移。单击天体跟随观察，单击空白处返回。','Drag to rotate, or pan when zoomed in. Click an object to follow it. Click empty space to return.'):
    tr('拖动旋转星图，滚轮缩放。按住 Shift 拖动平移，单击天体跟随观察。','Drag to rotate and scroll to zoom. Shift-drag to pan. Click an object to follow it.');
}
// Bind only the leading text node so switching languages preserves inputs,
// SVG icons, event handlers and the current keyboard focus.
const translations=[];
for(const el of document.querySelectorAll('[data-en]')){
  const node=el.firstChild,zh=node.data;
  translations.push(()=>node.data=tr(zh,el.dataset.en));
}
for(const el of document.querySelectorAll('[data-en-label]')){
  const zh=el.getAttribute('aria-label');
  translations.push(()=>el.setAttribute('aria-label',tr(zh,el.dataset.enLabel)));
}
function applyLanguage(){
  document.documentElement.lang=options.language;
  for(const update of translations)update();
  overviewLabel=screenMap.getAttribute('aria-label');
  for(const [id,el] of names){
    el.textContent=bodyName(id==='stranger'?anomaly:bodiesInfo[id]);
    ctx.save();
    ctx.font=(minor.has(id)?'500 ':'600 ')+'100px '+getComputedStyle(el).fontFamily;
    el.widthEm=ctx.measureText(el.textContent).width/100+.07*el.textContent.length;
    ctx.restore();
  }
  for(const button of $('entries').children){
    const id=button.dataset.id;
    button.querySelector('span').textContent=id==='stranger'?tr('深空信号','Deep Space Signal'):bodyName(bodiesInfo[id]);
  }
  optionLabels();pauseState();fullLabel();soundLabel();photoLabel();updateTime(true);
  if(sim.focus)showDetail();
  tip.classList.remove('show');
  $('toast').classList.remove('show');
  frozenKey='';
}
function setOption(key,value){
  const el=$(key);
  if(key==='language'){
    options.language=el.value=value==='en'?'en':'zh-CN';
    applyLanguage();
    return;
  }
  if(el.type==='checkbox')el.checked=!!value;
  else {el.value=value;value=+el.value}
  if(key==='realScale'&&options.realScale!==value){
    lastLayout=tracked=undefined;
    frozenKey='';
  }
  options[key]=value;
  if(key==='orbitFocus'||key==='realScale'){
    optionLabels();
    frozenKey='';
  }
  if(key==='light')$('stars').style.opacity=clamp(value/85);
  if(key==='level')updateSound();
  if(key==='autoHide')wake();
}
function desktop(){
  $('full').hidden=true;
  optionLabels();
}
window.wallpaperPropertyListener={
  applyGeneralProperties(props){
    desktop();
    if(props.fps)sim.fps=clamp(+props.fps,1,120);
  },
  applyUserProperties(props){
    desktop();
    for(const key in options){
      const p=props[key.toLowerCase()];
      if(p)setOption(key,p.value);
    }
    if(props.speed)setSpeed(+props.speed.value||1);
    if(props.sound)setSound(props.sound.value);
    if(props.still){sim.paused=props.still.value;pauseState()}
  },
  setPaused(paused){sim.sleeping=paused;visibility()}
};
function visibility(){
  const blocked=document.hidden||sim.sleeping||sim.skipped;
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
  const target=sim.focus?1:0;
  blend=abs(blend-target)<.0001?target:mix(blend,target,k);
  if(!blend)returning=null;
  layout();
  if(sim.focus&&!byId[sim.focus])reset();
  positionCamera();
  const q=byId.quantum;
  const seen=!!q&&q.visible&&q.sx>-q.sr&&q.sx<W+q.sr&&q.sy>-q.sr&&q.sy<H+q.sr;
  if(moonVisible&&!seen&&q&&!sim.photo&&sim.focus!=='quantum'){
    stepMoon();
    frozenKey='';
    layout();positionCamera();
  }
  moonVisible=seen;
  if(pointer&&!drag&&!sim.quiet&&!document.querySelector('.name:hover'))setHover(hit(pointer.x,pointer.y));
  // A paused desktop with a stationary camera can keep its last canvas frame.
  const settled=sim.paused&&blend===target&&Object.keys(view).every(key=>goal[key]===view[key]);
  const key=settled?[sim.t,sim.hover,sim.focus,sim.transparency,sim.photo,sim.inside,sim.interior,sim.inspectScout,options.realScale,sim.moon,W,H,dpr,options.labels,options.orbits,options.poles,options.light,options.focusFront,options.language,...Object.values(view),inspect.yaw,inspect.pitch].join('|'):'';
  if(key&&key===frozenKey)return;
  frozenKey=key;
  draw(sim.t);updateTime();updateObservation();
}
window.addEventListener('resize',()=>{
  frozenKey='';drag=pointer=null;$('space').classList.remove('drag');
  resize();if(sim.focus==='stranger')goal.pitch=strangerTilt-base;
});
document.addEventListener('visibilitychange',visibility);
$('space').addEventListener('contentvisibilityautostatechange',e=>{sim.skipped=e.skipped;visibility()});
resize();labelNodes();setupEvents();
catalog();applyLanguage();
visibility();
