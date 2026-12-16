'use strict';
// Keep the generated-geometry fallback usable without the optional user-supplied FBX data.
// Indexed meshes share the same position / albedo / kind / motion layout.
const meshLibrary=(()=>{
  function sequential(vertices){
    return {vertices,indices:Uint32Array.from({length:vertices.length/8},(_,i)=>i)};
  }
  function extras(id){
    const vs=[];
    const copy=(source,kind,scale,motion=0,tint=null)=>{
      const data=models[source];
      for(let i=0;i<data.length;i+=8){
        if(data[i+6]!==kind)continue;
        vs.push(data[i]*scale,data[i+1]*scale,data[i+2]*scale,
          ...(tint||[data[i+3],data[i+4],data[i+5]]),kind,motion);
      }
    };
    if(id==='brittle')copy(id,5,1);
    if(id==='dark')copy(id,6,.35);
    if(id==='ash'||id==='ember'||id==='timber'){
      const data=models.sun;
      const isAsh=id==='ash',water=id==='timber';
      const radius=water?.69:isAsh?165/159:15/173;
      const col=water?[.12,.34,.42]:isAsh?[.87,.66,.404]:[.71,.39,.19];
      for(let i=0;i<data.length;i+=8)vs.push(data[i]*radius,data[i+1]*radius,data[i+2]*radius,...col,water?9:15,water?0:isAsh?-9:-10);
    }
    return new Float32Array(vs);
  }
  function decode(id,chunks){
    const tail=extras(id);
    let count=0,total=0;
    const parts=chunks.map(([n,kind,motion,text])=>{
      const raw=atob(text),bytes=new Uint8Array(raw.length);
      for(let i=0;i<bytes.length;i++)bytes[i]=raw.charCodeAt(i);
      count+=n;total+=(raw.length-9*n)/2;
      return {n,kind,motion,bytes,dv:new DataView(bytes.buffer)};
    });
    const vertices=new Float32Array(8*count+tail.length);
    const indices=new Uint32Array(total+tail.length/8);
    let base=0,k=0;
    for(const {dv,n,kind,motion,bytes} of parts){
      for(let j=0;j<n;j++){
        const at=(base+j)*8;
        for(let c=0;c<3;c++){
          vertices[at+c]=dv.getInt16(j*6+2*c,true)/10000;
          vertices[at+3+c]=bytes[n*6+j*3+c]/255;
        }
        vertices[at+6]=kind;vertices[at+7]=motion;
      }
      for(let j=n*9;j<bytes.length;j+=2)indices[k++]=base+dv.getUint16(j,true);
      base+=n;
    }
    vertices.set(tail,base*8);
    for(let i=0;i<tail.length/8;i++)indices[k++]=base+i;
    return {vertices,indices};
  }
  const all={};
  for(const [id,raw] of Object.entries(models)){
    all[id]=typeof proxyData!=='undefined'&&proxyData[id]?decode(id,proxyData[id]):sequential(raw);
  }
  // The probe's three GLB primitives are bronze, lamps and ivory. Retain
  // the sampled markings while bringing the two casing materials apart.
  if(all.scout.vertices!==models.scout){
    const v=all.scout.vertices;
    let at=0;
    for(const [count,kind] of proxyData.scout){
      const gain=at===0?[.64,.61,.86]:[1.34,1.43,1.65];
      for(let i=0;i<count;i++,at+=8){
        if(kind===1)v.set([.64,.83,1],at+3);
        else for(let j=0;j<3;j++)v[at+3+j]*=gain[j];
      }
    }
  }
  all.interior=sequential(models.stranger);
  return all;
})();
