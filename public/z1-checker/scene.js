// The Makera Z1 bed, the plate, and what holds it. Everything is in bed coordinates (X right, Y back, Z up, MDF top at 0).
window.makeScene=({metal,scene})=>{
  const PLAIN=[[7.5,96],[20,20],[20,65],[20,110],[20,160],[65,20],[65,110],[65,160],[96,7.5],[110,20],[110,65],[110,110],[110,160],[160,20],[160,65],[160,110],[198.5,96]];
  const root=new THREE.Group();root.rotation.x=-Math.PI/2;scene.add(root);
  const lam=(c,o={})=>new THREE.MeshStandardMaterial({color:new THREE.Color(c).convertSRGBToLinear(),roughness:.5,metalness:.2,...o});
  const steel=lam(0x8f979e,{metalness:.5}),gold=lam(0xc9962f),grey=lam(0x565c63),wood=lam(0x8a6a48),red=lam(0xff3b1f,{emissive:new THREE.Color(.35,.02,0),metalness:0});
  const board=new THREE.Group(),plate=new THREE.Group(),hold={1:new THREE.Group(),2:new THREE.Group()},tool=new THREE.Group(),path=new THREE.Group();
  root.add(board,plate,hold[1],hold[2],tool,path);
  const empty=g=>{for(const o of[...g.children]){o.traverse(c=>c.geometry&&c.geometry.dispose());g.remove(o)}};
  const cyl=(r,z0,z1,m,r2=r)=>{const g=new THREE.Mesh(new THREE.CylinderGeometry(r,r2,z1-z0,32),m);g.rotation.x=Math.PI/2;g.position.z=(z0+z1)/2;return g};
  const shape=p=>{const s=new THREE.Shape();p.forEach((q,i)=>s[i?'lineTo':'moveTo'](q[0],q[1]));s.closePath();return s};
  const hole=(x,y,q)=>{const c=new THREE.Path();c.absarc(x,y,q,0,Math.PI*2,true);return c};
  const slab=(s,d,m,z)=>{const o=new THREE.Mesh(new THREE.ExtrudeGeometry(s,{depth:d,bevelEnabled:false,curveSegments:18}),m);o.position.z=z;return o};
  // 206 x 206 x 6 mm MDF board on the metal bed, from Makera-Z1_MDF-v2.1.STEP
  {const mdf=lam(0x8b6b49,{metalness:0,roughness:.95,envMapIntensity:.5});
    for(const [q,z,t] of[[2.75,-6,4],[5,-2,2]]){const o=shape([[0,0],[206,0],[206,206],[0,206]]);for(const h of CNC.HOLES)o.holes.push(hole(h[0],h[1],q));for(const h of PLAIN)o.holes.push(hole(h[0],h[1],2.5));board.add(slab(o,t,mdf,z))}
    const m=new THREE.Mesh(new THREE.BoxGeometry(206,206,10),steel);m.position.set(103,103,-11);board.add(m)}
  // ---- the plate, two height maps on the graphics card
  let G=null;
  const setPlate=(s,pl)=>{
    empty(plate);const {nx,ny,C}=pl,data=new Float32Array(nx*ny*4),tex=new THREE.DataTexture(data,nx,ny,THREE.RGBAFormat,THREE.FloatType);
    const pos=new Float32Array(nx*ny*3),idx=new Uint32Array((nx-1)*(ny-1)*6);
    for(let j=0,k=0,q=0;j<ny;j++)for(let i=0;i<nx;i++,k++){pos[3*k]=pl.x0+(i+.5)*C;pos[3*k+1]=pl.y0+(j+.5)*C;
      if(i<nx-1&&j<ny-1){idx[q++]=k;idx[q++]=k+1;idx[q++]=k+nx;idx[q++]=k+1;idx[q++]=k+nx+1;idx[q++]=k+nx}}
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(pos,3));geo.setIndex(new THREE.BufferAttribute(idx,1));
    const H={value:s.h},area={value:new THREE.Vector4(pl.x0,pl.y0,nx*C,ny*C)};
    for(const f of[1,0]){const m=new THREE.Mesh(geo,metal.sim(tex,f,H,area));m.frustumCulled=false;plate.add(m)}
    // walls: the outside of the plate and of its hole
    const side=new THREE.MeshStandardMaterial(metal.ALU),wall=(x0,y0,x1,y1)=>{const none=new THREE.MeshBasicMaterial({visible:false}),b=new THREE.Mesh(new THREE.BoxGeometry(x1-x0,y1-y0,s.h),[side,side,side,side,none,none]);b.position.set((x0+x1)/2,(y0+y1)/2,0);plate.add(b)};
    wall(-s.o1[0],-s.o1[1],s.w-s.o1[0],s.l-s.o1[1]);const v=s.void;if(v)wall(v[0]-s.o1[0],v[1]-s.o1[1],v[2]-s.o1[0],v[3]-s.o1[1]);
    G={data,tex,pl,s}};
  const paint=()=>{const {data,tex,pl,s}=G,h=s.h,A=pl.A,B=pl.B,S=pl.solid;
    for(let k=0,q=0;k<S.length;k++,q+=4){let a=h+A[k],b=-B[k];if(!S[k]||a-b<=.005){a=0;b=h}data[q]=a;data[q+1]=b}tex.needsUpdate=true};
  const pose=(L,s,side)=>{plate.rotation.y=side===2?Math.PI:0;plate.position.set(side===2?L.M:L.b1[0],L.b1[1],s.h/2+.02);hold[1].visible=side===1;hold[2].visible=side===2};
  // ---- what holds it
  const screw=(g,h,z,len)=>{const a=cyl(4.7,z,z+1.2,grey),b=cyl(2.45,z-len,z,grey),o=new THREE.Group(),x=new THREE.Mesh(new THREE.CylinderGeometry(1.73,1.73,.1,6),lam(0x15171a));x.rotation.x=Math.PI/2;x.position.z=z+1.2;o.add(a,b,x);o.position.set(h[0],h[1],0);g.add(o);return o};
  const setHold=(s,L,res,bad)=>{for(const side of[1,2]){const g=hold[side];empty(g);const h=s.h;
    s.fix[side].forEach((f,i)=>{const o=new THREE.Group();g.add(o);
      if(f.k==='bracket'){const b=shape([[0,0],[100,0],[100,15],[15,15],[15,100],[0,100]]);for(const [x,y] of[[7.5,85],[30,7.5],[85,7.5]])b.holes.push(hole(x,y,2.75));o.add(slab(b,3.18,steel,0));for(const p of[[7.5,85],[30,7.5],[85,7.5]])screw(o,p,3.18,8)}
      else if(f.k==='screw')screw(o,f.hole,h,h+5);
      else{const p=CNC.clampPlace(f,L.plate[side]),c=new THREE.Group();   // Makera's TopClamp: 65 x 20 x 5 mm, its lip on the plate
        for(const [q,a,t] of[[[[2,-8],[63,-8],[63,8],[2,8]],0,1],[[[2,-9],[3,-10],[62,-10],[65,-7],[65,7],[62,10],[3,10],[2,9]],1,2.5],[[[0,-7],[3,-10],[62,-10],[65,-7],[65,7],[62,10],[3,10],[0,7]],3.5,1.5]]){
          const e=shape(q),sl=new THREE.Path();sl.absarc(9.5,0,3.1,-Math.PI/2,Math.PI/2,true);sl.absarc(55.5,0,3.1,Math.PI/2,-Math.PI/2,true);sl.closePath();e.holes.push(sl);c.add(slab(e,t,steel,h-3.5+a))}
        if(h>3.5){const w=new THREE.Mesh(new THREE.BoxGeometry(7,16,h-3.5),wood);w.position.set(60,0,(h-3.5)/2);c.add(w)}
        c.position.set(p.tip[0],p.tip[1],0);c.rotation.z=Math.atan2(-p.d[1],-p.d[0]);o.add(c);screw(o,f.hole,h+1.5,h+6)}
      if(bad&&bad[side]&&bad[side].has(i))o.traverse(m=>{if(m.isMesh)m.material=red})});
    if(side===2&&s.align==='pins'&&res)for(const p of res.pins){const c=cyl(1.97,-p.bed,s.pin-p.bed,gold);c.position.x=L.b1[0]+p.x;c.position.y=L.b1[1]+p.y;g.add(c)}}};
  // ---- cutter
  let cutter='';
  const setTool=(t,s)=>{const key=t.no+t.name+s.stick;if(key===cutter)return;cutter=key;empty(tool);const r=t.dia/2,fl=Math.min(t.flute||8,s.stick-2);
    if(t.half){const c=(r-t.tip/2)/Math.tan(t.half*Math.PI/180);tool.add(cyl(r,0,c,gold,t.tip/2),cyl(r,c,s.stick,steel))}else tool.add(cyl(r,0,fl,gold),cyl(r,fl,s.stick,steel));
    const nut=cyl(8,s.stick,s.stick+9,grey);nut.material=nut.material.clone();nut.material.transparent=true;nut.material.opacity=.55;tool.add(nut)};
  const moveTool=(x,y,z,s)=>tool.position.set(x,y,z+s.h);
  // ---- toolpath of one operation: blue where it cuts, orange where it cuts air
  const setPath=(nc,op,off,s)=>{empty(path);if(!op)return;const N=op.to-op.from,p=new Float32Array(N*6),c=new Float32Array(N*6);
    for(let i=op.from,q=0;i<op.to;i++,q+=6){const a=i===op.from?CNC.start(nc,i):[nc.P[3*i-3],nc.P[3*i-2],nc.P[3*i-1]];
      p.set([a[0]+off[0],a[1]+off[1],Math.min(a[2],15)+s.h,nc.P[3*i]+off[0],nc.P[3*i+1]+off[1],Math.min(nc.P[3*i+2],15)+s.h],q);const k=!nc.G[i]?[.55,.55,.55]:op.why[i-op.from]===1?[.02,.45,.95]:op.why[i-op.from]===3?[.55,.55,.55]:[1,.28,0];c.set([...k,...k],q)}
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(p,3));g.setAttribute('color',new THREE.BufferAttribute(c,3));
    path.add(new THREE.LineSegments(g,new THREE.LineBasicMaterial({vertexColors:true,depthTest:false,transparent:true,opacity:.6})))};
  return{root,board,hold,plate,tool,path,setPlate,paint,pose,setHold,setTool,moveTool,setPath,get g(){return G}};
};
