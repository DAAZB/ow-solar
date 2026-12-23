'use strict';

const signalscope=(()=>{
  const travelers=['ember','rock','brittle','giant','dark'];
  const ids=[...travelers,'sixth','stranger'];
  const sources=[...ids,'timber'];
  // Both ends of the bramble seed lead to the same harmonica.
  const playerFor=id=>id==='timber'?'dark':id==='twins'?'ember':id;
  const players={
    ember:['切特','Chert'],rock:['埃斯科','Esker'],brittle:['瑞拜克','Riebeck'],
    giant:['加布罗','Gabbro'],dark:['费尔德斯巴','Feldspar'],
    sixth:['所莱内姆','Solanum'],stranger:['幽禁者','The Prisoner']
  };
  // Relative levels fitted against the full seven-player passage of Encore.
  const ensembleLevels={ember:.274,rock:.395,brittle:.288,giant:.321,dark:.078,sixth:.429,stranger:.43};
  // Beats at 92 BPM, measured against the supplied Encore recording.
  // Each part enters on a phrase boundary, then fades to its own cutoff.
  const arrangement={
    brittle:[0,344,352],dark:[32,288,308],giant:[64,256,288],
    ember:[96,264,300],rock:[128,312,320],sixth:[160,256,280],stranger:[192,256,296]
  };
  const discoveryKey='outerwilds.signalscope.discoveries';
  const locationKey='outerwilds.discoveries.locations';
  const locationIds=['stranger'];
  const discoveries=new Set(),locations=new Set();
  try{
    const saved=localStorage.getItem(discoveryKey)?.split(',')||[];
    for(const id of ids)if(saved.includes(id))discoveries.add(id);
  }catch{} // Some offline hosts disable local storage.
  try{
    const saved=localStorage.getItem(locationKey)?.split(',')||[];
    for(const id of locationIds)if(saved.includes(id))locations.add(id);
  }catch{}
  const reticle=$('reticle'),button=$('ensemble'),wave=$('waveform').getContext('2d');
  // Signal strength colour: white at rest, the screenshot text red as the
  // midpoint, and the screenshot ring green at full strength.
  const reticleStops=[[255,255,255],[168,95,95],[128,254,166]];
  function reticleColor(level){
    const k=clamp(level)*2,i=k<1?0:1,t=k-i;
    return 'rgb('+reticleStops[i].map((v,j)=>Math.round(mix(v,reticleStops[i+1][j],t))).join(',')+')';
  }
  const title=button.querySelector('span'),status=$('identified'),samples=new Float32Array(1024);
  const trace=wave.createLinearGradient(0,0,wave.canvas.width,0);
  trace.addColorStop(0,'#ffaf6500');trace.addColorStop(.17,'#ffaf65');
  trace.addColorStop(.5,'#ffdfad');trace.addColorStop(.83,'#ffaf65');trace.addColorStop(1,'#ffaf6500');
  let active=false,ensemble=false,tap=null;
  let score,output,analyser,voices;
  let lastMoon,echoWorld,echo,echoExpires=0;
  const echoLifetime=6000;
  const glow=$('echo'),hint=$('signalHint');
  const markers=[$('discoveries'),$('signalList')].map(list=>ids.map(id=>{
    const marker=document.createElement('span');
    marker.className='voice'+(travelers.includes(id)?'':' secret');
    marker.dataset.id=id;
    marker.setAttribute('role','listitem');
    marker.append(document.createElement('span'));
    list.append(marker);
    return marker;
  }));

  // A finger has no hover position after release. Remember the last tap
  // so a signal in empty space (the sixth location) can still be heard.
  document.addEventListener('pointerup',e=>{
    if(!e.isPrimary)return;
    tap=active&&e.pointerType==='touch'&&$('space').contains(e.target)?mapPoint(e.clientX,e.clientY):null;
  },{passive:true});
  window.addEventListener('resize',()=>{tap=null});

  function showUnlock(){
    button.hidden=!travelers.every(id=>discoveries.has(id));
    title.textContent=discoveries.size===ids.length?'Travelers’ encore':'Travelers';
    for(const list of markers)for(const marker of list){
      const id=marker.dataset.id,found=discoveries.has(id);
      const secret=!travelers.includes(id),known=found||!secret;
      const name=known?tr(...players[id]):'';
      marker.firstChild.textContent=name;
      marker.hidden=secret&&!found;
      marker.classList.toggle('found',found);
      if(marker.hidden)marker.removeAttribute('aria-label');
      else marker.setAttribute('aria-label',name+' · '+(found?tr('已发现','Found'):tr('未发现','Undiscovered')));
    }
    if(typeof syncDiscoveryState==='function')syncDiscoveryState();
  }
  function discover(id){
    if(!ids.includes(id)||discoveries.has(id))return;
    discoveries.add(id);
    try{localStorage.setItem(discoveryKey,[...discoveries].join(','))}catch{}
    showUnlock();
  }
  function discoverLocation(id){
    if(!locationIds.includes(id)||locations.has(id))return;
    locations.add(id);
    try{localStorage.setItem(locationKey,[...locations].join(','))}catch{}
    showUnlock();
  }
  function resetDiscoveries(){
    if(ensemble)finishEnsemble();
    discoveries.clear();
    locations.clear();
    try{localStorage.removeItem(discoveryKey);localStorage.removeItem(locationKey)}catch{}
    showUnlock();
  }

  // Keep the sixth location in world coordinates. Every jump there leaves a
  // fresh echo at the Moon's previous position, even after Solanum is found.
  function observeMoon(q){
    if(q){
      lastMoon=unproject(q.original||q);
      echoWorld=null;echoExpires=0;
    }else if(sim.moon===5&&lastMoon){
      echoWorld=lastMoon;echoExpires=performance.now()+echoLifetime;
      lastMoon=null;
    }else if(sim.moon!==5){
      echoWorld=null;echoExpires=0;lastMoon=null;
    }
    echo=echoWorld&&screenPoint(inView(project(...echoWorld)));
    if(echo)echo.sr=14;
  }
  function updateGuide(){
    // The glow is only a transient trace; the signal itself stays at this
    // spot for as long as the Moon remains in the sixth location.
    const show=echoWorld&&performance.now()<echoExpires&&available('sixth');
    glow.toggleAttribute('hidden',!show);
    hint.toggleAttribute('hidden',!show||active||discoveries.has('sixth'));
    if(show)glow.style.transform='translate('+echo.sx+'px,'+echo.sy+'px) translate(-50%,-50%)';
  }
  function sourcePoint(id){
    return id==='sixth'?echo:byId[id];
  }

  async function start(){
    // Rapid toggles share one render. Schedule the performance against
    // the audio clock so it keeps its tempo even on a paused map.
    const buffers=await (score??=renderSignals(audio));
    if(!(active||ensemble)||voices)return;
    output=audio.createGain();
    analyser=audio.createAnalyser();
    analyser.fftSize=samples.length;
    analyser.connect(output).connect(musicBus);
    output.gain.value=0;
    voices={};
    const when=audio.currentTime+.02;
    for(const id of ids){
      if(ensemble&&!discoveries.has(id))continue;
      const source=audio.createBufferSource(),gain=audio.createGain();
      source.buffer=buffers[id];source.loop=true;
      gain.gain.value=0;
      source.connect(gain);
      const voice={source,gain:gain.gain,level:0};
      // The cloaking field lets a muffled trace of the strings through.
      if(id==='stranger'&&!ensemble){
        const filter=audio.createBiquadFilter();
        filter.frequency.value=400;
        gain.connect(filter).connect(analyser);
        voice.filter=filter;
      }else gain.connect(analyser);
      if(ensemble){
        // Enter at the correct phase of the 64-beat loop, including
        // mid-loop entrances. The last banjo release ends the performance.
        const [enter,fade,end]=arrangement[id],beat=source.buffer.duration/64;
        const level=ensembleLevels[id],begin=when+enter*beat;
        gain.gain.setValueAtTime(0,begin);
        gain.gain.linearRampToValueAtTime(level,begin+(enter ? .45 : .025));
        gain.gain.setValueAtTime(level,when+fade*beat);
        gain.gain.linearRampToValueAtTime(0,when+end*beat);
        if(id==='brittle')source.onended=finishEnsemble;
        source.start(begin,enter%64*beat,(end-enter)*beat);
      }else source.start(when);
      voices[id]=voice;
    }
    output.gain.setTargetAtTime(.85,audio.currentTime,.035);
  }
  function stop(){
    updateAmbience(0);
    if(!voices)return;
    // A suspended clock cannot finish a fade. Stop muted sources now
    // so they cannot leak into the next unmute.
    const now=audio.currentTime,fade=soundOn&&audio.state==='running';
    if(fade)output.gain.setTargetAtTime(0,now,.025);
    else setGain(output,0);
    for(const {source} of Object.values(voices)){
      source.onended=null;
      source.stop(fade?now+.2:now);
    }
    voices=output=analyser=null;
    samples.fill(0);
  }
  // Opening or closing the scope during a performance leaves it in time.
  function syncPlayback(){
    $('scope').setAttribute('aria-pressed',active);
    button.setAttribute('aria-pressed',ensemble);
    $('receiver').hidden=!active;
    if(!active)tap=null;
    if(!active||ensemble)status.textContent='';
    if(!active&&!ensemble)stop();
    else if(!voices){
      start().catch(()=>{
        score=null;
        if(!active&&!ensemble)return;
        active=ensemble=false;
        syncPlayback();
        toast(tr('无法播放信号镜音乐','Signalscope audio unavailable'));
      });
    }
    updateSound();
  }
  function toggle(){
    closePopup();
    if(!ensureAudio())return;
    active=!active;
    syncPlayback();
  }
  function toggleEnsemble(){
    if(button.hidden||finale.active||!ensureAudio())return;
    if(ensemble)return finishEnsemble();
    stop();
    ensemble=true;
    syncPlayback();
  }
  function finishEnsemble(){
    stop();
    ensemble=false;
    syncPlayback();
  }
  function available(id){
    const b=sourcePoint(id);
    if(finale.active||sim.inspectScout||!b?.visible||b.sx+b.sr<0||b.sx-b.sr>W||b.sy+b.sr<0||b.sy-b.sr>H)return false;
    if(id==='stranger')return true;
    return !sim.inside;
  }
  function drawWave(){
    if(analyser&&soundOn&&options.scopeLevel&&!finale.active)analyser.getFloatTimeDomainData(samples);
    else samples.fill(0);
    const {width,height}=wave.canvas;
    wave.clearRect(0,0,width,height);
    wave.beginPath();
    for(let i=0;i<samples.length;i++){
      const x=i/(samples.length-1);
      const y=Math.tanh(samples[i]*5)*sin(Math.PI*x);
      wave.lineTo(width*x,height*(.5-.47*y));
    }
    wave.strokeStyle=trace;wave.lineWidth=2.5;wave.stroke();
  }
  // Nearby, keep a silent neighbour (especially Ash) from picking up
  // a full-strength signal. At a distance, the receiver spans many orbits.
  function silentGap(x,y){
    let gap=Infinity;
    for(const b of Object.values(byId)){
      if(!b.visible||b.cloaked||ids.includes(playerFor(b.id)))continue;
      gap=min(gap,hypot(x-b.sx,y-b.sy)-b.sr);
    }
    return gap;
  }
  function update(){
    if(button.disabled!==finale.active)button.disabled=finale.active;
    updateGuide();
    if(!active&&!ensemble)return;
    const scanning=active&&!ensemble&&!finale.active;
    // Read the normal map state without capturing clicks or changing focus.
    const cursor=pointer||tap;
    const x=cursor?.x??W*.5,y=cursor?.y??H*.5;
    const range=max(36,min(W,H)*.09);
    // At a distant overview the beam hears the five-explorer chorus; aiming
    // directly at the sixth location still works up close and before discovery.
    const onEcho=scanning&&cursor&&available('sixth')&&hypot(x-echo.sx,y-echo.sy)<=echo.sr&&
      (view.z>=.4||sim.focus||!discoveries.has('sixth'));
    const wide=onEcho?0:1-smooth(.13,.4,view.z);
    const gap=scanning?silentGap(x,y):Infinity;
    const levels={};
    let peak=0,total=0,identified=null,identifiedNear=Infinity;
    for(const sourceId of sources){
      const id=playerFor(sourceId);
      let level=0;
      if(scanning&&available(sourceId)){
        const source=sourcePoint(sourceId);
        const edge=max(0,hypot(x-source.sx,y-source.sy)-source.sr);
        // Every signal inside the reticle falls off on its own distance.
        // Focus and hover no longer decide which body is allowed to sound.
        const near=edge===0?1:(1-smooth(3,range,edge))*smooth(0,min(16,edge),gap);
        // Only the five ordinary signals join the distant chorus. Panning
        // the beam off the system still lets each voice fade independently.
        const far=travelers.includes(id)?1-smooth(.8*range,range,edge):0;
        level=mix(near,far,wide);
        if(id==='stranger'&&!sim.inside)level*=.18;
        if(!wide&&cursor&&level===1){
          const distance=hypot(x-source.sx,y-source.sy);
          if(!identified||distance<identifiedNear){identified=id;identifiedNear=distance;}
        }
      }
      // The nearer of Feldspar's two sources wins, never sum them.
      const previous=levels[id]||0;
      levels[id]=max(previous,level);
      total+=levels[id]-previous;peak=max(peak,level);
    }
    if(onEcho)identified='sixth';
    if(identified)discover(identified);
    if(voices&&!ensemble)for(const id of ids){
      const voice=voices[id];
      const level=levels[id]*mix(1/max(1,total),ensembleLevels[id],wide);
      if(voice.filter&&voice.clear!==sim.inside){
        voice.clear=sim.inside;
        voice.filter.frequency.setTargetAtTime(voice.clear?9000:400,audio.currentTime,.15);
      }
      if(level!==voice.level){
        const fade=id==='stranger'?.16:.045;
        if(soundOn&&audio.state==='running')voice.gain.setTargetAtTime(level,audio.currentTime,fade);
        else voice.gain.setValueAtTime(level,audio.currentTime);
        voice.level=level;
      }
    }
    if(voices)updateAmbience(finale.active?0:ensemble?1:peak);
    if(!active||sim.quiet)return;
    const message=identified?tr('已识别的信号：','Identified signal: ')+tr(...players[identified]):'';
    if(status.textContent!==message)status.textContent=message;
    reticle.toggleAttribute('hidden',finale.active||!cursor);
    const radius=mix(26,range,wide);
    reticle.style.setProperty('--diameter',radius*80/33+'px');
    reticle.style.transform='translate('+x+'px,'+y+'px) translate(-50%,-50%)';
    reticle.style.color=reticleColor(peak);
    drawWave();
  }
  return {get active(){return active},get enabled(){return active||ensemble},
    toggle,update,available,observeMoon,toggleEnsemble,showUnlock,resetDiscoveries,discoverLocation,
    hasDiscovered:id=>discoveries.has(id),hasLocation:id=>locations.has(id)};
})();
