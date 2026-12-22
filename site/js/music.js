'use strict';

// Additive synthesis. The score contains sparse oscillator settings for each
// instrument. Crossfade adjacent banks with complementary raised cosines.
// Measuring phase at the centre keeps partials coherent through pitch bends.
const synthesize=(()=>{
  const {rate}=musicScore;
  const cosines=Float32Array.from({length:32768},(_,i)=>Math.cos(2*Math.PI*i/32768));
  const levels=Float32Array.from({length:256},(_,i)=>10**((i-240)/50));
  function addTone(bank,phase,step,amplitude){
    for(let k=0,n=bank.length;k<n;k++,phase+=step)bank[k]+=amplitude*cosines[phase&32767];
  }
  // The broad, unpitched component of a breath or stick attack is fresh
  // noise shaped by band-pass filters and the measured three-band envelope.
  const random=rng(74932);
  const noiseBands=[1770,3700,7550].map(f=>{
    const w=2*Math.PI*f/rate,a=Math.sin(w)/3;
    const samples=new Float32Array(131072);
    let x1=0,x2=0,y1=0,y2=0,power=0;
    for(let i=0;i<samples.length;i++){
      const x=random()-.5;
      const y=(a*(x-x2)+2*Math.cos(w)*y1-(1-a)*y2)/(1+a);
      samples[i]=y;power+=y*y;
      x2=x1;x1=x;y2=y1;y1=y;
    }
    const scale=.75/Math.sqrt(power/samples.length);
    for(let i=0;i<samples.length;i++)samples[i]*=scale;
    return samples;
  });
  return async function(audio,part,volume){
    const {length,layers}=part;
    const stereo=layers.some(layer=>layer.channel===1);
    const buffer=audio.createBuffer(stereo?2:1,length,rate);
    const mid=buffer.getChannelData(0),side=stereo?buffer.getChannelData(1):null;
    let last=performance.now();
    for(const {tones,channel,hop,noise} of layers){
      const data=channel?side:mid,params=atob(tones);
      const texture=noise&&atob(noise),seed=random()*131072|0;
      const bank=new Float32Array(hop*2);
      const envelope=Float32Array.from(bank,(_,i)=>volume*(.5-.5*Math.cos(Math.PI*i/hop)));
      for(let frame=0,p=0;p<params.length;frame++){
        bank.fill(0);
        const count=params.charCodeAt(p++);
        for(let j=0;j<count;j++){
          const frequency=(params.charCodeAt(p++)+256*params.charCodeAt(p++))/5;
          const amplitude=levels[params.charCodeAt(p++)];
          const step=frequency*32768/rate;
          const phase=params.charCodeAt(p++)*128-step*hop;
          addTone(bank,phase,step,amplitude);
        }
        const offset=frame*hop-hop;
        const end=Math.min(bank.length,length-offset);
        for(let k=Math.max(0,-offset);k<end;k++)data[offset+k]+=bank[k]*envelope[k];
        if(texture&&offset+hop<length)for(let j=0;j<3;j++){
          const band=noiseBands[j],pos=3*frame+j;
          const from=levels[texture.charCodeAt(pos)]*volume;
          const delta=(levels[texture.charCodeAt(pos+3)]*volume-from)/hop;
          const start=offset+hop;
          for(let i=0;i<hop&&i+start<length;i++){
            data[i+start]+=(from+i*delta)*band[(i+start+seed)&131071];
          }
        }
        // Keep the map responsive even on first use in an offline webview.
        if(!(frame%16)&&performance.now()-last>8){
          if(globalThis.scheduler?.yield)await scheduler.yield();
          else await new Promise(resolve=>setTimeout(resolve,0));
          last=performance.now();
        }
      }
    }
    if(stereo)for(let i=0;i<length;i++){
      const m=mid[i],s=side[i];
      mid[i]=m+s;side[i]=m-s;
    }
    return buffer;
  };
})();

async function renderSignals(audio){
  // Balance solo loudness without flattening dynamics inside a performance.
  const gains={ember:.85,rock:.62,brittle:.76,giant:.72,dark:3,sixth:.47,stranger:1.02};
  const buffers={};
  for(const [id,gain] of Object.entries(gains))buffers[id]=await synthesize(audio,musicScore[id],gain);
  return buffers;
}

