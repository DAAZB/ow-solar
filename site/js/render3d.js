'use strict';
const scene3D=(()=>{
  const vertex=`#version 300 es
  layout(location=0) in vec3 position;
  layout(location=1) in vec3 albedo;
  layout(location=2) in vec2 flags;
  uniform mat3 basis;
  uniform vec4 center;
  uniform vec2 screen;
  uniform float time,melt;
  uniform vec4 optics;
  uniform int portal,readout,lensPass;
  layout(std140) uniform Movements { mat4 poses[256]; };
  out vec3 local,world,color;
  flat out int kind;
  void main(){
    vec3 p=position;
    float m=flags.y;
    float sand=clamp((time-120.)/1100.,0.,1.);
    if(m<=-32.){
      if((readout & (1 << int(-32.-m)))==0){ gl_Position=vec4(2.,2.,2.,1.);return; }
    }else if(m>0.){
      mat4 transform=poses[int(m)+portal];
      if(transform[3].w==0.){ gl_Position=vec4(2.,2.,2.,1.);return; }
      p=(transform*vec4(p,1.)).xyz;
    }else if(m==-19.){
      p*=1.-melt*.48;
    }else if(m==-1.)p.xy*=mix(.69,1.,smoothstep(408.,420.,time));
    else if(m==-2.||m==-9.)p=normalize(p)*(mix(165.,38.,sand)/159.);
    else if(m==-3.||m==-10.)p=normalize(p)*(mix(15.,155.,sand)/173.);
    else if(m==-4.)p.xy*=1.+smoothstep(780.,782.,time)*.26;
    else if(m==-5.)p=normalize(p)*mix(100.62,85.31,clamp(time/1320.,0.,1.))/107.;
    else if(m==-6.)p.xy*=1.-smoothstep(408.,420.,time);
    else if(m==-7.)p.xy*=smoothstep(408.,420.,time);
    else if(m==-8.){
      float a=time*-.05;
      p.xy=mat2(cos(a),sin(a),-sin(a),cos(a))*p.xy;
    }
    if(flags.x==10. && time>780. && time<842.){
      float theta=.53+(time-780.)*.10134;
      float d=distance(normalize(p.xy),vec2(cos(theta),sin(theta)));
      p.xy*=1.-.125*exp(-d*d*36.);
    }
    // Even the quiet Sun keeps breathing: broad convection cells swell and
    // relax across the photosphere throughout the long part of the loop.
    if(flags.x==2. && time<=1240.){
      vec3 n=normalize(p);
      float swell=sin(dot(n,vec3(3.7,4.2,-5.1))+time*.62);
      float counter=sin(dot(n,vec3(-6.1,5.4,2.8))-time*.47);
      float rise=sin(dot(n,vec3(10.5,-7.2,8.3))+time*.83);
      p*=1.+(.0065*swell+.0032*counter*swell+.0018*rise)*
        (1.-smoothstep(1120.,1240.,time));
    }
    if(flags.x==2. && time>1240.){
      float s=time-1320.;
      float instability=.009*smoothstep(-80.,0.,s)+.105*smoothstep(0.,6.,s);
      instability*=1.-smoothstep(8.7,10.,s);
      vec3 n=normalize(p);
      float bulge=sin(dot(n,vec3(5.,4.,-7.))+s*1.18)*sin(dot(n,vec3(4.,-5.,3.))-s*.72);
      float crest=sin(n.x*17.+sin(n.z*12.)+s*1.74)*cos(n.y*13.-s*2.2);
      p*=1.+instability*(bulge+.35*crest+.11*sin(dot(n,vec3(43.,-33.,28.))+s*3.));
    }
    local=position;
    color=albedo;
    kind=int(flags.x);
    world=basis*p;
    if(lensPass==2&&kind==5){
      world.xy*=3.8;
      world.z=.12*(1.-smoothstep(.07,.19,length(world.xy)));
    }
    vec2 xy=center.xy+vec2(world.x,-world.y)*center.z;
    float d=center.w+world.z*center.z;
    float w=1.-optics.z*d;
    vec2 projected=xy-optics.xy+w*optics.xy;
    gl_Position=vec4((2.*projected/screen-w)*vec2(1.,-1.),.8*w-optics.w*d,w);
  }`;
  const turbulence=`
  float hash(vec3 v){
    vec3 p=fract(v*.1031);
    p+=dot(p,p.yxz+33.33);
    return fract((p.x+p.y)*p.z);
  }
  float noise(vec3 v){
    vec3 a=floor(v),f=fract(v);
    f=f*f*(3.-2.*f);
    vec2 h=mix(vec2(hash(a),hash(a+vec3(0,0,1))),vec2(hash(a+vec3(1,0,0)),hash(a+vec3(1,0,1))),f.x);
    vec2 j=mix(vec2(hash(a+vec3(0,1,0)),hash(a+vec3(0,1,1))),vec2(hash(a+vec3(1,1,0)),hash(a+vec3(1,1,1))),f.x);
    vec2 k=mix(h,j,f.y);
    return mix(k.x,k.y,f.z);
  }
  float clouds(vec3 p){
    return .56*noise(p)+.27*noise(p*2.07+42.)+.12*noise(p*4.13)+.05*noise(p*8.11);
  }
  `;
  const fragment=`#version 300 es
  precision highp float;
  precision highp int;
  layout(std140) uniform Movements { mat4 poses[256]; };
  in vec3 local,world,color;
  flat in int kind;
  uniform vec3 light;
  uniform float time,brightness,melt,cloudOpacity;
  uniform int portal,pick,lensPass;
  uniform sampler2D behind;
  uniform bool lampsOnly;
  out vec4 result;
  ${turbulence}
  vec3 spin(vec3 p,vec3 center,float width,float speed){
    float d=distance(p,center),a=exp(-d*d/width)*speed;
    return p*cos(a)+cross(center,p)*sin(a)+center*dot(center,p)*(1.-cos(a));
  }
  void main(){
    if(pick>0){result=vec4(float(pick)/255.,0.,0.,1.);return;}
    if(lensPass==1&&(kind==5||world.z>0.))discard;
    if(lensPass==2){
      if(kind==5){
        // Inverse radial lens map in units of the 40 m shadow radius.
        // Rays inside the Einstein ring sample the opposite side of the sky.
        vec2 q=world.xy*vec2(8.,-8.);
        float d=length(q),r=max(1.,d);
        float bend=(2.5+.18/(r-.96))*(1.-smoothstep(2.,3.75,r))/(r*r);
        vec2 uv=.5+q*(1.-bend)/12.;
        vec3 warped=texture(behind,uv).rgb;
        vec3 rim=mix(vec3(.45,.59,1.),vec3(1.,.72,.36),.5+.5*sin(2.*atan(q.y,q.x)+.4));
        float edge=abs(d-1.);
        float aa=max(.012,fwidth(d));
        vec3 shadow=mix(vec3(.003,.003,.009),warped,smoothstep(1.-aa,1.+aa,d));
        result=vec4(shadow+brightness*rim*(.88*exp(-edge*25.)+.19*exp(-edge*4.)),1.);
        return;
      }
      if(world.z<=0.)discard;
    }
    if(lampsOnly){
      result=kind==1?vec4(1.):vec4(0.);
      return;
    }
    vec3 normal=normalize(cross(dFdx(world),dFdy(world)));
    if(normal.z<0.)normal=-normal;
    vec3 dir=normalize(world);
    vec3 p=normalize(local);
    vec3 base=color;
    float limb=1.-clamp(dir.z,0.,1.);
    float emission=0.;
    if(kind==1)emission=1.;
    if(kind==2){
      // Three depths of rolling convection. The slower warp bends whole
      // cells into currents; faster billows climb through them and curl over
      // into bright ridges, so motion reads as volume rather than a sliding
      // texture even in a close-up.
      float drift=time*.078;
      vec3 q=p*5.2;
      float warpA=clouds(q*.70+vec3(drift*.42,drift*.17,-drift*.31));
      float warpB=clouds(q*.88+vec3(-drift*.36,drift*.24,drift*.29)+warpA*1.35);
      float cells=clouds(q*1.52+vec3(warpA-.5,warpB-.5,0.)*2.65+
        vec3(-drift*.44,drift*.24,drift*.16));
      float billows=clouds(q*3.15-vec3(warpB-.5)*2.1+cells*1.6+
        vec3(drift*.31,-drift*.21,-drift*.28));
      float crests=clouds(q*6.4+billows*2.5+vec3(drift*.57,-drift*.37,drift*.19));
      float field=.55*cells+.33*billows+.12*crests;
      float veins=pow(clamp(1.-abs(2.*cells-1.),0.,1.),3.)*(.45+.55*billows);
      float rolls=smoothstep(.25,.46,field);
      float glow=smoothstep(.43,.66,field+.085*veins+.035*(crests-.5));
      vec3 fire=mix(vec3(.64,.075,.006),vec3(.96,.22,.014),rolls);
      fire=mix(fire,vec3(1.,.57,.042),glow);
      fire=mix(fire,vec3(1.,.88,.31),smoothstep(.59,.79,field+.11*veins));
      fire+=vec3(1.,.39,.028)*veins*(.10+.20*billows);
      fire*=.84+.28*billows+.08*crests;
      fire+=.105*pow(limb,3.);
      float age=smoothstep(600.,1260.,time);
      float patches=smoothstep(.31,.72,field);
      vec3 giant=mix(vec3(.49,.026,.041),vec3(1.,.145,.051),patches);
      giant+=vec3(.14,.036,.014)*noise(q*6.+time*.11);
      base=mix(fire,giant,age);
      float s=time-1320.;
      float heat=s+(field-.5)*2.3-limb*.49;
      base=mix(base,vec3(1.,.265,.115),smoothstep(0.,2.8,heat));
      base=mix(base,vec3(1.,.985,.31),smoothstep(2.2,6.9,heat));
      base=mix(base,vec3(1.),smoothstep(6.25,8.95,heat));
      emission=1.;
    }else if(kind==3){
      if(cloudOpacity<1.&&world.z<0.)discard;
      // Cylindrical wind shear and localized vortices advect the cloud layer.
      // The Y basis of each cyclone also marks its eye on the cloud deck.
      vec3 q=spin(p,poses[251][1].xyz,.127,4.7);
      q=spin(q,poses[252][1].xyz,.064,3.9+.38*sin(time*.16));
      q=spin(q,poses[253][1].xyz,.076,4.3+.42*sin(time*.23));
      q=spin(q,poses[254][1].xyz,.058,3.7);
      q=spin(q,poses[239][1].xyz,.051,3.85);
      q=spin(q,poses[255][1].xyz,.089,-4.1);
      vec3 wind=vec3(q.x*2.5,q.y*7.,q.z*2.5);
      float turbulence=clouds(q*3.2+time*.018);
      float v=clouds(wind+vec3(time*.026,1.32*turbulence,.2));
      float f=smoothstep(.25,.76,v*.67+turbulence*.33);
      base=mix(vec3(.038,.265,.226),vec3(.38,.633,.399),f)*(.76+.52*color.r);
      base+=vec3(.16,.2,.18)*smoothstep(.62,.79,v);
      base+=vec3(.065,.17,.137)*pow(limb,2.);
      normal=dir;
    }else if(kind==4){
      float f=clouds(p*4.+clouds(p*3.-time*.028)*2.);
      base=mix(vec3(.28,.30,.37),vec3(.74,.74,.76),f)*(.73+.41*color.r);
      normal=dir;
    }else if(kind==5){
      float edge=smoothstep(.44,.96,limb);
      vec3 rim=mix(vec3(.21,.22,.5),vec3(1.,.78,.38),.54+.43*sin(atan(dir.y,dir.x)*2.+.4));
      base=vec3(.006,.004,.01)+rim*(edge+.12*limb);
      emission=1.;
    }else if(kind==6){
      base=mix(vec3(.89,.94,.86),vec3(.42,.55,.59),limb+.23*clouds(p*4.));
      emission=.92;
    }else if(kind==7){
      float heat=clouds(p*3.+time*.032);
      base=mix(vec3(.37,.06,.03),vec3(1.,.37,.018),smoothstep(.31,.46,heat));
      base+=vec3(0.,.36,.085)*smoothstep(.49,.68,heat);
      emission=.95;
    }else if(kind==8||kind==11){
      float seam=clouds(p*9.);
      float flecks=noise(p*67.);
      float geode=kind==8?1.:1.-smoothstep(.78,.91,length(local));
      base+=geode*vec3(.56,.16,.05)*smoothstep(.41,.77,seam);
      base+=geode*vec3(.77,.53,.25)*smoothstep(.74,.94,flecks)*smoothstep(.31,.64,seam);
      emission=.82*geode;
      if(portal!=0){
        base=mix(color,vec3(.38,.42,.54),.24)+vec3(.09,.12,.16);
        emission=.11;
      }
    }else if(kind==12){
      base+=vec3(.64,.24,.05)*(1.-smoothstep(.83,1.,length(local)));
      emission=.32;
    }else if(kind==13){
      float distanceToMouth=length(world.xy);
      float fog=.27*exp(-distanceToMouth*6.)+.8*exp(-distanceToMouth*49.);
      base+=vec3(.96,.95,.89)*fog;
      emission=smoothstep(.005,.25,fog);
    }else if(kind==14){
      float moss=clouds(local*19.+clouds(local*7.)*2.);
      base*=.85+.26*moss+.11*(noise(local*105.)-.5);
      base+=vec3(.037,.045,.035)*pow(limb,2.);
    }else if(kind==15){
      float grain=noise(local*175.);
      float dunes=clouds(local*12.+clouds(local*4.));
      float band=sin(62.*dunes+local.y*45.);
      base*=.90+.16*dunes+.038*band+.08*(grain-.5);
      normal=dir;
    }else if(kind==16){
      // Glazed triangular panels on the deployed sails.
      vec2 v=vec2(atan(local.y,local.x)*13.,length(local.xy)*15.);
      vec3 lattice=vec3(v.x,v.y,v.x+v.y);
      vec3 edge=abs(fract(lattice)-.5)/max(fwidth(lattice),vec3(.001));
      float line=1.-smoothstep(.0,.8,min(min(edge.x,edge.y),edge.z));
      base=vec3(.08,.44,.27)*(.85+.15*noise(floor(lattice)))*(1.-.55*line);
      emission=.48;
    }else if(kind==17){
      // Crossed swells and wind-driven streaks on the ocean.
      float swell=clouds(p*6.5+vec3(time*.05,0.,0.));
      float waves=clouds(p*vec3(25.,65.,25.)+swell*4.-time*.23);
      float chop=noise(p*135.+waves*3.+time*.48);
      base=mix(vec3(.025,.19,.205),vec3(.09,.54,.51),.68*swell+.32*waves);
      base+=vec3(.36,.52,.43)*smoothstep(.64,.84,.72*waves+.28*chop);
      base+=vec3(.04,.16,.11)*pow(limb,1.65);
      normal=normalize(dir+.08*vec3(waves-.5,chop-.5,0.));
      emission=.33;
    }else if(kind==18){
      float wisps=noise(local*103.+time*.38);
      base*=.86+.27*wisps;
      emission=.48;
    }else if(kind==19){
      float r=length(local.xz),a=atan(local.z,local.x)+r*26.;
      float gusts=clouds(vec3(cos(a),sin(a),r*15.)*2.3+time*.08);
      base*=.67+.66*gusts+.1*sin(a*3.+r*65.);
      emission=.6;
    }else if(kind==20){
      vec3 stream=local-vec3(0.,0.,time*.69);
      float grain=noise(stream*142.);
      float streaks=clouds(stream*vec3(41.,41.,7.));
      base*=.69+.49*streaks+.17*grain;
      base+=vec3(.35,.27,.14)*smoothstep(.73,.92,grain);
      emission=.36;
    }else if(kind==9){
      emission=.16;
    }else if(kind==10){
      float theta=.53+(time-780.)*.10134;
      float d=distance(normalize(local.xy),vec2(cos(theta),sin(theta)));
      if(time>780. && time<842.)base+=vec3(.51,.41,.42)*exp(-d*d*84.);
      emission=.4;
    }
    if(melt>0.&&p.x<-.48){
      // The proxy's removable ice cap covers a thin, uneven sunward fissure.
      float z=p.z+.08;
      float seam=p.y-.12-.18*z-.045*sin(21.*z)-.026*sin(37.*z);
      float width=(.032+.145*noise(p*13.))*melt*(1.-smoothstep(.21,.68,abs(z)));
      float gap=abs(seam)-width;
      float visible=smoothstep(.48,.67,-p.x)*smoothstep(0.,.018,width);
      base=mix(base,vec3(.3,.62,.78),visible*.51*(1.-smoothstep(0.,.039,gap)));
      base=mix(base,vec3(.013,.042,.065),visible*(1.-smoothstep(-.022,.002,gap)));
    }
    float sun=max(0.,dot(normal,light));
    vec3 ambient=vec3(.35,.385,.475)+.082*normal.y;
    vec3 shade=base*(ambient+vec3(.845,.759,.639)*sun);
    shade+=vec3(.09,.134,.192)*pow(1.-abs(normal.z),3.)*(.28+.72*sun);
    result=vec4(mix(shade,base,emission)*brightness,kind==3?cloudOpacity:1.);
  }`;
  const canvas=document.createElement('canvas');
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,depth:true,powerPreference:'low-power'});
  let active=false,program,uniform,offsets,posesDirty,trackProgram,trackVAO,trackBuffer,lensTexture,plasma;
  function init(){
    function compile(kind,code){
      const shader=gl.createShader(kind);
      gl.shaderSource(shader,code);gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
      return shader;
    }
    program=gl.createProgram();
    gl.attachShader(program,compile(gl.VERTEX_SHADER,vertex));
    gl.attachShader(program,compile(gl.FRAGMENT_SHADER,fragment));
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    uniform={};offsets={};
    for(const name of ['screen','basis','center','light','time','brightness','portal','readout','melt','cloudOpacity','lampsOnly','optics','pick','lensPass'])
      uniform[name]=gl.getUniformLocation(program,name);
    gl.uniform1f(uniform.cloudOpacity,1);
    lensTexture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,lensTexture);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,256,256,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    gl.uniformBlockBinding(program,gl.getUniformBlockIndex(program,'Movements'),0);
    const poses=gl.createBuffer();
    gl.bindBufferBase(gl.UNIFORM_BUFFER,0,poses);
    gl.bufferData(gl.UNIFORM_BUFFER,cycle.poses.byteLength,gl.DYNAMIC_DRAW);
    posesDirty=true;
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER,Object.values(meshLibrary).reduce((n,a)=>n+a.vertices.byteLength,0),gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,Object.values(meshLibrary).reduce((n,a)=>n+a.indices.byteLength,0),gl.STATIC_DRAW);
    let offset=0,indexOffset=0;
    for(const [id,{vertices,indices}] of Object.entries(meshLibrary)){
      gl.bufferSubData(gl.ARRAY_BUFFER,offset,vertices);
      gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER,indexOffset,indices.map(i=>i+offset/32));
      offsets[id]=[indices.length,indexOffset];
      offset+=vertices.byteLength;indexOffset+=indices.byteLength;
    }
    for(let i=0;i<3;i++){
      gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,i===2?2:3,gl.FLOAT,false,32,i*12);
    }
    trackProgram=gl.createProgram();
    gl.attachShader(trackProgram,compile(gl.VERTEX_SHADER,`#version 300 es
      layout(location=0) in vec3 point;
      layout(location=1) in vec4 tint;
      layout(location=2) in float dash;
      out vec4 color;
      out float phase;
      void main(){ gl_Position=vec4(point,1.);color=tint;phase=dash; }`));
    gl.attachShader(trackProgram,compile(gl.FRAGMENT_SHADER,`#version 300 es
      precision highp float;
      in vec4 color;
      in float phase;
      out vec4 result;
      void main(){ if(fract(phase)>.4)discard;result=color; }`));
    gl.linkProgram(trackProgram);
    if(!gl.getProgramParameter(trackProgram,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(trackProgram));
    trackVAO=gl.createVertexArray();gl.bindVertexArray(trackVAO);
    trackBuffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,trackBuffer);
    for(const [index,count,offset] of [[0,3,0],[1,4,12],[2,1,28]]){
      gl.enableVertexAttribArray(index);gl.vertexAttribPointer(index,count,gl.FLOAT,false,32,offset);
    }
    gl.bindVertexArray(null);
    plasma=supernova.createPlasma(gl,compile,turbulence);
    gl.enable(gl.DEPTH_TEST);
    active=true;
  }
  function setup(){
    if(gl)try{init()}catch(err){console.warn('采用软件渲染',err)}
    useRig(active);
  }
  setup();
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();active=false;useRig(false);frozenKey=''});
  canvas.addEventListener('webglcontextrestored',()=>{setup();frozenKey=''});
  function basis(y,x,z,spin){
    const a=cos(y),b=sin(y),c=cos(x),d=sin(x),e=cos(z),f=sin(z);
    const m=[a*e-b*d*f,a*f+b*d*e,-b*c, -c*f,c*e,d, b*e+a*d*f,b*f-a*d*e,a*c];
    if(spin)for(let i=0;i<3;i++){
      const u=m[i],v=m[i+3];
      m[i]=u*cos(spin)+v*sin(spin);m[i+3]=v*cos(spin)-u*sin(spin);
    }
    return m;
  }
  // Column-major product, for both a vector and the three axes of a model.
  function rotate(m,v){
    if(!m)return v;
    const out=[];
    for(let i=0;i<v.length;i+=3)for(let j=0;j<3;j++)
      out.push(m[j]*v[i]+m[3+j]*v[i+1]+m[6+j]*v[i+2]);
    return out;
  }
  const segments=[0x3f,0x06,0x5b,0x4f,0x66,0x6d,0x7d,0x07,0x7f,0x6f];
  let target,ratio,width,height,t,camera,readout,scout,projection;
  const parallel={cx:0,cy:0,invF:0,depthRate:.00002};
  const ids=['','sun','sunstation','ash','ember','timber','rock','brittle','lantern','giant','probe',
    'dark','comet','quantum','white','deep','stranger','twins'];
  let picking=false;
  const cameraBasis=(...angles)=>rotate(camera,basis(...angles));
  const tiles=[];
  function begin(c,w,h,pixelRatio,time,rotation=null,view=parallel){
    camera=rotation;projection=view;
    target=c;width=w;height=h;ratio=pixelRatio;t=time;scout=null;
    if(cycle.update(t))posesDirty=true;
    if(!active){tiles.length=0;return}
    if(posesDirty){
      gl.bufferSubData(gl.UNIFORM_BUFFER,0,cycle.poses);posesDirty=false;
    }
    if(canvas.width!==c.canvas.width||canvas.height!==c.canvas.height){
      canvas.width=c.canvas.width;canvas.height=c.canvas.height;
    }
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.depthRange(.1,1);
    gl.uniform4f(uniform.optics,view.cx,view.cy,view.invF,view.depthRate);
    gl.uniform2f(uniform.screen,w,h);gl.uniform1f(uniform.time,t);
  }
  function pin(){
    if(active)gl.depthRange(0,.1);
  }
  // Thin ribbons keep their width and dash spacing in screen pixels.
  // Their projected depth interpolates linearly, exactly as on the meshes.
  let lines=new Float32Array(65536),used=0;
  function track(a,b,color,size,alpha,period,start,length){
    if(!active){
      const c=target,n=Math.ceil(length);
      c.beginPath();
      let visible=false;
      for(let i=0;i<=n;i++){
        const t=i/n,x=mix(a.x,b.x,t),y=mix(a.y,b.y,t),z=mix(a.z,b.z,t);
        let blocked=false;
        for(const tile of tiles){
          const u=Math.floor((x-tile.x)*tile.k+tile.size/2),v=Math.floor((y-tile.y)*tile.k+tile.size/2);
          if(u>=0&&v>=0&&u<tile.size&&v<tile.size&&tile.depth[v*tile.stride+u]>z){blocked=true;break}
        }
        if(blocked){visible=false;continue}
        if(visible)c.lineTo(x,y);else c.moveTo(x,y);
        visible=true;
      }
      c.strokeStyle=color;c.globalAlpha=alpha;c.lineWidth=size;
      if(period){c.setLineDash([.4*period,.6*period]);c.lineDashOffset=-start}
      c.stroke();c.globalAlpha=1;
      if(period){c.setLineDash([]);c.lineDashOffset=0}
      return;
    }
    if(used+48>lines.length){
      const old=lines;lines=new Float32Array(old.length*2);lines.set(old);
    }
    const dx=(a.y-b.y)*size/(2*length),dy=(b.x-a.x)*size/(2*length);
    const rgb=parseInt(color.slice(1),16);
    function vertex(p,side){
      lines[used++]=2*(p.x+side*dx)/width-1;
      lines[used++]=1-2*(p.y+side*dy)/height;
      lines[used++]=.8-projection.depthRate*p.z;
      lines[used++]=(rgb>>16)/255;lines[used++]=(rgb>>8&255)/255;lines[used++]=(rgb&255)/255;
      lines[used++]=alpha;
      lines[used++]=period?(start+(p===a?0:length))/period:0;
    }
    vertex(a,-1);vertex(a,1);vertex(b,-1);
    vertex(b,-1);vertex(a,1);vertex(b,1);
  }
  // The beacon shares the orbit ribbons' vertex format and depth test.
  // Keep the glow translucent so even a partial occultation clips it.
  function beacon(x,y,z,r,pulse,alpha){
    const depth=.8-projection.depthRate*z;
    function vertex(angle,radius,red,green,blue,a){
      lines[used++]=2*(x+cos(angle)*radius)/width-1;
      lines[used++]=1-2*(y+sin(angle)*radius)/height;
      lines[used++]=depth;
      lines[used++]=red;lines[used++]=green;lines[used++]=blue;
      lines[used++]=a*alpha;lines[used++]=0;
    }
    function disc(radius,green,blue,power,edge){
      for(let j=0;j<32;j++){
        vertex(0,0,1,green,blue,power);
        vertex(j*TAU/32,radius,1,green,blue,edge);
        vertex((j+1)*TAU/32,radius,1,green,blue,edge);
      }
    }
    disc(max(10,.78*r),.14,.21,.12+.55*pulse,0);
    disc(max(4,.24*r),.22,.18,.42+.55*pulse,0);
    disc(max(1.6,.055*r),.22+.44*pulse,.19+.18*pulse,.94,.94);
    flushTracks(true);
  }
  function flushTracks(additive=false){
    if(!active||!used)return;
    gl.useProgram(trackProgram);gl.bindVertexArray(trackVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER,trackBuffer);
    gl.bufferData(gl.ARRAY_BUFFER,lines.subarray(0,used),gl.STREAM_DRAW);
    gl.depthRange(.1,1);gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA,additive?gl.ONE:gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLES,0,used/8);used=0;
    gl.disable(gl.BLEND);gl.depthMask(true);
    gl.bindVertexArray(null);gl.useProgram(program);
  }
  // Reuse the actual meshes and depth test for a single clicked pixel.
  // The color buffer is transient, so a paused page can also be picked.
  function pickAt(x,y,redraw){
    if(!active)return null;
    const px=Math.floor(x*ratio),py=canvas.height-1-Math.floor(y*ratio);
    const pixel=new Uint8Array(4);
    gl.enable(gl.SCISSOR_TEST);gl.scissor(px,py,1,1);
    picking=true;
    try{
      redraw();
      gl.readPixels(px,py,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
      return pixel[3]?ids[Math.round(pixel[0]*255/pixel[3])]:null;
    }finally{
      gl.disable(gl.SCISSOR_TEST);gl.uniform1i(uniform.pick,0);picking=false;
    }
  }
  function drawMesh(id){
    const [count,offset]=offsets[id];
    gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_INT,offset);
  }
  const behind=surface(256);
  function captureLens(x,y,r){
    const side=1.5*r*ratio,left=x*ratio-side/2,top=y*ratio-side/2;
    behind.fillStyle='#02050a';behind.fillRect(0,0,256,256);
    behind.globalAlpha=clamp(options.light/85);
    behind.drawImage($('stars'),left,top,side,side,0,0,256,256);
    behind.globalAlpha=1;
    behind.drawImage(target.canvas,left,top,side,side,0,0,256,256);
    if(active)behind.drawImage(canvas,left,top,side,side,0,0,256,256);
  }
  // The software path rasterizes both twins and the stream into one tile.
  let twins;
  function beginTwins(x,y,half){
    twins={x,y,half};
    if(!active)twins.tile=beginTile(x,y,4*half);
  }
  function endTwins(){
    if(!active)paintTile(twins.tile);
    twins=null;
  }
  function draw(id,x,y,r,yaw=0,pitch=0,roll=0,light=[.48,.55,.68],dim=1,melt=0,transparency=0,radialScale=1,depth=0){
    const {cx,cy,invF}=projection,w=1-invF*depth;
    const sx=cx+(x-cx)/w,sy=cy+(y-cy)/w,sr=r/w;
    // Clip the bounding sphere, not just its centre. A large nearby body
    // can fill an edge of the frame while its centre is behind the eye.
    const bound=(id==='hole'?3.05:id==='comet'?2.6:id==='sun'?1:2)*r;
    const limit=bound*hypot(1,invF*max(width,height));
    if(w+bound*invF<=.08||x-cx < -cx*w-limit||x-cx>(width-cx)*w+limit||
      y-cy < -cy*w-limit||y-cy>(height-cy)*w+limit||(!active&&w<=.08))return;
    const rotation=cameraBasis(yaw,pitch,roll,(id==='interior'||id==='stranger'&&(!active||typeof proxyData==='undefined'))?-t*.05:0);
    if(radialScale!==1)for(let j=0;j<6;j++)rotation[j]*=radialScale;
    light=rotate(camera,light);
    if(id==='scout'&&w>.08&&sr>=9)scout={x:sx,y:sy,r:sr,rotation,dim,center:[x,y,r,depth]};
    if(id==='deep'){
      const deg=Math.round(deepDegrees(t))%360;
      readout=segments[Math.floor(deg/100)]|(segments[Math.floor(deg/10)%10]<<7)|(segments[deg%10]<<14);
      if(active)gl.uniform1i(uniform.readout,readout);
    }
    if(!active)return raster(id==='interior'?'stranger':id,sx,sy,sr,rotation,light,dim,melt,transparency,depth,w);
    gl.uniformMatrix3fv(uniform.basis,false,rotation);
    gl.uniform4f(uniform.center,x,y,r,depth);
    if(picking){
      const key=({hole:'white',stream:'twins',interior:'stranger',scout:'probe',tracker:'probe'})[id]||id;
      gl.uniform1i(uniform.pick,ids.indexOf(key));
    }
    gl.uniform3fv(uniform.light,light);
    gl.uniform1f(uniform.brightness,dim);
    gl.uniform1f(uniform.melt,melt);
    if(id==='giant'){
      if(transparency>0)drawMesh('sea');
      drawMesh('islands');
      if(transparency===1)return;
      if(transparency>0){
        // Draw the near half of the shell once, after all opaque surfaces.
        // Keep premultiplied canvas alpha at the rim and skip airborne islands.
        // Split the optical depth between the lower and upper cloud decks.
        // Both together transmit the exact fraction selected by the slider.
        gl.uniform1f(uniform.cloudOpacity,1-sqrt(transparency));
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        gl.uniform4f(uniform.center,x,y,r*GD.cloudBase/GD.cloudTop,depth);
        drawMesh(id);
        gl.uniform4f(uniform.center,x,y,r,depth);
        drawMesh(id);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
        gl.uniform1f(uniform.cloudOpacity,1);
        return;
      }
    }
    if(id==='brittle'&&!picking&&projection!==parallel&&w>.08&&sr>=32){
      // Only the rear hemisphere and background are refracted. Draw the
      // near crust last so the hole is visible through actual openings.
      gl.uniform1i(uniform.lensPass,1);drawMesh(id);
      captureLens(sx,sy,sr);
      gl.bindTexture(gl.TEXTURE_2D,lensTexture);
      gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,gl.RGBA,gl.UNSIGNED_BYTE,behind.canvas);
      gl.uniform1i(uniform.lensPass,2);drawMesh(id);
      gl.uniform1i(uniform.lensPass,0);
      return;
    }
    drawMesh(id);
    if(id==='hole'&&t>cycle.events[0].arrival){
      gl.uniform1i(uniform.portal,120);
      gl.drawElements(gl.TRIANGLES,meshLibrary.brittle.falling,gl.UNSIGNED_INT,offsets.brittle[1]);
      gl.uniform1i(uniform.portal,0);
    }
  }
  // Bloom is local to the probe. Work on a small, fixed-size crop instead
  // of blurring the scene, the stars or bright parts of the hull.
  const mask=surface(256),spread=surface(256);
  function scoutGlow(){
    const {x,y,r,rotation,center,dim}=scout;
    const side=3.2*r,left=x-side/2,top=y-side/2;
    if(active){
      // Reuse the scene depth so a lamp behind a strut stays hidden.
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.depthFunc(gl.EQUAL);
      gl.uniform1i(uniform.lampsOnly,1);
      gl.uniformMatrix3fv(uniform.basis,false,rotation);
      gl.uniform4fv(uniform.center,center);
      drawMesh('scout');
      gl.uniform1i(uniform.lampsOnly,0);
      gl.depthFunc(gl.LESS);
      mask.clearRect(0,0,256,256);
      mask.drawImage(canvas,left*ratio,top*ratio,side*ratio,side*ratio,0,0,256,256);
    }
    mask.globalCompositeOperation='source-in';
    mask.fillStyle='#5020ff';mask.fillRect(0,0,256,256);
    mask.globalCompositeOperation='source-over';
    spread.clearRect(0,0,256,256);
    spread.globalCompositeOperation='lighter';
    for(const sigma of [2.4,6,11,17]){
      spread.filter='blur('+sigma+'px)';
      spread.drawImage(mask.canvas,0,0);
      if(sigma>5)spread.drawImage(mask.canvas,0,0);
    }
    target.save();
    target.globalAlpha=dim;target.globalCompositeOperation='lighter';
    target.drawImage(spread.canvas,left,top,side,side);
    target.restore();
  }
  function end(){
    if(active)target.drawImage(canvas,0,0,width,height);
    if(scout)scoutGlow();
  }
  function wave(x,y,r,age,sunD){
    if(!active)return;
    gl.enable(gl.DEPTH_TEST);gl.depthMask(false);gl.depthFunc(gl.LEQUAL);
    gl.depthRange(.1,1);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    plasma(x,y,r,age,width,height,projection,sunD);
    gl.disable(gl.BLEND);gl.depthMask(true);gl.depthFunc(gl.LESS);gl.useProgram(program);
  }

  // Depth-buffered software renderer used when WebGL is unavailable.
  const cpu=surface(1);
  let pixels,zbuf,lampPixels;
  function beginTile(x,y,side){
    const size=clamp(Math.ceil(side*ratio),12,768);
    if(cpu.canvas.width<size){
      cpu.canvas.width=cpu.canvas.height=size;
      pixels=cpu.createImageData(size,size);zbuf=new Float32Array(size*size);
    }
    pixels.data.fill(0);zbuf.fill(-Infinity);
    return {x,y,side,size};
  }
  function paintTile({x,y,side,size}){
    if(projection!==parallel)tiles.push({x,y,k:size/side,size,stride:cpu.canvas.width,depth:zbuf.slice(0,size*cpu.canvas.width)});
    cpu.putImageData(pixels,0,0,0,0,size+1,size+1);
    target.drawImage(cpu.canvas,0,0,size,size,x-side/2,y-side/2,side,side);
  }
  // Software fallback for the same radial map. Snapshot only the rear
  // pixels in the small source square, leaving all closer fragments intact.
  function refractTile(x,y,r,size,u,plane,dim){
    captureLens(x,y,r);
    const stride=cpu.canvas.width,half=size/2,radius=u/8;
    const side=Math.ceil(radius*12),start=Math.floor(half-side/2);
    const rear=cpu.createImageData(side,side);
    for(let j=0;j<side;j++)for(let i=0;i<side;i++){
      const index=(start+j)*stride+start+i;
      if(zbuf[index]<=plane&&pixels.data[index*4+3]){
        const dest=(j*side+i)*4;
        for(let k=0;k<4;k++)rear.data[dest+k]=pixels.data[index*4+k];
      }
    }
    cpu.putImageData(rear,0,0);
    behind.drawImage(cpu.canvas,0,0,side,side,0,0,256,256);
    const source=behind.getImageData(0,0,256,256).data;
    for(let j=start;j<start+side;j++)for(let i=start;i<start+side;i++){
      const index=j*stride+i,dx=(i-half)/radius,dy=(j-half)/radius,d=hypot(dx,dy);
      if(zbuf[index]>plane||d>=3.75)continue;
      const a=max(1,d),bend=(2.5+.18/(a-.96))*(1-smooth(2,3.75,a))/(a*a);
      const k=(1-bend)*256/12,src=4*(Math.floor(128+k*dx)+256*Math.floor(128+k*dy));
      const rim=dim*Math.exp(-abs(d-1)*min(15,radius));
      for(let n=0;n<3;n++)pixels.data[index*4+n]=(d<1?2:source[src+n])+rim*(n===1?150:210);
      pixels.data[index*4+3]=255;
      zbuf[index]=plane+max(0,1-d)*r/8;
    }
  }
  function raster(id,x,y,r,m,light,dim,melt,transparency,depth,w){
    const collapse=t-schedule.collapse;
    const distortion=id==='sun'?.11*smooth(0,6,collapse)*(1-smooth(8.7,10,collapse)):0;
    const span=id==='hole'?6.2:id==='comet'?4.2:3.8;
    const tile=twins?.tile||beginTile(x,y,r*span);
    const {size,side}=tile,kPixel=size/side;
    const cx=size/2+(x-tile.x)*kPixel,cy=size/2+(y-tile.y)*kPixel;
    const ox=(x-projection.cx)*kPixel,oy=(y-projection.cy)*kPixel;
    const lamps=id==='scout'&&scout;
    if(lamps){
      if(lampPixels?.width!==cpu.canvas.width)lampPixels=cpu.createImageData(cpu.canvas.width,cpu.canvas.height);
      lampPixels.data.fill(0);
    }
    const stride=cpu.canvas.width,u=r*kPixel;
    const lensing=id==='brittle'&&projection!==parallel&&r>=32;
    const vx=[],vy=[],vz=[];
    const layers=id==='giant'?[transparency>0&&models.sea,models.islands,transparency<1&&models.giant].filter(Boolean):
      id==='hole'?[models.hole,models.brittle]:[models[id]];
    for(const mesh of layers)for(let i=0;i<mesh.length;i+=24){
      if(lensing&&mesh[i+6]===5)continue;
      const motion=mesh[i+7],sand=clamp((t-120)/1100);
      if(motion<=-32&&!(readout&(1<<(-32-motion))))continue;
      const portal=id==='hole'&&mesh===models.brittle;
      if(portal&&motion<=0)continue;
      const a0=(motion+(portal?120:0))*16,poses=cycle.poses;
      const k=motion>0?poses[a0+15]:motion===-19?1-melt*.48:1;
      if(!k||motion===-1&&t<408||motion===-4&&t>780)continue;
      for(let j=0;j<3;j++){
        const n=i+8*j;
        let a=mesh[n]*k,b=mesh[n+1]*k,c=mesh[n+2]*k;
        if(distortion){
          const bump=sin(5*a+4*b-7*c+collapse*1.18)*sin(4*a-5*b+3*c-collapse*.72);
          const factor=1+distortion*(bump+.32*sin(a*17+t*1.74)*cos(b*13-t*2.2));
          a*=factor;b*=factor;c*=factor;
        }
        if(motion===-2||motion===-3||motion===-5){
          const r=motion===-2?mix(165,38,sand)/159:motion===-3?mix(15,155,sand)/173:mix(100.62,85.31,clamp(t/1320))/107;
          const factor=r/hypot(a,b,c);a*=factor;b*=factor;c*=factor;
        }
        if(motion>0){
          const coord=i=>a*poses[i]+b*poses[i+4]+c*poses[i+8]+poses[i+12];
          [a,b,c]=[coord(a0),coord(a0+1),coord(a0+2)];
        }
        const z=r*(a*m[2]+b*m[5]+c*m[8]),inv=1/max(.08,1-z*projection.invF);
        vx[j]=cx+ox*(inv-1)+u*(a*m[0]+b*m[3]+c*m[6])*inv;
        vy[j]=cy+oy*(inv-1)-u*(a*m[1]+b*m[4]+c*m[7])*inv;
        vz[j]=(depth/w+z)*inv;
      }
      const a=vx[1]-vx[0],b=vy[1]-vy[0],c=vz[1]-vz[0];
      const d=vx[2]-vx[0],e=vy[2]-vy[0],f=vz[2]-vz[0];
      const det=a*e-d*b;
      if(abs(det)<.0001)continue;
      const nx=(b*f-c*e)*kPixel*w,ny=(c*d-a*f)*kPixel*w;
      const diffuse=(nx*light[0]-ny*light[1]+det*light[2])*Math.sign(det)/hypot(nx,ny,det);
      const type=mesh[i+6],shade=dim*255*(type===20?.72+.26*max(0,diffuse)+.08*sin(21*(mesh[i+2]-t*.69)):
        [1,2,5,6,7].includes(type)?1:.34+.79*max(0,diffuse));
      const cloud=type===3&&transparency>0;
      let solar;
      if(type===2){
        const cell=.5+.24*sin(mesh[i]*16+t*.28)*cos(mesh[i+1]*13-t*.22)+.16*sin(mesh[i+2]*25+t*.31);
        const age=smooth(600,1260,t),heat=collapse+(cell-.5)*2;
        const white=smooth(6.25,8.95,heat),yellow=smooth(1.7,7,heat);
        solar=[mix(.76+cell*.29,1,smooth(0,3,heat)),
          mix(mix(.43+cell*.3,.04+cell*.16,age),1,yellow),mix(.07+.24*yellow,1,white)];
      }
      const left=max(0,Math.ceil(min(...vx))),right=min(size-1,max(...vx));
      const top=max(0,Math.ceil(min(...vy))),bottom=min(size-1,max(...vy));
      for(let py=top;py<=bottom;py++)for(let px=left;px<=right;px++){
        const s=px-vx[0],q=py-vy[0],l=(s*e-q*d)/det,h=(q*a-s*b)/det;
        if(l<0||h<0||l+h>1)continue;
        const z=vz[0]+c*l+f*h,off=py*stride+px;
        if(z<zbuf[off]||(cloud&&z<depth/w))continue;
        zbuf[off]=z;
        if(lamps)lampPixels.data[off*4+3]=type===1?255:0;
        const over=cloud&&pixels.data[off*4+3]!==0;
        for(let j=0;j<3;j++){
          const idx=off*4+j,value=(solar?solar[j]:mesh[i+3+j])*shade;
          pixels.data[idx]=over?mix(value,pixels.data[idx],transparency):value;
        }
        pixels.data[off*4+3]=cloud&&!over?255*(1-transparency):255;
      }
    }
    if(lensing)refractTile(x,y,r,size,u,depth/w,dim);
    if(!twins)paintTile(tile);
    if(lamps){
      const crop=3.2*u,edge=(size-crop)/2;
      cpu.putImageData(lampPixels,0,0,0,0,size,size);
      mask.clearRect(0,0,256,256);
      mask.drawImage(cpu.canvas,edge,edge,crop,crop,0,0,256,256);
    }
  }
  return {draw,begin,end,wave,beginTwins,endTwins,basis,cameraBasis,rotate,pin,pickAt,track,flushTracks,beacon,
    get picking(){return picking},get accelerated(){return active}};
})();
