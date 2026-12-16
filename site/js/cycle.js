'use strict';
// Each moving group has one rigid transform. A shard uses the same vertices
// on both sides of the warp. Its exit transform is one bank after its entry.
const smooth=(start,end,t)=>{
  const f=clamp((t-start)/(end-start));
  return f*f*(3-2*f);
};
function movementRig(library){
  const poses=new Float32Array(256*16);
  const shards=[],sections=[];
  function register(mesh,isCrust){
    const {vertices:v,indices}=mesh,groups=new Map();
    for(let n=0;n<v.length;n+=8){
      const tag=v[n+7];
      if(isCrust?tag<=0:tag> -11||tag< -13)continue;
      let g=groups.get(tag);
      if(!g){
        const bank=isCrust?shards:sections;
        g={tag,id:(isCrust?1:241)+bank.length,center:[0,0,0],count:0,bound:0};
        bank.push(g);groups.set(tag,g);
      }
      for(let j=0;j<3;j++)g.center[j]+=v[n+j];
      g.count++;v[n+7]=g.id;
    }
    for(const g of groups.values())g.center=g.center.map(x=>x/g.count);
    if(!isCrust)return;
    if(shards.length>118)throw Error('地壳分组超出变换缓冲区');
    for(let n=0;n<v.length;n+=8){
      const g=shards[v[n+7]-1];
      if(g)g.bound=max(g.bound,hypot(v[n]-g.center[0],v[n+1]-g.center[1],v[n+2]-g.center[2]));
    }
    if(indices){
      // Keep the falling triangles contiguous, so a single indexed call can
      // draw them around the white hole without another set of vertex data.
      const sorted=new Uint32Array(indices.length);
      let split=0;
      for(const index of indices)if(v[index*8+7]>0)sorted[split++]=index;
      mesh.falling=split;
      for(const index of indices)if(v[index*8+7]<=0)sorted[split++]=index;
      indices.set(sorted);
    }
  }
  register(library.brittle,true);
  register(library.probe,false);
  let seed,vector,events,lastTime,islands;
  function begin(next=(Math.random()*4294967296)>>>0){
    seed=next;
    const random=rng(seed);
    const az=random()*TAU,h=random()*2-1,r=sqrt(1-h*h);
    vector=[r*cos(az),r*sin(az),h];
    for(const g of shards){
      g.tower=g.tag===999;
      g.hit=g.tower?900+random()*180:50+random()*1226;
      g.arrival=g.hit+7+random()*8;
      g.turn=(random()-.5)*1.8;
      g.angle=random()*TAU;
      g.depth=(random()-.5)*1.06;
      g.range=g.tower?2.31:1.04+random()*1.42;
      g.rate=(random()-.5)*.041;
      g.scale=min(g.tower?1.45:.96,(g.tower?.57:.335)/g.bound);
    }
    events=shards.slice().sort((a,b)=>a.arrival-b.arrival);
    // Distribute the debris without stacking the larger pieces on the station.
    const occupied=[[1.2,-.74,.44],[0,0,.7]];
    for(const g of events.slice().sort((a,b)=>b.bound*b.scale-a.bound*a.scale)){
      const radius=g.bound*g.scale;
      let best=-Infinity;
      for(let n=0;n<28;n++){
        const a=random()*TAU,r=g.tower?2.31:1+random()*1.48;
        const x=cos(a)*r/sqrt(1+g.depth*g.depth),y=sin(a)*r/sqrt(1+g.depth*g.depth);
        let gap=Infinity;
        for(const [u,v,w] of occupied)gap=min(gap,hypot(x-u,y-v)-radius-w);
        if(gap>best){best=gap;g.angle=a;g.range=r;g.target=[x,y,radius]}
      }
      occupied.push(g.target);
    }
    const storms=rng(seed^0x563418);
    islands=Array.from({length:4},(_,i)=>({delay:i*29+10+storms()*8,period:109+storms()*46}));
    lastTime=undefined;
  }
  // Column-major pose, pivoted on each group's own centroid.
  function pose(g,slot,x,y,z,turn,roll,k){
    const i=slot*16,c=cos(turn)*k,s=sin(turn)*k,u=cos(roll),v=sin(roll);
    const [a,b,d]=g.center;
    poses[i]=c*u;poses[i+1]=c*v;poses[i+2]=-s;
    poses[i+4]=-k*v;poses[i+5]=k*u;poses[i+6]=0;
    poses[i+8]=s*u;poses[i+9]=s*v;poses[i+10]=c;
    poses[i+12]=x-(a*c+d*s)*u+b*k*v;
    poses[i+13]=y-(a*c+d*s)*v-b*k*u;
    poses[i+14]=z+a*s-d*c;poses[i+15]=k?1:0;
  }
  // Map local +Y to the surface normal and spin about it. Angles use
  // longitude from +X toward +Z, so the first lift stays on the limb.
  function radial(slot,lon,lat,height,spin){
    pose(origin,slot,height*cos(lat),height*sin(lat),0,spin,lat-Math.PI/2,1);
    const c=cos(lon),s=sin(lon);
    for(let i=slot*16;i<(slot+1)*16;i+=4){
      const x=poses[i],z=poses[i+2];
      poses[i]=c*x-s*z;poses[i+2]=s*x+c*z;
    }
  }
  const moorings=[[0,.012],[2.08,.23],[1.15,-.47],[-1.65,.64]];
  const winds=[[.62,.54],[2.93,-.24],[2.06,-1.14],[-1.38,-.19]];
  function update(t){
    if(lastTime===t)return false;
    lastTime=t;
    for(const g of shards){
      const f=clamp((t-g.hit)/(g.arrival-g.hit)),fall=f*f;
      const [x,y,z]=g.center;
      const scale=1-smooth(.68,1,f);
      pose(g,g.id,x*(1-fall),y*(1-fall),z*(1-fall),fall*g.turn,.46*fall,scale);
      const age=max(0,t-g.arrival),u=1-Math.exp(-age*.27);
      const a=g.angle+age*g.rate*.005;
      const d=(.45+(g.range-.45)*u)/sqrt(1+g.depth*g.depth);
      pose(g,g.id+120,d*cos(a),d*sin(a),d*g.depth,
        age*g.rate+g.turn,u*g.angle+age*g.rate*.38,g.scale*smooth(0,2.25,age));
    }
    for(const g of sections){
      const [x,y,z]=g.center;
      const tip=g.tag===-13,base=g.tag===-11;
      const f=1-Math.exp(-max(0,t-(base?.42:tip?.59:.49))*.93);
      const spin=f*(base?.10:tip?-1.27:.76)+f*sin(t*.033)*(base?.075:.27);
      pose(g,g.id,x+f*(base?.095:tip?-.215:-.045),y+f*(base?.05:tip?.415:-.39),
        z+f*(base?0:tip?-.20:.19),spin*.63,spin,1);
    }
    // Outward impulses rise and then fall back below the cloud layer.
    for(let j=0;j<islands.length;j++){
      const {period,delay}=islands[j],age=t-delay;
      const elapsed=age<0?age:(age+5)%period-5;
      const f=clamp(elapsed/14),lift=4*f*(1-f);
      const [lon,lat]=moorings[j],[windLon,windLat]=winds[j];
      const approach=1-smooth(0,11,abs(elapsed-6));
      const drift=.052*sin(t*.039+j)*(1-approach);
      const surface=seaLevel+.007;
      radial(j===3?240:244+j,lon+drift,lat,surface+(1.129-surface)*lift,.068*t+j);
      radial(j===3?239:252+j,mix(windLon,lon,approach)+.065*sin(t*.12)*(1-approach),
        mix(windLat,lat,approach),0,-t*(1.84+j*.29));
    }
    radial(251,0,Math.PI/2,0,-t*.44);
    radial(255,-2.64+.13*sin(t*.072),.29*cos(t*.046),0,t*2.11);
    // The tower tilts at the passage of the wave, but falls much later.
    const a=.53+(schedule.isles-schedule.dam)*TAU/62;
    const z=.056*sin(a*3)+.033*cos(a*8)-.071;
    const x=.61*cos(a),y=.61*sin(a);
    const roll=-.33*smooth(schedule.isles,schedule.isles+2,t)-1.29*smooth(1220,schedule.tower,t);
    const anchor={center:[x,y,z]};
    pose(anchor,247,x,y,z,0,roll,1);
    pose(anchor,250,x,y,z,0,roll,1-smooth(schedule.tower,schedule.tower+1,t));
    const landmark=(slot,seconds,offset,radius,k)=>{
      const angle=.53+seconds*TAU/62;
      const center=[radius*cos(angle),radius*sin(angle),.056*sin(angle*3)+.033*cos(angle*8)+offset];
      pose({center},slot,...center,0,0,k);
    };
    landmark(249,schedule.lowlands-schedule.dam,.06,.557,1-smooth(schedule.lowlands,schedule.lowlands+1,t));
    landmark(248,schedule.bridge-schedule.dam,0,.557,1-smooth(schedule.bridge,schedule.bridge+1,t));
    return true;
  }
  const origin={center:[0,0,0]};
  begin();
  return {begin,update,poses,sections,get islands(){return islands},get events(){return events},get seed(){return seed},get vector(){return vector}};
}
// The software fallback has different geometry and therefore different pivots.
const mainRig=movementRig(meshLibrary);
const fallbackRig=models.brittle===meshLibrary.brittle.vertices?mainRig:movementRig({
  probe:{vertices:models.probe},brittle:{vertices:models.brittle}
});
let cycle=mainRig;
function useRig(accelerated){
  const next=accelerated?mainRig:fallbackRig;
  if(cycle!==next){
    next.begin(cycle.seed);
    cycle=next;
  }
}