// One clock for the contraction, the compression wave, the arrival of the
// ejecta and the mask. All offsets below are seconds from the blue flash.
// The brief near-vacuum before it is intentional. No suit or UI sounds.
async function renderNova(audio){
  const rate=musicScore.rate,duration=LOOP-schedule.collapse;
  const buffer=audio.createBuffer(2,Math.round(duration*rate),rate);
  const left=buffer.getChannelData(0),right=buffer.getChannelData(1);
  const random=rng(73021);
  const impact=schedule.whiteout-schedule.nova,mask=schedule.mask-schedule.nova;
  // Band-pass excited by seeded noise, normalized to unit RMS for any Q.
  function band(hz,q,cutoff=0){
    const w=TAU*hz/rate,a=sin(w)/(2*q);
    const b=sqrt(12*a/(1+a)),c=2*cos(w)/(1+a),d=(a-1)/(1+a);
    const rolloff=1-Math.exp(-TAU*cutoff/rate);
    let x1=0,x2=0,y1=0,y2=0,p=0,s=0;
    return ()=>{
      const x=random()-.5,y=b*(x-x2)+c*y1+d*y2;
      x2=x1;x1=x;y2=y1;y1=y;
      if(!cutoff)return y;
      // Contain the low pressure pulse below the noisy, later wavefront.
      p+=rolloff*(y-p);s+=rolloff*(p-s);
      return 1.44*s;
    };
  }
  // Linear amplitude breakpoints measured in broad bands in final.mp4.
  function envelope(points){
    let k=0;
    return t=>{
      if(t<points[0]||t>=points[points.length-2])return 0;
      while(t>=points[k+2])k+=2;
      return mix(points[k+1],points[k+3],(t-points[k])/(points[k+2]-points[k]));
    };
  }
  const inward=envelope([-10,0,-7,.012,-5,.035,-3.8,.05,-2,.024,-1,.009,-.89,0]);
  const suction=envelope([-9,0,-6,.01,-3,.022,-2.8,.037,-2.2,.021,-1.15,.032,-.95,.01,-.54,0]);
  const pressure=envelope([0,0,.048,.22,.22,.14,.47,.072,.82,.22,1.04,.16,1.55,.05,
    2.7,.11,4,.08,6,.026,impact-10,.039,impact-4,.082,impact-.55,.154,impact,.23,impact+.48,.059,impact+1.6,0]);
  const wind=envelope([.46,0,.84,.024,1.28,.004,4,.005,7,.01,impact-10,.014,impact-4,.041,
    impact-1.4,.028,impact-.12,.056,impact+.45,.013,impact+1.75,0]);
  const embers=envelope([1,0,5,.001,8,.004,impact-5,.009,impact-.8,.012,impact+.3,.021,impact+1.8,0]);
  const sub=band(48,2.4,92),rumble=band(85,1.7,127),rocks=band(205,1.2,345),hollow=band(395,6);
  const l=band(1380,1.3),r=band(1550,1.3),fineL=band(5400,1.6),fineR=band(6500,1.5);
  const buffeting=band(9,1),flutter=band(26,1.7),crackle=band(3900,2.3);
  const whisper=band(2.3,1.1),whine=band(730,16),whistle=band(1880,23);
  let pitch=0,sparks=0;
  for(let i=0;i<left.length;i++){
    const t=i/rate+schedule.collapse-schedule.nova;
    const low=sub(),mid=rumble(),grind=rocks(),resonance=hollow();
    const gust=clamp(1+.21*buffeting()+.07*flutter(),.3,1.8);
    const fire=embers(t),air=wind(t),pull=inward(t),rush=suction(t);
    const whoosh=smooth(.36,.81,t)*(1-smooth(.81,1.26,t));
    const shock=t<0?0:Math.exp(-5*t)*smooth(0,.018,t);
    const strike=smooth(impact-.44,impact,t)*(1-smooth(impact,impact+.32,t));
    // The rumbling crust filters up into a narrowing, rising whistle.
    const rise=smooth(-4.8,-.94,t);
    pitch+=TAU*(84+323*rise+13*grind)/rate;
    let body=pull*(.43*low+.74*mid+.42*grind)*gust;
    body+=rush*((1-rise)*.66*grind+rise*(.61*resonance+.36*sin(pitch)))*gust;
    body+=pressure(t)*(.63*low+.7*mid+.09*smooth(.5,1.4,t)*grind);
    if(shock)body+=shock*.23*sin(TAU*(46*t+.75*(1-Math.exp(-30*t))));
    body+=whoosh*.14*sin(TAU*(94*t-24*t*t));
    body+=strike*(.062*grind+.085*mid)+air*.52*grind*gust;
    // Short, asymmetrical snaps at the leading edge of the plasma.
    if(random()<fire*.27+strike*.02)sparks=(random()-.5)*(fire*9+strike*.21);
    sparks*=.975;
    const snap=sparks*crackle(),hiss=(air+.24*rush)*(.55+.32*gust);
    const eddy=clamp(.68+.38*whisper(),.2,1.3);
    const dust=fire*eddy;
    body+=air*(.31*whine()+.23*whistle())*eddy;
    let a=body+hiss*l()+dust*fineL()+snap,b=body+hiss*r()+dust*fineR()-snap*.46;
    // A quiet, beating 41 Hz drone rises out of the black. The upper eye
    // opens onto one short intake of air, then the new loop takes over.
    const u=t-mask;
    if(u>-.4){
      const fade=smooth(-.4,3.85,u)*(1-smooth(5.55,5.7,u));
      const tone=.044*sin(TAU*40.8*u)+.016*sin(TAU*81.6*u)+.012*sin(TAU*122.4*u)
        +.011*sin(TAU*65*u)+.005*sin(TAU*488.8*u);
      const entry=smooth(5.14,5.56,u)*(1-smooth(5.56,5.7,u));
      a+=fade*(tone+.006*sin(TAU*82.3*u))+entry*(.08*low+.016*l());
      b+=fade*(tone+.006*sin(TAU*80.9*u))+entry*(.08*low+.016*r());
    }
    left[i]=.87*Math.tanh(a);
    right[i]=.87*Math.tanh(b);
    if(i%24000===23999)await new Promise(resolve=>setTimeout(resolve,0));
  }
  return buffer;
}
