// One bare-aluminium material for every metal surface: studio reflections, machining marks taken from the
// real toolpaths, and shadows traced through the part's own relief. No colour depends on the operation.
window.makeMetal=(renderer,scene)=>{
  const W=96,HT=64;   // area covered by the relief and mark textures, mm, centred on the part
  // ---- studio, fixed to the viewer: turning the model is like turning the part in the hand
  const room=new THREE.Scene(),panel=(w,h,x,y,z,v)=>{const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({color:new THREE.Color(v,v,v*1.02),side:THREE.DoubleSide}));m.position.set(x,y,z);m.lookAt(0,0,0);room.add(m)};
  const sky=new THREE.SphereGeometry(50,48,32),sc=[];for(let i=0;i<sky.attributes.position.count;i++){const y=sky.attributes.position.getY(i)/50,v=.10+.34*Math.pow(Math.max(0,y*.5+.5),1.6);sc.push(v,v,v*1.03)}
  sky.setAttribute('color',new THREE.Float32BufferAttribute(sc,3));room.add(new THREE.Mesh(sky,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.BackSide})));
  panel(26,16,-13,17,24,1.7);panel(9,30,28,4,10,1.6);panel(8,26,-30,-2,4,1.0);panel(40,9,0,30,-6,1.5);panel(22,5,8,-24,16,.45);
  const pm=new THREE.PMREMGenerator(renderer);scene.environment=pm.fromScene(room,.025).texture;
  const key=new THREE.DirectionalLight(0xffffff,1.5);scene.add(key);
  const LV=new THREE.Vector3(-.62,.6,.5).normalize();
  // ---- relief: height of the part seen from each side
  const rt=()=>new THREE.WebGLRenderTarget(2880,1920,{type:THREE.HalfFloatType,format:THREE.RGBAFormat,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,generateMipmaps:false});
  const U={hF:{value:rt()},hB:{value:rt()},mF:{value:null},mB:{value:null},top:{value:2.5},prop:{value:0}},tF=U.hF.value,tB=U.hB.value;U.hF.value=tF.texture;U.hB.value=tB.texture;
  const zmat=new THREE.ShaderMaterial({side:THREE.DoubleSide,vertexShader:'varying float z;void main(){z=position.z;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying float z;void main(){gl_FragColor=vec4(z,0.,0.,1.);}'});
  const relief=g=>{
    const s=new THREE.Scene();s.add(new THREE.Mesh(g,zmat));const c=new THREE.OrthographicCamera(-W/2,W/2,HT/2,-HT/2,1,100),old=renderer.getClearColor(new THREE.Color()),oa=renderer.getClearAlpha();
    const bg=new THREE.Mesh(new THREE.PlaneGeometry(W,HT),new THREE.ShaderMaterial({side:THREE.DoubleSide,uniforms:{v:{value:0}},vertexShader:'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'uniform float v;void main(){gl_FragColor=vec4(v,0.,0.,1.);}'}));s.add(bg);
    for(const [t,d] of [[tF,1],[tB,-1]]){c.position.set(0,0,50*d);c.up.set(0,1,0);c.lookAt(0,0,0);bg.position.z=-40*d;bg.material.uniforms.v.value=-9*d;renderer.setRenderTarget(t);renderer.render(s,c)}
    renderer.setRenderTarget(null);renderer.setClearColor(old,oa);
    g.computeBoundingBox();U.top.value=g.boundingBox.max.z;
  };
  // ---- machining marks: every pass of the real toolpath, in order
  const S=22,marks=(job,side)=>{
    const c=document.createElement('canvas');c.width=W*S;c.height=HT*S;const x=c.getContext('2d');x.fillStyle='#808080';x.fillRect(0,0,c.width,c.height);
    x.setTransform(S,0,0,-S,c.width/2,c.height/2);x.lineJoin=x.lineCap='round';
    for(const o of job?job.ops:[]){if(o.s!==side||o.t==='v90')continue;const em=o.t==='em',r=em?1.5875:.1;
      for(const l of o.l){
        const path=()=>{x.beginPath();for(let i=0;i<l.length;i+=2)x[i?'lineTo':'moveTo'](l[i],l[i+1])};
        const lay=(w,v)=>{path();x.lineWidth=w;x.strokeStyle=`rgb(${v},${v},${v})`;x.stroke()};
        if(!em){lay(.2,136);lay(.09,108);continue}
        lay(2*r,140);lay(2*r-.12,124);
        // arcs left by the turning edge
        x.lineWidth=.07;let d=0;
        for(let i=2;i<l.length;i+=2){const ax=l[i-2],ay=l[i-1],L=Math.hypot(l[i]-ax,l[i+1]-ay),a=Math.atan2(l[i+1]-ay,l[i]-ax);
          for(;d<L;d+=.32){const v=118+(Math.sin(d*91.7+i)*.5+.5)*16|0;x.strokeStyle=`rgb(${v},${v},${v})`;x.beginPath();x.arc(ax+(l[i]-ax)*d/L,ay+(l[i+1]-ay)*d/L,r-.1,a-1.25,a+1.25);x.stroke()}d-=L}
      }}
    const t=new THREE.CanvasTexture(c);t.anisotropy=renderer.capabilities.getMaxAnisotropy();return t};
  const cache={};
  const setJob=(k,job,prop)=>{cache[k]=cache[k]||[marks(job,1),marks(job,2)];U.mF.value=cache[k][0];U.mB.value=cache[k][1];U.prop.value=prop?1:0};
  // ---- shader
  const HEAD=sim=>`varying vec3 vO;varying mat3 vM;uniform sampler2D mF,mB;uniform float top,prop;uniform vec3 keyV;
    ${sim?'uniform sampler2D h;uniform float H;uniform vec4 area;varying float th;vec2 zs(vec2 p){vec4 d=texture2D(h,(p-area.xy)/area.zw);return d.r-d.g<=.002?vec2(-9.,9.):vec2(d.r,d.g)-H*.5;}'
      :`uniform sampler2D hF,hB;vec2 zs(vec2 p){vec2 u=p/vec2(${W}.,${HT}.)+.5;return vec2(texture2D(hF,u).r,texture2D(hB,vec2(1.-u.x,u.y)).r);}`}
    float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    float noi(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
    // 1 when light reaches p from direction d, less when the part is in the way
    float open(vec3 p,vec3 d){float t=${sim?'.16':'.05'},m=1.;for(int i=0;i<30;i++){vec3 q=p+d*t;vec2 z=zs(q.xy);float in_=min(z.x-q.z,q.z-z.y);m=min(m,1.-smoothstep(.0,.04+.34*t,in_));t*=1.18;}return m;}
    float mark(vec2 p,float s){vec2 u=p/vec2(${W}.,${HT}.)+.5;return (s>0.?texture2D(mF,u):texture2D(mB,u)).r;}
    float grain(vec2 p){return noi(vec2(p.x*.35,p.y*17.))*.6+noi(vec2(p.x*.9+7.,p.y*34.))*.4;}`;
  const CUBE=THREE.ShaderChunk.envmap_physical_pars_fragment.replace(/(reflectVec|worldNormal)\s*=\s*inverseTransformDirection\(\s*(\w+),\s*viewMatrix\s*\)/g,'$1 = $2');
  const hook=(m,{sim,metal,local,uniforms={}}={})=>{m.onBeforeCompile=s=>{
    Object.assign(s.uniforms,U,{keyV:{value:LV}},uniforms);
    s.vertexShader=(sim?'uniform sampler2D h;uniform float front,H;uniform vec4 area;varying float th;':'')+'varying vec3 vO;varying mat3 vM;\n'+s.vertexShader.replace('#include <begin_vertex>',sim
      ?'vec4 hd=texture2D(h,(position.xy-area.xy)/area.zw);th=hd.r-hd.g;vec3 transformed=vec3(position.xy,(front>.5?hd.r:hd.g)-H*.5);vO=transformed;vM=mat3(modelViewMatrix);'
      :local?'#include <begin_vertex>\nvO=transformed;vM=mat3(modelViewMatrix);':'#include <begin_vertex>\nvO=(modelMatrix*vec4(transformed,1.)).xyz;vM=mat3(viewMatrix);');
    s.fragmentShader=HEAD(sim)+'\n'+s.fragmentShader.replace('#include <envmap_physical_pars_fragment>',CUBE)
      .replace('void main() {','void main() {'+(sim?'if(th<=.002)discard;':''))
      .replace('#include <normal_fragment_maps>',metal?`float tone=1.;vec3 nL=normalize(normal*vM),nG=nL;float px=length(fwidth(vO)),flatz=smoothstep(.9,.99,abs(nL.z)),sgn=nL.z>0.?1.:-1.;
        {vec2 p=vO.xy;vec3 g=vec3(0.);float skin=prop>.5?0.:1.-smoothstep(.02,.06,top-abs(vO.z)),e=max(.035,px*.5);
        float vis=1./(1.+px*px*60.);
        g.xy+=skin*flatz*vis*vec2(0.,grain(p+vec2(0.,.012))-grain(p-vec2(0.,.012)))*.34;
        g.xy+=(1.-skin)*(1.-prop)*flatz*vis*vec2(mark(p+vec2(e,0.),sgn)-mark(p-vec2(e,0.),sgn),mark(p+vec2(0.,e),sgn)-mark(p-vec2(0.,e),sgn))*3.4;
        tone+=flatz/(1.+px*px*12.)*(skin*(grain(p)-.5)*.75+(1.-skin)*(1.-prop)*(mark(p,sgn)-.485)*4.5);
        float wall=1.-smoothstep(.2,.6,abs(nL.z));
        g.z+=(1.-prop)*wall*vis*(smoothstep(.0,.12,fract(vO.z/.3))-smoothstep(.75,1.,fract(vO.z/.3))-.5)*.10;
        g.xy+=(1.-prop)*wall*vis*(noi(vec2((p.x+p.y)*9.,vO.z*.8))-.5)*.10;
        g.y+=prop*vis*cos(vO.y*6.2832/.3)*.07;g.x+=prop*vis*(noi(vec2(vO.x*6.,floor(vO.y/.3)))-.5)*.05;
        nL=normalize(nL-g);normal=normalize(vM*nL);}`:'vec3 nL=normalize(normal*vM),nG=nL;')
      .replace('#include <aomap_fragment>',`{vec3 o=vO+nG*${sim?'.12':'.03'},vd=normalize(vViewPosition),r=reflect(-vd,normal),a=normalize(cross(r,vec3(.3,.9,.2))),b=cross(r,a);
        ${metal?'float oc=(open(o,normalize(r+a*.16)*vM)+open(o,normalize(r-a*.1+b*.14)*vM)+open(o,normalize(r-a*.1-b*.14)*vM))/3.;reflectedLight.indirectSpecular*=mix(.2,1.,oc)*tone;':''}
        vec3 t=normalize(cross(nG,vec3(.31,.87,.39))),u=cross(nG,t);float ao=(open(o,normalize(nG+t))+open(o,normalize(nG-t))+open(o,normalize(nG+u))+open(o,normalize(nG-u)))*.25;
        reflectedLight.indirectDiffuse*=mix(.25,1.,ao);float sh=open(o,keyV*vM);reflectedLight.directSpecular*=sh;reflectedLight.directDiffuse*=sh;}`);
    };m.customProgramCacheKey=()=>'alu'+(sim?1:0)+(metal?1:0)+(local?1:0);return m};
  const ALU={color:new THREE.Color(.80,.81,.825),metalness:1,roughness:.31,envMapIntensity:1,side:THREE.DoubleSide};
  // smooth normals on rounded surfaces, sharp ones across real edges
  const smooth=g=>{const p=g.attributes.position.array,n=p.length/9,fn=new Float32Array(n*3),map=new Map(),w=new Float32Array(n*3),out=new Float32Array(p.length),ids=new Array(n*3);
    for(let f=0;f<n;f++){const q=f*9,a=[p[q+3]-p[q],p[q+4]-p[q+1],p[q+5]-p[q+2]],b=[p[q+6]-p[q],p[q+7]-p[q+1],p[q+8]-p[q+2]],c=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],l=Math.hypot(...c)||1;for(let i=0;i<3;i++)fn[f*3+i]=c[i]/l;
      for(let k=0;k<3;k++){const i=q+k*3,j=q+(k+1)%3*3,m=q+(k+2)%3*3,u=[0,1,2].map(d=>p[j+d]-p[i+d]),v=[0,1,2].map(d=>p[m+d]-p[i+d]);w[f*3+k]=l<1e-9?0:Math.acos(Math.max(-1,Math.min(1,(u[0]*v[0]+u[1]*v[1]+u[2]*v[2])/(Math.hypot(...u)*Math.hypot(...v)||1))));
        const key=Math.round(p[i]*500)+','+Math.round(p[i+1]*500)+','+Math.round(p[i+2]*500);let s=map.get(key);if(!s)map.set(key,s=[]);s.push(f*3+k);ids[f*3+k]=s}}
    for(let c=0;c<n*3;c++){const f=c/3|0,x=fn[f*3],y=fn[f*3+1],z=fn[f*3+2];let a=0,b=0,d=0;for(const o of ids[c]){const h=o/3|0,X=fn[h*3],Y=fn[h*3+1],Z=fn[h*3+2];if(X*x+Y*y+Z*z>.84){a+=X*w[o];b+=Y*w[o];d+=Z*w[o]}}const l=Math.hypot(a,b,d);if(l<1e-9){a=x;b=y;d=z}const L=l<1e-9?1:l;out[c*3]=a/L;out[c*3+1]=b/L;out[c*3+2]=d/L}
    g.setAttribute('normal',new THREE.BufferAttribute(out,3))};
  return{relief,setJob,smooth,hook,ALU,U,light:cam=>{key.position.copy(LV).applyQuaternion(cam.quaternion).multiplyScalar(200)},
    alu:local=>hook(new THREE.MeshStandardMaterial(ALU),{metal:1,local}),   // local: the mesh sits in a turned group
    sim:(tex,front,UH,area)=>hook(new THREE.MeshStandardMaterial({...ALU,flatShading:true}),{metal:1,sim:1,uniforms:{h:{value:tex},front:{value:front},H:UH,area,top:{get value(){return UH.value/2}},prop:{value:0}}})};
};
