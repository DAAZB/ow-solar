'use strict';

// The cut of End Times in the game overlaps the onset of the collapse.
const finale=(()=>{
  const start=schedule.musicEnd-musicScore.endTimes.length/musicScore.rate;
  const cues=[
    {from:start,to:schedule.musicEnd,render:()=>synthesize(audio,musicScore.endTimes,.30)},
    {from:schedule.collapse,to:LOOP,render:()=>renderNova(audio)}
  ];
  const sources=new Set();
  let gated=false,output,anchor;

  function stop(){
    for(const source of sources)source.stop();
    sources.clear();
    anchor=null;
  }
  function play(buffer,when,offset,length,fadeIn,fadeOut){
    const source=audio.createBufferSource(),gain=audio.createGain();
    source.buffer=buffer;
    source.connect(gain).connect(output);
    gain.gain.setValueAtTime(0,when);
    gain.gain.linearRampToValueAtTime(1,when+fadeIn);
    gain.gain.setValueAtTime(1,when+length-fadeOut);
    gain.gain.linearRampToValueAtTime(0,when+length);
    source.onended=()=>sources.delete(source);
    sources.add(source);
    source.start(when,offset,length);
  }
  function scheduleCue(cue,now){
    const {speed,time,clock}=anchor;
    const end=clock+(cue.to-time)/speed;
    if(!cue.buffer||now>=end)return;
    const begin=clock+(cue.from-time)/speed;
    const until=now+Math.max(.3,1.5/sim.fps);
    // At 1x each cue is one continuous source. At other rates overlap
    // short excerpts on the same clock so fast-forward never raises pitch.
    const step=speed===1?Infinity:.125;
    while(cue.next<Math.min(until,end)){
      const when=Math.max(now,cue.next),length=Math.min(end-when,step+.025);
      const offset=Math.min((when-begin)*speed,cue.buffer.duration-length);
      const fadeIn=Math.min(length/2,when===cue.next&&cue.overlap ? .025 : .004);
      const fadeOut=Math.min(length/2,length>step ? .025 : .004);
      play(cue.buffer,when,Math.max(0,offset),length,fadeIn,fadeOut);
      cue.next=when+step;
      cue.overlap=true;
    }
  }
  function update(seek=false){
    const now=audio.currentTime,active=sim.t>=start;
    if(active!==gated){
      gated=active;
      updateMix();
    }
    const enabled=soundOn&&options.level>0&&!audioBlocked();
    // Render once just ahead of each cue, or on a direct seek. A completed
    // render only fills the cache. It cannot restart audio after a rewind.
    if(enabled)for(const cue of cues){
      if(cue.loading||sim.t<cue.from-10*sim.speed||sim.t>=cue.to)continue;
      cue.loading=true;
      cue.render().then(buffer=>cue.buffer=buffer).catch(error=>{
        console.error(error);
        toast(tr('无法合成循环末段声音','Finale audio unavailable'));
      });
    }
    if(!active||!enabled||sim.paused||audio.state!=='running'){
      if(anchor)stop();
      return;
    }
    if(!output)output=gainNode(backgroundBus,.85);
    if(seek||!anchor||anchor.speed!==sim.speed||Math.abs((sim.t-anchor.time)/sim.speed-(now-anchor.clock))>.12){
      stop();
      anchor={clock:now,time:sim.t,speed:sim.speed};
      for(const cue of cues){
        cue.next=now+Math.max(0,(cue.from-sim.t)/sim.speed);
        cue.overlap=false;
      }
    }
    for(const cue of cues)scheduleCue(cue,now);
  }
  return {start,get active(){return sim.t>=start},update};
})();
