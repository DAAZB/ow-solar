'use strict';
const scene3D=(()=>{
  const vertex=`#version 300 es
  layout(location=0) in vec3 position;
  layout(location=1) in vec3 albedo;
  layout(location=2) in vec2 flags;
  uniform mat3 basis;
  uniform vec4 center;
  uniform vec2 screen;
  uniform float time,melt,depthScale;
  uniform int portal,readout;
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
    local=position;
    color=albedo;
    kind=int(flags.x);
    world=basis*p;
    vec2 xy=center.xy+vec2(world.x,-world.y)*center.z;
    gl_Position=vec4((2.*xy/screen-1.)*vec2(1.,-1.),center.w-world.z*depthScale,1.);
  }`;
  const fragment=`#version 300 es
  precision highp float;
  precision highp int;
  layout(std140) uniform Movements { mat4 poses[256]; };
  in vec3 local,world,color;
  flat in int kind;
  uniform vec3 light;
  uniform float time,brightness,melt,cloudOpacity;
  uniform int portal;
  uniform bool lampsOnly;
  out vec4 result;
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
  vec3 spin(vec3 p,vec3 center,float width,float speed){
    float d=distance(p,center),a=exp(-d*d/width)*speed;
    return p*cos(a)+cross(center,p)*sin(a)+center*dot(center,p)*(1.-cos(a));
  }
  void main(){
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
      vec3 q=p*6.;
      float u=clouds(q*.82+vec3(time*.032,0,0));
      float f=clouds(q*1.89+u*3.-time*.04);
      float field=.36*u+.64*f;
      float patches=smoothstep(.31,.72,field);
      vec3 fire=mix(vec3(1.,.334,.035),vec3(1.,.69,.086),patches);
      fire+=.095*pow(limb,3.);
      float age=smoothstep(600.,1260.,time);
      base=mix(fire,fire*vec3(.975,.39,.29),age);
      base=mix(base,vec3(.77,.91,1.),smoothstep(1320.,1330.,time));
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
  let active=false,program,uniform,offsets,posesDirty;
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
    for(const name of ['screen','basis','center','light','time','brightness','portal','readout','melt','cloudOpacity','lampsOnly','depthScale'])
      uniform[name]=gl.getUniformLocation(program,name);
    gl.uniform1f(uniform.cloudOpacity,1);
    gl.uniform1f(uniform.depthScale,.016);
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
  let target,ratio,width,height,t,layer,camera,readout,scout;
  const cameraBasis=(...angles)=>rotate(camera,basis(...angles));
  function begin(c,w,h,pixelRatio,time,rotation=null){
    camera=rotation;
    target=c;width=w;height=h;ratio=pixelRatio;t=time;layer=.94;scout=null;
    if(cycle.update(t))posesDirty=true;
    if(!active)return;
    if(posesDirty){
      gl.bufferSubData(gl.UNIFORM_BUFFER,0,cycle.poses);posesDirty=false;
    }
    if(canvas.width!==c.canvas.width||canvas.height!==c.canvas.height){
      canvas.width=c.canvas.width;canvas.height=c.canvas.height;
    }
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniform2f(uniform.screen,w,h);gl.uniform1f(uniform.time,t);
  }
  function drawMesh(id){
    const [count,offset]=offsets[id];
    gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_INT,offset);
  }
  // One layer for the intersecting meshes. Express both centre offsets and
  // vertex depths in units of the distance from either twin to the midpoint.
  let twins;
  function beginTwins(x,y,half){
    twins={x,y,half};
    if(active)layer-=.085;
    else twins.tile=beginTile(x,y,4*half);
  }
  function endTwins(){
    if(active)gl.uniform1f(uniform.depthScale,.016);
    else paintTile(twins.tile);
    twins=null;
  }
  function draw(id,x,y,r,yaw=0,pitch=0,roll=0,light=[.48,.55,.68],dim=1,melt=0,transparency=0,radialScale=1,depth=0){
    const limit=(id==='hole'?3.05:id==='comet'?2.6:2)*r;
    if(x<-limit||x>width+limit||y<-limit||y>height+limit)return;
    const rotation=cameraBasis(yaw,pitch,roll,(id==='interior'||id==='stranger'&&(!active||typeof proxyData==='undefined'))?-t*.05:0);
    if(radialScale!==1)for(let j=0;j<6;j++)rotation[j]*=radialScale;
    light=rotate(camera,light);
    if(id==='scout'&&r>=9)scout={x,y,r,rotation,dim,depth:layer-.085};
    if(id==='deep'){
      const deg=Math.round(deepDegrees(t))%360;
      readout=segments[Math.floor(deg/100)]|(segments[Math.floor(deg/10)%10]<<7)|(segments[deg%10]<<14);
      if(active)gl.uniform1i(uniform.readout,readout);
    }
    if(!active)return raster(id==='interior'?'stranger':id,x,y,r,rotation,light,dim,melt,transparency,depth);
    gl.uniformMatrix3fv(uniform.basis,false,rotation);
    if(twins){
      const k=.016/twins.half;
      gl.uniform1f(uniform.depthScale,k*r);
      gl.uniform4f(uniform.center,x,y,r,layer-depth*k);
    }else gl.uniform4f(uniform.center,x,y,r,layer-=.085);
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
        gl.uniform4f(uniform.center,x,y,r*GD.cloudBase/GD.cloudTop,layer);
        drawMesh(id);
        gl.uniform4f(uniform.center,x,y,r,layer);
        drawMesh(id);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
        gl.uniform1f(uniform.cloudOpacity,1);
        return;
      }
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
    const {x,y,r,rotation,depth,dim}=scout;
    const side=3.2*r,left=x-side/2,top=y-side/2;
    if(active){
      // Reuse the scene depth so a lamp behind a strut stays hidden.
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.depthFunc(gl.EQUAL);
      gl.uniform1i(uniform.lampsOnly,1);
      gl.uniformMatrix3fv(uniform.basis,false,rotation);
      gl.uniform4f(uniform.center,x,y,r,depth);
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
    cpu.putImageData(pixels,0,0,0,0,size+1,size+1);
    target.drawImage(cpu.canvas,0,0,size,size,x-side/2,y-side/2,side,side);
  }
  function raster(id,x,y,r,m,light,dim,melt,transparency,depth){
    const span=id==='hole'?6.2:id==='comet'?4.2:3.8;
    const tile=twins?.tile||beginTile(x,y,r*span);
    const {size,side}=tile,kPixel=size/side;
    const cx=size/2+(x-tile.x)*kPixel,cy=size/2+(y-tile.y)*kPixel,cz=twins?depth*kPixel:0;
    const lamps=id==='scout'&&scout;
    if(lamps){
      if(lampPixels?.width!==cpu.canvas.width)lampPixels=cpu.createImageData(cpu.canvas.width,cpu.canvas.height);
      lampPixels.data.fill(0);
    }
    const stride=cpu.canvas.width,u=r*kPixel;
    const vx=[],vy=[],vz=[];
    const layers=id==='giant'?[transparency>0&&models.sea,models.islands,transparency<1&&models.giant].filter(Boolean):
      id==='hole'?[models.hole,models.brittle]:[models[id]];
    for(const mesh of layers)for(let i=0;i<mesh.length;i+=24){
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
        if(motion===-2||motion===-3||motion===-5){
          const r=motion===-2?mix(165,38,sand)/159:motion===-3?mix(15,155,sand)/173:mix(100.62,85.31,clamp(t/1320))/107;
          const factor=r/hypot(a,b,c);a*=factor;b*=factor;c*=factor;
        }
        if(motion>0){
          const coord=i=>a*poses[i]+b*poses[i+4]+c*poses[i+8]+poses[i+12];
          [a,b,c]=[coord(a0),coord(a0+1),coord(a0+2)];
        }
        vx[j]=cx+u*(a*m[0]+b*m[3]+c*m[6]);
        vy[j]=cy-u*(a*m[1]+b*m[4]+c*m[7]);
        vz[j]=cz+u*(a*m[2]+b*m[5]+c*m[8]);
      }
      const a=vx[1]-vx[0],b=vy[1]-vy[0],c=vz[1]-vz[0];
      const d=vx[2]-vx[0],e=vy[2]-vy[0],f=vz[2]-vz[0];
      const det=a*e-d*b;
      if(abs(det)<.0001)continue;
      const nx=b*f-c*e,ny=c*d-a*f;
      const diffuse=(nx*light[0]-ny*light[1]+det*light[2])*Math.sign(det)/hypot(nx,ny,det);
      const type=mesh[i+6],shade=dim*255*(type===20?.72+.26*max(0,diffuse)+.08*sin(21*(mesh[i+2]-t*.69)):
        [1,2,5,6,7].includes(type)?1:.34+.79*max(0,diffuse));
      const cloud=type===3&&transparency>0;
      const left=max(0,Math.ceil(min(...vx))),right=min(size-1,max(...vx));
      const top=max(0,Math.ceil(min(...vy))),bottom=min(size-1,max(...vy));
      for(let py=top;py<=bottom;py++)for(let px=left;px<=right;px++){
        const s=px-vx[0],q=py-vy[0],l=(s*e-q*d)/det,h=(q*a-s*b)/det;
        if(l<0||h<0||l+h>1)continue;
        const z=vz[0]+c*l+f*h,off=py*stride+px;
        if(z<zbuf[off]||(cloud&&z<0))continue;
        zbuf[off]=z;
        if(lamps)lampPixels.data[off*4+3]=type===1?255:0;
        const over=cloud&&pixels.data[off*4+3]!==0;
        for(let j=0;j<3;j++){
          const idx=off*4+j,value=mesh[i+3+j]*shade;
          pixels.data[idx]=over?mix(value,pixels.data[idx],transparency):value;
        }
        pixels.data[off*4+3]=cloud&&!over?255*(1-transparency):255;
      }
    }
    if(!twins)paintTile(tile);
    if(lamps){
      const crop=3.2*u,edge=(size-crop)/2;
      cpu.putImageData(lampPixels,0,0,0,0,size,size);
      mask.clearRect(0,0,256,256);
      mask.drawImage(cpu.canvas,edge,edge,crop,crop,0,0,256,256);
    }
  }
  return {draw,begin,end,beginTwins,endTwins,basis,cameraBasis,rotate,get accelerated(){return active}};
})();
