'use strict';

const signalscope=(()=>{
  const travelers=['ember','rock','brittle','giant','dark'];
  const ids=[...travelers,'sixth','stranger'];
  const players={
    ember:['切特','Chert'],rock:['埃斯克','Esker'],brittle:['瑞拜克','Riebeck'],
    giant:['加布罗','Gabbro'],dark:['费尔德斯巴','Feldspar'],
    sixth:['索莱内姆','Solanum'],stranger:['幽禁者','The Prisoner']
  };
  // Relative levels fitted against the full seven-player passage of Encore.
  const ensembleLevels={ember:.274,rock:.395,brittle:.288,giant:.321,dark:.078,sixth:.429,stranger:.43};
  const discoveryKey='outerwilds.signalscope.discoveries';
  const discoveries=new Set();
  try{
    const saved=localStorage.getItem(discoveryKey)?.split(',')||[];
    for(const id of ids)if(saved.includes(id))discoveries.add(id);
  }catch{} // Some offline hosts disable local storage.
  const reticle=$('reticle'),button=$('ensemble'),wave=$('waveform').getContext('2d');
  const title=button.querySelector('span'),status=$('identified'),samples=new Float32Array(1024);
  const trace=wave.createLinearGradient(0,0,wave.canvas.width,0);
  trace.addColorStop(0,'#ffaf6500');trace.addColorStop(.17,'#ffaf65');
  trace.addColorStop(.5,'#ffdfad');trace.addColorStop(.83,'#ffaf65');trace.addColorStop(1,'#ffaf6500');
  let active=false,ensemble=false,tap=null;
  let score,output,analyser,voices;
  let lastMoon,echo;

  // A finger has no hover position after release. Remember the last tap
  // so a signal in empty space (the sixth location) can still be heard.
  document.addEventListener('pointerup',e=>{
    if(!e.isPrimary)return;
    tap=active&&e.pointerType==='touch'&&$('space').contains(e.target)?mapPoint(e.clientX,e.clientY):null;
  },{passive:true});
  window.addEventListener('resize',()=>{tap=null});

  function showUnlock(){
    title.textContent=discoveries.size===ids.length?'Travelers’ encore':'Travelers';
  }
  showUnlock();
  function discover(id){
    if(!ids.includes(id)||discoveries.has(id))return;
    discoveries.add(id);
    try{localStorage.setItem(discoveryKey,[...discoveries].join(','))}catch{}
    showUnlock();
  }

  // Remember the last sighting in world coordinates so its echo still
  // tracks the old location when we turn the map upside down.
  function observeMoon(q){
    if(q){
      lastMoon=unproject(q.original||q);
      echo=null;
    }else if(lastMoon&&sim.moon===5&&active){
      echo=screenPoint(inView(project(...lastMoon)));
      echo.sr=6;
    }
  }
  function sourcePoint(id){
    return id==='sixth'?echo:byId[id];
  }

  async function start(){
    // Rapid toggles share one render. All stems start on the same audio
    // sample and keep playing behind their faders, even on a paused map.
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
      const source=audio.createBufferSource(),gain=audio.createGain();
      source.buffer=buffers[id];source.loop=true;
      gain.gain.value=0;
      source.connect(gain);
      const voice={source,gain:gain.gain,level:0};
      // The cloaking field lets a muffled trace of the strings through.
      if(id==='stranger'){
        const filter=audio.createBiquadFilter();
        filter.frequency.value=400;
        gain.connect(filter).connect(analyser);
        voice.filter=filter;
      }else gain.connect(analyser);
      source.start(when);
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
    for(const voice of Object.values(voices))voice.source.stop(fade?now+.2:now);
    voices=output=analyser=null;
    samples.fill(0);
  }
  // The toolbar player and the receiver share one bank of stems. Neither
  // switch restarts the loop or changes the other switch's state.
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
    if(finale.active||!ensureAudio())return;
    ensemble=!ensemble;
    syncPlayback();
  }
  function available(id){
    const b=sourcePoint(id);
    if(finale.active||sim.inspectScout||!b?.visible||b.sx+b.sr<0||b.sx-b.sr>W||b.sy+b.sr<0||b.sy-b.sr>H)return false;
    if(id==='stranger'){
      const sun=byId.sun;
      return sim.inside||(sun.visible&&hypot(b.sx-sun.sx,b.sy-sun.sy)<b.sr+sun.sr);
    }
    if(id==='sixth')return sim.moon===5&&!sim.focus&&!sim.photo;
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
      if(!b.visible||b.cloaked||b.id==='twins'||ids.includes(b.id))continue;
      gap=min(gap,hypot(x-b.sx,y-b.sy)-b.sr);
    }
    return gap;
  }
  function update(){
    if(button.disabled!==finale.active)button.disabled=finale.active;
    if(!active&&!ensemble)return;
    const scanning=active&&!ensemble&&!finale.active;
    // Read the normal map state without capturing clicks or changing focus.
    const cursor=pointer||tap;
    const x=cursor?.x??W*.5,y=cursor?.y??H*.5;
    const selected=sim.focus||(pointer?.name===sim.hover?sim.hover:null);
    const target=selected==='twins'?'ember':selected;
    const gap=scanning&&!target?silentGap(x,y):Infinity;
    const range=max(36,min(W,H)*.09);
    const wide=sim.focus?0:1-smooth(.13,.4,view.z);
    const levels={};
    let peak=0,total=0,identified=null;
    for(const id of ids){
      let level=0;
      if(scanning&&available(id)){
        const source=sourcePoint(id);
        const edge=max(0,hypot(x-source.sx,y-source.sy)-source.sr);
        const near=target?Number(id===target):edge===0?1:
          (1-smooth(3,range,edge))*smooth(0,min(16,edge),gap);
        // Only the five ordinary signals join the distant chorus. Panning
        // the beam off the system still lets each voice fade independently.
        const far=travelers.includes(id)?1-smooth(.8*range,range,edge):0;
        level=mix(near,far,wide);
        if(id==='stranger'&&!sim.inside)level*=.18;
        if(!wide&&(cursor||sim.focus)&&level===1&&(!identified||sim.hover===id))identified=id;
      }
      levels[id]=level;total+=level;peak=max(peak,level);
    }
    if(identified)discover(identified);
    if(voices)for(const id of ids){
      const voice=voices[id];
      const included=travelers.includes(id)||discoveries.size===ids.length;
      let level=levels[id]*mix(1/max(1,total),ensembleLevels[id],wide);
      if(ensemble)level=finale.active||!included?0:ensembleLevels[id];
      if(voice.filter&&voice.clear!==(ensemble||sim.inside)){
        voice.clear=ensemble||sim.inside;
        voice.filter.frequency.setTargetAtTime(voice.clear?9000:400,audio.currentTime,.15);
      }
      if(level!==voice.level){
        const fade=ensemble||id==='stranger'?.16:.045;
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
    reticle.classList.toggle('tuned',peak>.05);
    drawWave();
  }
  return {get active(){return active},get enabled(){return active||ensemble},
    toggle,update,available,observeMoon,toggleEnsemble};
})();
