'use strict';

// Solar effects are centred on the projected Sun. Only the last wash of
// light and the flight into the mask are in the observer's frame.
const supernova=(()=>{
  function createPlasma(gl,compile,noise){
    const program=gl.createProgram();
    gl.attachShader(program,compile(gl.VERTEX_SHADER,`#version 300 es
      uniform vec2 screen;
      uniform vec3 disc;
      out vec2 p;
      void main(){
        p=(vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.)*1.7;
        vec2 xy=disc.xy+p*disc.z;
        gl_Position=vec4((2.*xy/screen-1.)*vec2(1.,-1.),0.,1.);
      }`));
    gl.attachShader(program,compile(gl.FRAGMENT_SHADER,`#version 300 es
      precision highp float;
      uniform float age,sunD;
      uniform vec4 optics;
      uniform vec3 disc;
      in vec2 p;
      out vec4 color;
      ${noise}
      void main(){
        float r=length(p);
        if(r>1.7)discard;
        // Put the near face of the expanding sphere at the same depth scale
        // as the mesh renderer, so the plasma is hidden by bodies in front
        // of it and covers them once the front has swept past.
        float wS=max(.08,1.-optics.z*sunD);
        float R=disc.z*wS;
        float qx=p.x*disc.z*wS,qy=p.y*disc.z*wS;
        float px=(disc.x+p.x*disc.z-optics.x)*optics.z;
        float py=(disc.y+p.y*disc.z-optics.y)*optics.z;
        float A=px*px+py*py+1.;
        float S=px*qx+py*qy;
        float C=qx*qx+qy*qy-R*R;
        float det=S*S-A*C;
        gl_FragDepth=1.;
        if(det>=0.){
          float delta=(S+sqrt(det))/A;
          float depth=sunD+delta;
          float w=1.-optics.z*depth;
          gl_FragDepth=clamp(.55+.45*(.8-optics.w*depth/max(w,.0001)),0.,1.);
        }
        if(r<.48){color=vec4(1.);return;}
        // Moving sheets on two different depth slices of a turbulent front.
        vec3 q=vec3(p,sqrt(max(0.,1.21-r*r))*.45+age*.13);
        float broad=clouds(q*3.1);
        float curl=clouds(q*8.+broad*4.-age*.24);
        float folds=clouds(q*17.+curl*3.7+age*.34);
        float d=r+.22*(broad-.5)+.10*(curl-.5)+.055*(folds-.5);
        float crest=exp(-100.*abs(d-.976-.052*(folds-.5)));
        float veil=exp(-75.*abs(d-1.008+.047*(curl-.5)));
        float hot=1.-smoothstep(.62,.91,d+.065*(folds-.5));
        float ion=1.-smoothstep(.79,1.07,d);
        vec3 gas=mix(vec3(.23,.43,.87),vec3(.41,1.,1.),ion);
        gas+=vec3(.25,.42,.48)*(folds*.58+crest*.62+veil*.32);
        float density=1.-smoothstep(.88,1.12,d);
        float glow=.54*exp(-5.8*abs(r-.91))*(1.-smoothstep(1.1,1.68,r));
        color=vec4(mix(gas,vec3(1.),hot),min(1.,density+glow+.19*veil));
      }`));
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
    const uniforms=['screen','disc','age','optics','sunD'].map(name=>gl.getUniformLocation(program,name));
    return (x,y,r,age,w,h,view,sunD)=>{
      gl.useProgram(program);
      gl.uniform2f(uniforms[0],w,h);
      gl.uniform3f(uniforms[1],x,y,r);
      gl.uniform1f(uniforms[2],age);
      gl.uniform4f(uniforms[3],view.cx,view.cy,view.invF,view.depthRate);
      gl.uniform1f(uniforms[4],sunD);
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    };
  }

  const spectrum=[[-1,[250,18,4]],[2,[255,64,13]],[6,[255,137,35]],[8.7,[255,225,180]],[10,[138,193,255]]];
  // Fixed directions on the solar sphere for the prominence loops. Using
  // the same sun basis as the mesh makes them turn with the view instead
  // of staying a screen-space ring.
  const prominences=Array.from({length:45},(_,j)=>{
    const y=-.92+1.84*(j+.5)/45,a=j*2.39996323+1.2,r=sqrt(1-y*y);
    return [r*cos(a),y,r*sin(a)];
  });
  const streamSeed=rng(6047);
  const heatStreams=Array.from({length:26},(_,i)=>({
    angle:i*TAU/26+(streamSeed()-.5)*.15,
    width:.018+.058*streamSeed(),
    reach:.095+pow(streamSeed(),1.55)*.26,
    phase:streamSeed()*TAU,
    speed:.43+.42*streamSeed(),
    lean:(streamSeed()-.5)*.34
  }));

  // The long, quiet part of the loop used to be a single sliding surface
  // texture. This surrounding layer gives the photosphere visible depth:
  // broad waves of heated plasma roll off the limb, streamers sway in the
  // convection cell, and arches of plasma rise and drain back down. Everything
  // is drawn beneath the mesh pass, so nearby bodies and the Sun's own sphere
  // keep their real silhouettes.
  function boilingCorona(c,r,t,strength){
    const inherited=c.globalAlpha;
    const breathe=.5+.5*sin(t*.41);
    // Keep the overview clean and compact; resolving the limb at close range
    // reveals the full height of the arches and streamers.
    const close=smooth(48,155,byId.sun.sr),detail=mix(.42,1,close);
    c.save();
    c.scale(r,r);
    c.globalCompositeOperation='lighter';
    c.globalAlpha=inherited*strength;

    const warmth=c.createRadialGradient(0,0,.965,0,0,1.38);
    warmth.addColorStop(0,'rgba(255,151,26,0)');
    warmth.addColorStop(.07,'rgba(255,158,32,'+(.13+.025*breathe).toFixed(3)+')');
    warmth.addColorStop(.22,'rgba(255,119,17,.085)');
    warmth.addColorStop(.52,'rgba(255,83,10,.028)');
    warmth.addColorStop(1,'rgba(255,70,8,0)');
    c.fillStyle=warmth;
    c.fillRect(-1.42,-1.42,2.84,2.84);
    const feature=inherited*strength*mix(.62,1,close);
    c.globalAlpha=feature;

    // Soft, irregular sheets of plasma just outside the limb. Different
    // harmonics counter-rotate so each sheet buckles independently instead
    // of forming a fixed ring around the disc.
    const bands=[
      [1.035,.035,255,93,10,.105],
      [1.073,.032,255,124,17,.088],
      [1.115,.029,255,148,25,.071],
      [1.158,.026,255,171,37,.050]
    ];
    for(let k=0;k<bands.length;k++){
      const [base,thickness,red,green,blue,alpha]=bands[k];
      const phase=t*(.29+k*.041)+k*1.71,lead=k&1?-1:1;
      c.beginPath();
      for(let i=0;i<=96;i++){
        const a=i*TAU/96;
        const wave=.54*sin(5*a+lead*phase)+.31*sin(9*a-lead*phase*.77+k*1.3)+
          .15*sin(15*a+phase*.61+k*2.1);
        const radius=base+wave*(.019+k*.0032)+.006*sin(t*.37+k*1.4);
        const x=cos(a)*radius,y=sin(a)*radius;
        if(i)c.lineTo(x,y);else c.moveTo(x,y);
      }
      for(let i=96;i>=0;i--){
        const a=i*TAU/96;
        const wave=.48*sin(6*a-lead*phase*.84+k+.8)+.30*sin(11*a+lead*phase*.64+k*1.8)+
          .13*sin(18*a-phase*.52+k*2.6);
        const radius=base+thickness+wave*(.016+k*.0028)+.005*sin(t*.33+k*.9);
        c.lineTo(cos(a)*radius,sin(a)*radius);
      }
      c.closePath();
      c.fillStyle='rgba('+red+','+green+','+blue+','+alpha+')';
      c.fill();
    }

    // Flame-like heat streamers leave the surface, lean with the local flow
    // and dissolve into the outer glow.
    for(const stream of heatStreams){
      const sway=.085*sin(t*stream.speed*.48+stream.phase)+
        .035*sin(t*.27+stream.phase*2.3);
      const pulse=.56+.44*sin(t*stream.speed*.72+stream.phase*1.7);
      const reach=1.045+stream.reach*detail*(.72+.28*pulse);
      const width=stream.width*(.76+.24*pulse),span=reach-1.005;
      const bend=stream.lean*span+.015*sin(t*stream.speed*.55+stream.phase);
      c.save();
      c.rotate(stream.angle+sway);
      const hot=c.createLinearGradient(.975,0,reach,0);
      hot.addColorStop(0,'rgba(255,122,17,0)');
      hot.addColorStop(.18,'rgba(255,151,29,'+(.19+.10*pulse).toFixed(3)+')');
      hot.addColorStop(.52,'rgba(255,132,24,'+(.115+.055*pulse).toFixed(3)+')');
      hot.addColorStop(1,'rgba(255,99,14,0)');
      c.fillStyle=hot;
      c.beginPath();
      c.moveTo(.925,-width);
      c.bezierCurveTo(1.005,-width*1.15,1.005+span*.29,-width*.79+bend*.3,
        1.005+span*.63,-width*.30+bend);
      c.quadraticCurveTo(1.005+span*.9,-width*.08+bend,reach,bend);
      c.quadraticCurveTo(1.005+span*.93,width*.23+bend,1.005+span*.60,width*.46+bend);
      c.bezierCurveTo(1.005+span*.33,width*.77+bend*.35,1.008,width*1.12,.925,width);
      c.closePath();
      c.fill();
      c.restore();
    }

    // Anchored magnetic loops on the rotating sphere. Their rise and fall is
    // staggered; some are short rolling arches, others stretch well clear of
    // the limb in a close-up.
    const angles=surfaceAngles('sun'),local=sim.focus==='sun'&&!options.orbitFocus;
    const rot=scene3D.rotate(focusRotation,scene3D.basis(
      angles[0]+(local?inspect.yaw:0),angles[1]+(local?inspect.pitch:0),angles[2]));
    c.lineCap='round';c.lineJoin='round';
    for(let j=0;j<prominences.length;j++){
      const v=scene3D.rotate(rot,prominences[j]);
      if(v[2]<-.28)continue;
      const edge=smooth(-.28,.08,v[2]),ring=hypot(v[0],v[1]);
      if(ring<.77)continue;
      const life=(t*.054+j*.61803399)%1,rise=sin(life*Math.PI);
      if(rise<.025)continue;
      const seed=.5+.5*sin(j*12.913+1.74);
      const height=rise*detail*(.058+pow(seed,1.8)*.212);
      const lean=.026*sin(j*4.31+life*2.8)*rise;
      c.save();
      c.rotate(Math.atan2(-v[1],v[0]));
      c.scale(ring,ring);
      c.beginPath();
      c.moveTo(.947,-.052);
      c.bezierCurveTo(1.014+height*.46,-.067-height*.045,
        1.014+height*.91,-.018+lean*.35,1.016+height,lean);
      c.bezierCurveTo(1.014+height*.76,.076+lean*.24,
        1.002+height*.17,.083,.947,.052);
      const alpha=feature*edge;
      c.globalAlpha=alpha*(.09+.13*rise);
      c.strokeStyle='#ff6812';c.lineWidth=.043+.020*seed;c.stroke();
      c.globalAlpha=alpha*(.23+.15*rise);
      c.strokeStyle='#ffae38';c.lineWidth=.012+.005*seed;c.stroke();
      c.globalAlpha=alpha*(.16+.20*pow(rise,1.6));
      c.strokeStyle='#ffdea0';c.lineWidth=.0043;c.stroke();
      c.restore();
    }
    c.restore();
  }
  function corona(c,r){
    const age=smooth(750,1260,sim.t),s=sim.t-schedule.collapse;
    if(s<0){
      halo(c,0,0,r*2.9,'#d94a05',.29*(1-age));
      halo(c,0,0,r*1.69,'#ff7a02',.64*(1-age));
    }
    const boiling=1-smooth(700,940,sim.t);
    if(boiling>0)boilingCorona(c,r,sim.t,boiling);
    if(!age||sim.t>=schedule.nova)return;
    let i=1;
    while(s>spectrum[i][0])i++;
    const [t0,lo]=spectrum[i-1],[t1,hi]=spectrum[i];
    const heat='#'+lo.map((v,j)=>Math.round(mix(v,hi[j],smooth(t0,t1,s))).toString(16).padStart(2,'0')).join('');
    const blue=smooth(8,10,s);
    const reach=r*(1.77+5*blue);
    halo(c,0,0,reach,heat,age*.84);
    const limb=c.createRadialGradient(0,0,r*.84,0,0,reach);
    limb.addColorStop(0,heat);limb.addColorStop(.2,heat+'8c');limb.addColorStop(1,heat+'00');
    c.save();c.globalCompositeOperation='lighter';c.globalAlpha*=age*.63;
    circle(c,0,0,reach,limb);
    // Thin magnetic loops attached to the rotating solar surface.
    c.globalAlpha*=1-smooth(1,5,s);
    c.scale(r,r);c.lineCap='round';
    const angles=surfaceAngles('sun'),local=sim.focus==='sun'&&!options.orbitFocus;
    const rot=scene3D.rotate(focusRotation,scene3D.basis(
      angles[0]+(local?inspect.yaw:0),angles[1]+(local?inspect.pitch:0),angles[2]));
    for(let j=0;j<prominences.length;j++){
      const v=scene3D.rotate(rot,prominences[j]);
      if(v[2]<-.28)continue;
      const edge=smooth(-.28,.08,v[2]),ring=hypot(v[0],v[1]);
      if(ring<.78)continue;
      const u=(s*.098+j*.647)%1+1,life=u%1;
      const h=sin(life*Math.PI)*(.09+.15*sin(j*52)**2);
      c.save();
      c.rotate(Math.atan2(-v[1],v[0]));
      c.scale(ring,ring);
      c.globalAlpha*=edge;
      for(let k=0;k<6;k++){
        c.beginPath();c.moveTo(.94,-.06);
        c.bezierCurveTo(1.02+h*.62,-.14+k*.006,1.+h+.06*sin(j+k*.23),.048-h*.2,.94,.06);
        c.lineWidth=k===0?.035:.004;
        c.strokeStyle=k===0?'#ff500f23':'#ff881f77';c.stroke();
      }
      c.restore();
    }
    c.restore();
  }

  function radius(){
    const metres=waveRadius(sim.t);
    const {sx,sy,w}=byId.sun;
    const physical=display(metres,metres*.03)*scale/max(.08,w);
    // Once the front reaches the observer its apparent diameter sweeps
    // past the edges of the view, even on an ultrawide or a panned map.
    const reach=hypot(max(sx,W-sx),max(sy,H-sy));
    return mix(physical,max(physical,reach*1.87),smooth(schedule.whiteout-6,schedule.whiteout+.35,sim.t)**2);
  }
  // Depth of the near face of the expanding wave sphere at a screen point,
  // using the same projection as the mesh vertex shader. Beyond the sphere
  // silhouette there is no surface (and no occluder).
  function nearSurfaceDepth(x,y){
    const b=byId.sun,sunD=originDepth+b.depth*scale;
    const wS=max(.08,1-lens.invF*sunD),R=radius()*wS;
    const qx=(x-b.sx)*wS,qy=(y-b.sy)*wS;
    const px=(x-lens.cx)*lens.invF,py=(y-lens.cy)*lens.invF;
    const A=px*px+py*py+1,S=px*qx+py*qy,C=qx*qx+qy*qy-R*R;
    const det=S*S-A*C;
    return det<0?Infinity:sunD+(S+sqrt(det))/A;
  }
  function frontBodies(){
    const out=[];
    for(const b of Object.values(byId)){
      if(b===byId.sun||!b.visible||!(b.sr>0))continue;
      if(originDepth+b.depth*scale>nearSurfaceDepth(b.sx,b.sy))out.push(b);
    }
    return out;
  }
  function plasma(){
    const b=byId.sun;
    if(sim.t>=schedule.nova&&b.visible)
      scene3D.wave(b.sx,b.sy,radius(),sim.t-schedule.nova,originDepth+b.depth*scale);
  }
  // Deterministic ejecta on a sphere. Sample small groups with similar
  // velocities so that the initial burst breaks into glowing filaments.
  const random=rng(9193),dust=[];
  for(let i=0;i<160;i++){
    const a=random()*TAU,z=random()*2-1,v=.65+.33*random();
    for(let j=0;j<12;j++){
      const theta=a+.18*(random()-.5),depth=clamp(z+.16*(random()-.5),-1,1);
      const radial=sqrt(1-depth*depth)*(v+.12*random());
      dust.push([cos(theta)*radial,sin(theta)*radial,depth,.35+random()**4*1.68,TAU*random()]);
    }
  }
  const spark=surface(40);
  const g=spark.createRadialGradient(20,20,0,20,20,20);
  for(const [t,color] of [[0,'#fff'],[.1,'#e3ffff'],[.22,'#85cfffab'],[.45,'#5699ff3d'],[1,'#316fff00']])g.addColorStop(t,color);
  circle(spark,20,20,20,g);

  function burst(c){
    const t=sim.t-schedule.nova,b=byId.sun;
    if(t<0||!b.visible)return;
    const d=radius(),base=display(4000,120)*scale/b.w;
    const extent=hypot(W,H);
    c.save();
    // The 2D halo and ejecta must respect the same occlusion as the plasma.
    const front=frontBodies();
    if(front.length){
      c.beginPath();c.rect(0,0,W,H);
      for(const o of front){c.moveTo(o.sx+o.sr,o.sy);c.arc(o.sx,o.sy,o.sr,0,TAU);}
      c.clip('evenodd');
    }
    c.translate(b.sx,b.sy);
    if(!scene3D.accelerated){
      const light=c.createRadialGradient(0,0,0,0,0,d*1.3);
      light.addColorStop(0,'white');light.addColorStop(.53,'white');
      light.addColorStop(.67,'#96faff');light.addColorStop(.8,'#4888ef8a');light.addColorStop(1,'#3275ff00');
      circle(c,0,0,d*1.3,light);
      // A few translucent, rippling layers for software-only hosts.
      c.globalCompositeOperation='lighter';
      for(let j=0;j<5;j++){
        c.beginPath();
        for(let k=0;k<=160;k++){
          const a=k*TAU/160;
          const edge=d*(.86+.041*j+.023*sin(11*a+t+j*.43)+.017*sin(21*a-1.52*t)+.01*cos(47*a+2*t+j));
          c.lineTo(edge*cos(a),edge*sin(a));
        }
        c.closePath();c.fillStyle='#389fff15';c.fill();
        c.lineWidth=max(1,d*.006);c.strokeStyle='#a8eaff47';c.stroke();
      }
    }
    c.globalCompositeOperation='lighter';
    // The first acoustic shell is nearly transparent and outruns the light.
    if(t<1.15){
      const r=max(1,t*extent*1.12);
      const ring=c.createRadialGradient(0,0,.63*r,0,0,r);
      ring.addColorStop(0,'#aacaff00');ring.addColorStop(.78,'#9598cc18');
      ring.addColorStop(.95,'#adc4f332');ring.addColorStop(1,'#a3cfff00');
      c.globalAlpha=1-smooth(.32,1.15,t);
      circle(c,0,0,r,ring);
    }
    if(t<13){
      c.globalAlpha=1;
      halo(c,0,0,max(d*1.96,base*.56),'#408cff',.88*(1-smooth(6,13,t)));
      for(let pulse=0;pulse<2;pulse++){
        const s=t-pulse*1.14;
        const fade=smooth(0,.45,s)*(1-smooth(pulse?4:.7,pulse?11:3.3,s));
        if(!fade)continue;
        const reach=base*(.055+s*(pulse ? .133 : .458));
        for(let j=pulse?0:1;j<dust.length;j+=pulse?1:3){
          const [x,y,z,size,seed]=dust[j],dist=reach*(1+.018*sin(s+seed));
          const px=x*dist,py=y*dist;
          if(px*px+py*py<d*d*.87)continue;
          const half=min(20,max(1.65,base*.017)*size*(1+.26*z));
          c.globalAlpha=fade*(.6+.34*sin(seed+s*5.3))*clamp(reach/44,.35,1);
          c.drawImage(spark.canvas,px-half,py-half,2*half,2*half);
        }
      }
    }
    c.restore();
  }
  return {createPlasma,plasma,burst,corona};
})();
