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
      uniform float age;
      in vec2 p;
      out vec4 color;
      ${noise}
      void main(){
        float r=length(p);
        if(r>1.7)discard;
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
    const uniforms=['screen','disc','age'].map(name=>gl.getUniformLocation(program,name));
    return (x,y,r,age,w,h)=>{
      gl.useProgram(program);
      gl.uniform2f(uniforms[0],w,h);
      gl.uniform3f(uniforms[1],x,y,r);
      gl.uniform1f(uniforms[2],age);
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    };
  }

  const spectrum=[[-1,[250,18,4]],[2,[255,64,13]],[6,[255,137,35]],[8.7,[255,225,180]],[10,[138,193,255]]];
  function corona(c,r){
    const age=smooth(750,1260,sim.t),s=sim.t-schedule.collapse;
    if(s<0){
      halo(c,0,0,r*2.9,'#d94a05',.29*(1-age));
      halo(c,0,0,r*1.69,'#ff7a02',.64*(1-age));
    }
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
    // Thin magnetic loops behind the limb of the red giant.
    c.globalAlpha*=1-smooth(1,5,s);
    c.scale(r,r);c.lineCap='round';
    for(let j=0;j<15;j++){
      c.rotate(2.4);
      const u=(s*.098+j*.647)%1+1,life=u%1;
      const h=sin(life*Math.PI)*(.09+.15*sin(j*52)**2);
      for(let k=0;k<6;k++){
        c.beginPath();c.moveTo(.94,-.06);
        c.bezierCurveTo(1.02+h*.62,-.14+k*.006,1.+h+.06*sin(j+k*.23),.048-h*.2,.94,.06);
        c.lineWidth=k===0?.035:.004;
        c.strokeStyle=k===0?'#ff500f23':'#ff881f77';c.stroke();
      }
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
  function plasma(){
    const b=byId.sun;
    if(sim.t>=schedule.nova&&b.visible)scene3D.wave(b.sx,b.sy,radius(),sim.t-schedule.nova);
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
    c.save();c.translate(b.sx,b.sy);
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
