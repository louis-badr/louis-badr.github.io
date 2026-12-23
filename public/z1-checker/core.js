// Reads .nc files, removes material from a plate on both sides, and measures clearances.
// Frames: "work" = the frame of the .nc (origin on top of the plate, X right, Y back, Z up).
//         "bed"  = the MDF board, from its front left corner. The L-bracket corner is at (15, 15).
// The plate is stored in the work frame of side 1. Side 2 is the plate turned over left to right.
(function(root){
const CORNER=15,RAPID=3000;
const HOLES=[[7.5,85],[10.5,120],[10.5,159],[10.5,196],[12,45],[30,7.5],[34,42.5],[34,80],[34,120],[34,159],[34,196],[40,90],[45,12],[80,159],[80,196],[80,42.5],[80,80],[80,123],[85,7.5],[125,10.5],[125,42.5],[125,80],[125,123],[125,159],[125,196],[170,196],[173,10.5],[173,42.5],[173,80],[173,123],[173,159],[196,10.5],[196,42.5],[196,80],[196,123],[196,159]];

function parse(text){
  const meta={tools:{},paths:[],stock:null,machine:'',time:0},warn=[];
  const P=[],G=[],F=[],O=[],LN=[],ops=[];
  let x=0,y=0,z=50,f=0,g=0,tool=null,op=-1,inch=1,rel=false,spin=false,known=false,noSpin=0,fmax=0;
  const seen=new Set(),odd=(k,t)=>{if(!seen.has(k)){seen.add(k);warn.push(t)}};
  const push=(a,b,c,ln)=>{if(op<0){op=0;ops.push({name:'Toolpath',tool,from:0})}
    P.push(a,b,c);G.push(g?1:0);F.push(g?f:RAPID);O.push(op);LN.push(ln);x=a;y=b;z=c};
  const lines=text.split(/\r?\n/);
  for(let n=0;n<lines.length;n++){
    let l=lines[n];
    if(l[0]===';'){
      if(l.startsWith(';@MKR|')){
        const s=l.slice(6).split('|'),kv={};for(const p of s.slice(1)){const i=p.indexOf('=');if(i>0)kv[p.slice(0,i)]=p.slice(i+1)}
        if(s[0]==='MACHINE')meta.machine=kv.name;
        else if(s[0]==='STOCK')meta.stock=[+kv.length,+kv.width,+kv.height];
        else if(s[0]==='ORIGIN')meta.origin=kv.type_name;
        else if(s[0]==='TIME')meta.time=+kv.seconds;
        else if(s[0]==='TOOL'){const half=+kv.halfAngle||(+kv.angle||0)/2;meta.tools[+kv.number]={no:+kv.number,name:kv.name,type:kv.type,dia:+kv.diameter,tip:/flat/i.test(kv.type)?+kv.diameter:+kv.tipdiameter||0,half,flute:+kv.flutelength||0}}
        else if(s[0]==='TOOLPATH')meta.paths.push({tool:+kv.tool_number,name:(kv.name||'').replace(/^\[T\d+\]\s*/,'')});
        else if(s[0]==='TOOLPATH_START'){const q=meta.paths[+kv.toolpath_number-1]||{};op=ops.length;ops.push({name:q.name||'Toolpath '+kv.toolpath_number,tool:q.tool??tool,from:P.length/3})}
      }
      continue;
    }
    l=l.replace(/\([^)]*\)/g,'').split(';')[0].toUpperCase();if(!l.trim())continue;
    const re=/([A-Z])\s*(-?\d*\.?\d+)/g;let m,w={},skip=false,motion=false;
    while((m=re.exec(l))){const k=m[1],v=+m[2];
      if(k==='G'){if(v<=3&&v===Math.floor(v))g=v;else if(v===20)inch=25.4;else if(v===21)inch=1;else if(v===90)rel=false;else if(v===91)rel=true;else if(v===28||v===53||v===30)skip=true;else if([17,40,49,54,64,80,94].indexOf(v)<0)odd('G'+v,`Line ${n+1}: G${v} is not understood and was ignored.`)}
      else if(k==='M'){if(v===3||v===4)spin=true;else if(v===5||v===2||v===30)spin=false;else if(v===6){z=50;spin=false}}
      else if(k==='T'){if(tool!==v&&!meta.paths.length){op=ops.length;ops.push({name:'Cutter T'+v,tool:v,from:P.length/3})}tool=v}
      else w[k]=v}
    if(w.F!==undefined)f=w.F*inch;
    if(skip||!('X'in w||'Y'in w||'Z'in w))continue;
    const v=(k,o)=>w[k]===undefined?o:rel?o+w[k]*inch:w[k]*inch,a=v('X',x),b=v('Y',y),c=v('Z',z);
    if(g&&!spin)noSpin++;if(g)fmax=Math.max(fmax,f);
    if(g===2||g===3){
      if(w.I===undefined&&w.J===undefined){odd('R',`Line ${n+1}: an arc given by its radius was read as a straight line.`);const k=g;g=1;push(a,b,c,n+1);g=k;continue}
      const cx=x+(w.I||0)*inch,cy=y+(w.J||0)*inch,r=Math.hypot(x-cx,y-cy),a0=Math.atan2(y-cy,x-cx);let d=Math.atan2(b-cy,a-cx)-a0;
      if(g===2&&d>=-1e-9)d-=2*Math.PI;if(g===3&&d<=1e-9)d+=2*Math.PI;
      const N=Math.max(2,Math.ceil(Math.abs(d)*r/.3)),z0=z,k=g;for(let i=1;i<=N;i++)push(i===N?a:cx+r*Math.cos(a0+d*i/N),i===N?b:cy+r*Math.sin(a0+d*i/N),z0+(c-z0)*i/N,n+1);g=k;
    }else push(a,b,c,n+1);
  }
  const n=G.length;ops.forEach((o,i)=>{o.to=i+1<ops.length?ops[i+1].from:n});
  if(!n)throw Error('No moves were found in this file.');
  if(noSpin)warn.push(`${noSpin} cutting moves run with the spindle stopped.`);
  for(const o of ops)if(!meta.tools[o.tool]){meta.tools[o.tool]={no:o.tool,name:'Unknown cutter, taken as a 3.175 mm flat end',type:'Flat End',dia:3.175,tip:3.175,half:0,flute:12,guess:true};warn.push(`T${o.tool} is not described in the file. It is simulated as a 3.175 mm flat end mill.`)}
  // time at the end of each move, in seconds. After a cutter change the head comes back from the top.
  const p=Float32Array.from(P),fe=Float32Array.from(F),T=new Float64Array(n),len=new Float32Array(n);let t=0;
  for(let i=0;i<n;i++){const s=start({P:p,ops},i),L=Math.hypot(p[3*i]-s[0],p[3*i+1]-s[1],p[3*i+2]-s[2]);len[i]=L;t+=fe[i]?L/fe[i]*60:0;T[i]=t}
  return{meta,warn,ops:ops.filter(o=>o.to>o.from),n,P:p,G:Uint8Array.from(G),F:fe,line:Int32Array.from(LN),T,len,fmax,lines:text};
}
// start point of move i; the first move of an operation starts high
function start(nc,i){const P=nc.P;if(!i)return[P[0],P[1],50];
  for(const o of nc.ops)if(o.from===i){const c=o.first;return[P[3*i-3],P[3*i-2],Math.max(P[3*i-1],P[3*i+2])]}
  return[P[3*i-3],P[3*i-2],P[3*i-1]]}

// ---- geometry of the setup
// sum: X of the two pin holes added up. Side 1 drills them, so a side 1 file that is moved takes the pins, and the flip axis, with it
function layout(s,sum=2*s.shift[1][0]){
  const o1=s.o1,o2=s.o2,b1=[CORNER+o1[0],CORNER+o1[1]],b2=[CORNER+o2[0],CORNER+o2[1]];
  // bed X of a point of the plate on side 2 = M - x1
  const M=s.align==='pins'?b1[0]+sum:CORNER+s.w-o1[0],b2y=b1[1];
  const plate1=[CORNER,CORNER,CORNER+s.w,CORNER+s.l],plate2=[M-(s.w-o1[0]),CORNER,M+o1[0],CORNER+s.l];
  return{b1,b2,M,plate:{1:plate1,2:plate2},
    // work frame of side 2 -> work frame of side 1
    off:[M-b2[0]+0,b2[1]-b2y]};
}
const mir=(L,x2)=>L.off[0]-x2;

class Plate{
  constructor(s){
    this.s=s;const C=this.C=Math.max(.15,Math.max(s.w,s.l)/800),pad=3*C;
    this.x0=-s.o1[0]-pad;this.y0=-s.o1[1]-pad;this.nx=Math.ceil((s.w+2*pad)/C);this.ny=Math.ceil((s.l+2*pad)/C);
    const n=this.nx*this.ny;this.solid=new Uint8Array(n);this.A=new Float32Array(n);this.B=new Float32Array(n);
    const v=s.void;
    for(let j=0,k=0;j<this.ny;j++)for(let i=0;i<this.nx;i++,k++){const x=this.x0+(i+.5)*C+s.o1[0],y=this.y0+(j+.5)*C+s.o1[1];
      let ok=x>0&&y>0&&x<s.w&&y<s.l;if(ok&&v&&x>v[0]&&x<v[2]&&y>v[1]&&y<v[3])ok=false;this.solid[k]=ok?1:0}
    this.top=0;
  }
  // one straight move, in the work frame of side 1 (x already mirrored for side 2). Returns the volume removed, mm3.
  cut(side,t,x0,y0,z0,x1,y1,z1){
    if(z0>=0&&z1>=0)return 0;
    const h=this.s.h,C=this.C,r=t.dia/2,tip=t.tip/2,k=t.half?1/Math.tan(t.half*Math.PI/180):0,cur=side===1?this.A:this.B,oth=side===1?this.B:this.A,S=this.solid;
    const lim=this.lim||1e9;this.deepV=0;
    const zm=Math.min(z0,z1),R=k?Math.min(r,tip-zm/k+C):r;
    const i0=Math.max(0,Math.ceil((Math.min(x0,x1)-R-this.x0)/C-.5)),i1=Math.min(this.nx-1,Math.floor((Math.max(x0,x1)+R-this.x0)/C-.5));
    const j0=Math.max(0,Math.ceil((Math.min(y0,y1)-R-this.y0)/C-.5)),j1=Math.min(this.ny-1,Math.floor((Math.max(y0,y1)+R-this.y0)/C-.5));
    const dx=x1-x0,dy=y1-y0,q=dx*dx+dy*dy,R2=R*R;let vol=0;
    for(let j=j0;j<=j1;j++){const py=this.y0+(j+.5)*C;let c=j*this.nx+i0;
      for(let i=i0;i<=i1;i++,c++){const px=this.x0+(i+.5)*C;let u=1;
        if(q>1e-12){u=((px-x0)*dx+(py-y0)*dy)/q;u=u<0?0:u>1?1:u}
        const ex=px-x0-dx*u,ey=py-y0-dy*u,d2=ex*ex+ey*ey;if(d2>R2)continue;
        let z=q>1e-12?z0+(z1-z0)*u:zm;if(k){const d=Math.sqrt(d2);if(d>tip)z+=(d-tip)*k}
        const a=cur[c];if(z<a){if(S[c]){const bot=-h-oth[c],n=z>bot?z:bot;if(a>n){vol+=a-n;if(a-n>lim)this.deepV+=a-n;if(a-n>this.top)this.top=a-n}}cur[c]=z}}}
    return vol*C*C;
  }
  thick(k){return this.solid[k]?Math.max(0,this.s.h+this.A[k]+this.B[k]):0}
  save(){return[this.A.slice(),this.B.slice()]}
  load(s){this.A.set(s[0]);this.B.set(s[1])}
}
const shapeOf=t=>t;

// moves [from,to[ of one side; du: part of the last move already done
function runMoves(pl,L,side,nc,shift,from,to,rem,first,deep){
  const P=nc.P,toolAt=op=>nc.meta.tools[op.tool];
  for(const op of nc.ops){const a=Math.max(from,op.from),b=Math.min(to,op.to);if(a>=b)continue;const t=toolAt(op);pl.lim=t.half?1e9:Math.max(1,t.dia*.35);
    for(let i=a;i<b;i++){let s;if(i===op.from)s=start(nc,i);else s=null;
      let x0=s?s[0]:P[3*i-3],y0=s?s[1]:P[3*i-2],z0=s?s[2]:P[3*i-1],x1=P[3*i],y1=P[3*i+1],z1=P[3*i+2];
      if(i===a&&first){x0=first[0];y0=first[1];z0=first[2]}
      x0+=shift[0];x1+=shift[0];y0+=shift[1];y1+=shift[1];
      if(side===2){x0=mir(L,x0);x1=mir(L,x1);y0+=L.off[1];y1+=L.off[1]}
      const v=pl.cut(side,t,x0,y0,z0,x1,y1,z1);if(rem)rem[i]=v;if(deep&&pl.deepV)deep[i]=pl.deepV}}
}

// ---- obstacles, in bed coordinates. z is measured from the top of the plate, like in the .nc
const DIR={'-y':[0,-1],'+y':[0,1],'-x':[-1,0],'+x':[1,0]};
function clampPlace(f,pl){const d=DIR[f.dir],e=d[0]<0?pl[2]-2:d[0]>0?pl[0]+2:0,g=d[1]<0?pl[3]-2:d[1]>0?pl[1]+2:0;
  const tip=[d[0]?e:f.hole[0],d[1]?g:f.hole[1]];return{tip,d,at:(tip[0]-f.hole[0])*d[0]+(tip[1]-f.hole[1])*d[1]}}
function obstacles(s,L,side,pins){
  const o=[],h=s.h,add=(name,parts,i)=>o.push({name,parts,i});
  s.fix[side].forEach((f,i)=>{
    if(f.k==='bracket')add('L-bracket',[{r:[0,0,100,15],z:3.18-h},{r:[0,0,15,100],z:3.18-h}],i);
    else if(f.k==='screw')add(`Screw at X ${f.hole[0]}, Y ${f.hole[1]}`,[{c:f.hole,q:4.95,z:1.2}],i);
    else{const p=clampPlace(f,L.plate[side]),d=p.d,t=p.tip,b=[t[0]-d[0]*65,t[1]-d[1]*65],w=[Math.abs(d[1])*10,Math.abs(d[0])*10];
      add(`Clamp at X ${f.hole[0]}, Y ${f.hole[1]}`,[{r:[Math.min(t[0],b[0])-w[0],Math.min(t[1],b[1])-w[1],Math.max(t[0],b[0])+w[0],Math.max(t[1],b[1])+w[1]],z:1.5},{c:f.hole,q:4.95,z:2.7}],i)}});
  if(side===2&&s.align==='pins')pins.forEach(p=>add('Pin',[{c:[L.b1[0]+p.x,L.b1[1]+p.y],q:2,z:s.pin-p.bed-h}]));
  return o;
}
const dist=(p,x,y)=>p.c?Math.hypot(x-p.c[0],y-p.c[1])-p.q:Math.hypot(Math.max(p.r[0]-x,0,x-p.r[2]),Math.max(p.r[1]-y,0,y-p.r[3]));

function clearances(s,L,side,nc,shift,pins){
  const obs=obstacles(s,L,side,pins),b=side===1?L.b1:L.b2,P=nc.P,H=s.stick,Q=8;   // Q: radius of the collet nut
  for(const o of obs){o.min=1e9;o.at=0;o.over=1e9;o.overAt=0;o.nut=1e9}
  let zmin=1e9,zAt=0;
  for(const op of nc.ops){const r=nc.meta.tools[op.tool].dia/2;
    for(let i=op.from;i<op.to;i++){const s0=i===op.from?start(nc,i):[P[3*i-3],P[3*i-2],P[3*i-1]],x1=P[3*i],y1=P[3*i+1],z1=P[3*i+2];if(z1<zmin){zmin=z1;zAt=i}
      if(Math.min(s0[2],z1)>6)continue;
      const N=Math.max(1,Math.ceil(Math.hypot(x1-s0[0],y1-s0[1])/.5));
      for(let k=1;k<=N;k++){const u=k/N,x=s0[0]+(x1-s0[0])*u+shift[0]+b[0],y=s0[1]+(y1-s0[1])*u+shift[1]+b[1],z=N===1?Math.min(s0[2],z1):s0[2]+(z1-s0[2])*u;
        for(const o of obs)for(const p of o.parts){const d=dist(p,x,y);
          if(z<p.z){if(d-r<o.min){o.min=d-r;o.at=i}if(z+H<p.z&&d-Q<o.nut)o.nut=d-Q}
          else if(d<r&&z-p.z<o.over){o.over=z-p.z;o.overAt=i}}}}}
  return{obs,zmin,zAt};
}
function blobs(pl,test){   // connected areas, 4 neighbours
  const n=pl.nx*pl.ny,lab=new Int32Array(n),st=new Int32Array(n),out=[];let c=0;
  for(let s=0;s<n;s++){if(lab[s]||!test(s))continue;lab[s]=++c;let e=0,m=0,X=0,Y=0,i0=1e9,i1=0,j0=1e9,j1=0;st[e++]=s;
    while(e){const k=st[--e],i=k%pl.nx,j=(k-i)/pl.nx;m++;X+=i;Y+=j;i0=Math.min(i0,i);i1=Math.max(i1,i);j0=Math.min(j0,j);j1=Math.max(j1,j);
      if(i&&!lab[k-1]&&test(k-1)){lab[k-1]=c;st[e++]=k-1}if(i<pl.nx-1&&!lab[k+1]&&test(k+1)){lab[k+1]=c;st[e++]=k+1}
      if(j&&!lab[k-pl.nx]&&test(k-pl.nx)){lab[k-pl.nx]=c;st[e++]=k-pl.nx}if(j<pl.ny-1&&!lab[k+pl.nx]&&test(k+pl.nx)){lab[k+pl.nx]=c;st[e++]=k+pl.nx}}
    out.push({area:m*pl.C*pl.C,x:pl.x0+(X/m+.5)*pl.C,y:pl.y0+(Y/m+.5)*pl.C,w:(i1-i0+1)*pl.C,h:(j1-j0+1)*pl.C,seed:s})}
  return out;
}
function findPins(pl){let z=0;const h=pl.s.h,A=pl.A;
  return blobs(pl,k=>A[k]<-h-.5).filter(b=>Math.abs(b.w-b.h)<.5&&b.w>3.4&&b.w<4.8&&b.area/(b.w*b.h)>.68).map(b=>{const i=Math.round((b.x-pl.x0)/pl.C-.5),j=Math.round((b.y-pl.y0)/pl.C-.5);let d=0;
    for(let q=-6;q<=6;q++)for(let p=-6;p<=6;p++)d=Math.min(d,A[(j+q)*pl.nx+i+p]);return{x:+b.x.toFixed(2),y:+b.y.toFixed(2),bed:+(-d-h).toFixed(2)}})}

// ---- the whole job. nc = {1: parsed file or null, 2: parsed file or null}
function*simulate(s,nc){
  const L=layout(s),pl=new Plate(s),res={L,pl,snap:[],side:{},pins:[]},tot=[1,2].reduce((a,k)=>a+(nc[k]?nc[k].n:0),0);let done=0;
  for(const side of[1,2]){
    if(side===2){res.pins=s.pins==='auto'&&nc[1]?findPins(pl):s.pins!=='auto'&&s.pins?[-1,1].map(a=>({x:a*s.pins[0]+s.shift[1][0],y:s.pins[1]+s.shift[1][1],bed:4})):[];
      const p=res.pins,sum=p.length===2?p[0].x+p[1].x:0;if(s.align==='pins'&&p.length===2&&Math.abs(sum-2*s.shift[1][0])>.06)Object.assign(L,layout(s,sum))}
    const f=nc[side];if(!f)continue;const rem=new Float32Array(f.n),deep=new Float32Array(f.n),ops=[],STEP=15000;
    for(const op of f.ops){const t=f.meta.tools[op.tool],q={...op,t,time:0,air:0,vol:0,cutL:0,zmin:0,bite:0,biteAt:-1,rapid:0,rapidAt:-1};ops.push(q);pl.top=0;
      const cur=side===1?pl.A:pl.B,was=t.half>=40?cur.slice():null;
      for(let a=op.from;a<op.to;a+=STEP){const b=Math.min(op.to,a+STEP);res.snap.push({side,i:a,d:pl.save()});runMoves(pl,L,side,f,s.shift[side],a,b,rem,null,deep);done+=b-a;yield done/tot}
      q.step=pl.top;
      // a move cuts air when almost no metal goes over about 2 mm of path around it
      const hit=new Uint8Array(f.n);res.hit=res.hit||{};
      for(let i=op.from;i<op.to;){let j=i,l=0,v=0;const g=f.G[i];while(j<op.to&&f.G[j]===g&&(l<2||j===i)){l+=f.len[j];v+=rem[j];j++}
        for(let k=i;k<j;k++){hit[k-op.from]=v>.002*l+1e-4&&g?1:0}i=j}
      q.hit=hit.slice(0,op.to-op.from);
      if(was){q.edge=[];for(let k=0;k<cur.length;k++)if(cur[k]<was[k])q.edge.push(k,cur[k],was[k])}
      for(let i=op.from;i<op.to;i++){const dt=f.T[i]-(i?f.T[i-1]:0),v=rem[i],l=f.len[i],hit=q.hit[i-op.from];q.time+=dt;q.vol+=v;q.zmin=Math.min(q.zmin,f.P[3*i+2]);
        if(f.G[i]&&!hit)q.air+=dt;if(hit)q.cutL+=l;
        if(!f.G[i]&&v>.02){q.rapid++;if(q.rapidAt<0)q.rapidAt=i}
        if(deep[i]>.5+1.5*l&&q.biteAt<0){q.biteAt=i;q.bite=q.step}}}
    for(const q of ops)waste(s,L,pl,side,f,q,rem,res.snap.find(b=>b.side===side&&b.i===q.from).d);
    res.side[side]={ops,rem,time:f.T[f.n-1]};
  }
  res.end=pl.save();
  // width of a 45 degree chamfer left on the part, from the depth of the bevel at its edge
  for(const k of[1,2])if(res.side[k])for(const q of res.side[k].ops)if(q.edge){const c=k===1?pl.A:pl.B;const d=[];for(let i=0;i<q.edge.length;i+=3){const e=q.edge[i];if(Math.abs(c[e]-q.edge[i+1])<1e-6&&pl.thick(e)>pl.s.h*.3)d.push(-c[e])}
    d.sort((a,b)=>a-b);if(d.length>50)q.chamfer=d[Math.floor(d.length*.98)];delete q.edge}
  if(nc[2]||nc[1]){const b=blobs(pl,k=>pl.thick(k)>.03).filter(b=>b.area>1).sort((a,b)=>b.area-a.area);res.loose=b.slice(1);res.mass=0;let v=0;for(let k=0;k<pl.nx*pl.ny;k++)v+=pl.thick(k);res.vol=v*pl.C*pl.C}
  return res;
}

// ---- where the time goes in one operation, and what would shorten it
// why: 0 fast move, 1 cutting, 2 above the plate, 3 in the MDF under it, 4 metal gone before this operation, 5 metal this operation has already cut
function waste(s,L,pl,side,f,q,rem,d0){
  const t=q.t,r=t.half?.05:t.dia/2*.92,h=s.h,cur=d0[side-1],oth=d0[2-side],sh=s.shift[side],N=q.to-q.from,why=q.why=new Uint8Array(N),dt=i=>f.T[i]-(i?f.T[i-1]:0),Z=i=>f.P[3*i+2];
  const metal=(x,y,z)=>{x+=sh[0];y+=sh[1];if(side===2){x=mir(L,x);y+=L.off[1]}for(let a=-1;a<8;a++){const u=a<0?0:r,i=Math.floor((x+u*Math.cos(a*Math.PI/4)-pl.x0)/pl.C),j=Math.floor((y+u*Math.sin(a*Math.PI/4)-pl.y0)/pl.C);if(i<0||j<0||i>=pl.nx||j>=pl.ny)continue;const k=j*pl.nx+i;if(pl.solid[k]&&cur[k]>Math.max(z,-h-oth[k])+.02)return true}return false};
  q.by=[0,0,0,0,0,0];
  for(let i=q.from;i<q.to;i++){const z=Z(i),z0=i>q.from?Z(i-1):z;q.by[why[i-q.from]=!f.G[i]?0:q.hit[i-q.from]?1:Math.max(z,z0)>.02?2:z<-h-.02?3:metal(f.P[3*i],f.P[3*i+1],z)?5:4]+=dt(i)}
  q.air=q.by[2]+q.by[4]+q.by[5];
  // depth of one pass, from the levels where it cuts flat
  const lev=new Map();for(let i=q.from+1;i<q.to;i++)if(why[i-q.from]===1&&Math.abs(Z(i)-Z(i-1))<.001){const z=Math.round(Z(i)*20)/20;lev.set(z,(lev.get(z)||0)+dt(i))}
  const zs=[...lev].filter(e=>e[1]>q.time*.005).map(e=>e[0]).sort((a,b)=>b-a),st=zs.slice(1).map((z,i)=>zs[i]-z).sort((a,b)=>a-b);
  q.levels=zs.length;q.pass=st.length?st[st.length>>1]:0;
  // shapes: one piece of path between two travels above the plate. How deep does each go before it meets metal?
  q.shapes=[];let g=null;
  for(let i=q.from;i<q.to;i++){const far=i>q.from?Math.hypot(f.P[3*i]-f.P[3*i-3],f.P[3*i+1]-f.P[3*i-2]):0;if(!g||(!f.G[i]&&Z(i)>0&&far>.5))q.shapes.push(g={from:i,to:i,free:0,save:0,top:0});g.to=i+1;if(!g.top&&Z(i)<-.001)g.top=Z(i)}
  if(!t.half&&q.pass)for(const g of q.shapes){let i=g.from,save=0,zp=0;const full=t.dia*q.pass;
    while(i<g.to){let j=i,l=0,v=0,T=0,lo=Z(i);const top=Z(i);   // one level: down to one pass deeper than its start
      while(j<g.to&&Z(j)>Math.min(top,0)-q.pass*1.02){if(f.G[j]&&Z(j)<0){l+=f.len[j];v+=rem[j]}if(Z(j)<lo)lo=Z(j);T+=dt(j);j++}
      if(j===i)j++;
      if(l>1&&v>full*l*.06)break;save+=T;if(l>0)zp=Math.min(zp,lo);i=j}
    if(i>=g.to){g.empty=true;g.save=save}else if(g.top>-1.6*q.pass&&zp<-2*q.pass+.01){g.free=-zp;g.save=save}}
}
// things to change in Studio, with the time each one saves. They overlap a little, so they do not simply add up
function tips(nc,res){const out=[],n=(v,d=1)=>String(+v.toFixed(d));
  for(const side of[1,2])if(res.side[side])for(const q of res.side[side].ops){const add=(save,title,text,at)=>{if(save>=45)out.push({side,op:q,save,title,text,at})},nm=`T${q.tool} ${q.name}`;
    const S=q.shapes.filter(g=>g.free),sv=S.reduce((a,g)=>a+g.save,0),E=q.shapes.filter(g=>g.empty),f=nc[side];
    if(S.length){const z=Math.floor(Math.min(...S.map(g=>g.free))*10)/10,rest=q.shapes.length-S.length-E.length;
      add(sv,'Start deeper',`${nm}: ${rest?`${S.length} of its ${q.shapes.length} shapes start`:'it starts'} where the metal is already gone, down to ${n(z)} mm. `+(rest?`Give those shapes their own toolpath with a start depth of ${n(z)} mm. The other ${rest} still have metal at the top: leave them as they are.`:`Set its start depth to ${n(z)} mm.`),S[0].from)}
    const ev=E.reduce((a,g)=>a+g.save,0);if(E.length){let z=0;for(const g of E)for(let i=g.from;i<g.to;i++)z=Math.min(z,f.P[3*i+2]);const twice=E.reduce((a,g)=>{for(let i=g.from;i<g.to;i++)if(q.why[i-q.from]===5)a+=f.T[i]-(i?f.T[i-1]:0);return a},0)>ev/2;
      add(ev,twice?'Turn off the second pass':'Remove paths that cut nothing',twice?`${nm}: it does the level at ${n(-z)} mm a second time and removes nothing. It is a finishing pass: turn it off if the surface is good enough without it.`:`${nm}: ${E.length} of its ${q.shapes.length} pieces of path never touch metal.`,E[0].from)}
    const left=q.time-sv-ev;
    if(!q.t.half&&q.levels>=4&&q.pass<q.t.dia*.2)add(left*(1-Math.ceil(q.levels/2)/q.levels),'Cut deeper passes',`${nm}: it goes down ${n(q.pass,2)} mm at a time, in ${q.levels} levels. With ${n(q.pass*2,2)} mm it needs half as many. Harder on the cutter: try it on scrap first.`);
    let a=0,at=-1,best=0,run=0,ra=0;const sk=q.shapes.filter(g=>g.empty),skip=i=>sk.some(g=>i>=g.from&&i<g.to);
    for(let i=q.from;i<q.to;i++){const w=skip(i)?0:q.why[i-q.from],d=f.T[i]-(i?f.T[i-1]:0);if(w===5){a+=d;if(!run)ra=i;run+=d;if(run>best){best=run;at=ra}}else run=0}
    add(a,'Avoid going over the same place',`${nm}: some passes run where it has just cut, often beside a wall that was cut first. A larger stepover in Studio gives fewer of them.`,at);
    add(q.by[2],'Come down closer to the plate',`${nm}: slow moves above the plate. Lower the height where the slow approach begins.`,(i=>i<0?undefined:q.from+i)(q.why.indexOf(2)))}
  return out.sort((a,b)=>b.save-a.save)}

function check(s,nc,res){
  const A=[],L=res.L,add=(lv,side,title,text,at)=>A.push({lv,side,title,text,at}),n=(v,d=2)=>String(+v.toFixed(d)),mm=v=>n(v,1)+' mm';
  res.clear={};
  for(const side of[1,2]){const f=nc[side];if(!f)continue;const R=res.side[side],sh=s.shift[side];
    for(const w of f.warn)add(1,side,'Something in the file is unclear',w);
    const st=f.meta.stock;if(st&&(Math.abs(st[2]-s.h)>.05))add(2,side,'The plate thickness does not match',`Studio was set to ${n(st[2])} mm thick, and the plate here is ${n(s.h)} mm.`);
    if(st&&(Math.abs(Math.max(st[0],st[1])-Math.max(s.w,s.l))>.5||Math.abs(Math.min(st[0],st[1])-Math.min(s.w,s.l))>.5))add(1,side,'The plate size does not match',`Studio was set to ${n(st[0])} × ${n(st[1])} mm, and the plate here is ${n(s.w)} × ${n(s.l)} mm. It matters only if the part no longer fits.`);
    if(f.meta.machine&&!/Z1/.test(f.meta.machine))add(1,side,'The file is for another machine',`It was made for the ${f.meta.machine}.`);
    const c=res.clear[side]=clearances(s,L,side,f,sh,res.pins);
    for(const o of c.obs){
      if(o.min<0)add(2,side,'The cutter hits the '+low(o.name),`It goes ${mm(-o.min)} into it.`,o.at);
      else if(o.nut<0)add(2,side,'The collet nut hits the '+low(o.name),`The cutter goes too deep beside it for ${n(s.stick)} mm of cutter out of the collet.`,o.at);
      else if(o.min<1)add(1,side,'The cutter passes close to the '+low(o.name),`${n(o.min)} mm between them.`,o.at);
      if(o.over<1&&o.min>=0)add(1,side,'The cutter passes just over the '+low(o.name),`${n(o.over)} mm above it.`,o.overAt)}
    const deep=-c.zmin-s.h;
    if(deep>5.5)add(2,side,'The cutter reaches the metal bed',`It goes ${mm(deep)} below the plate, and the MDF is 6 mm thick.`,c.zAt);
    if(-c.zmin>s.stick)add(2,side,'The collet nut touches the plate',`The cut is ${mm(-c.zmin)} deep with ${n(s.stick)} mm of cutter out.`,c.zAt);
    for(const o of R.ops){const nm=`T${o.tool} ${o.name}`;
      if(o.rapid)add(2,side,'A fast move goes through metal',`${nm}: ${o.rapid} time${o.rapid>1?'s':''}.`,o.rapidAt);
      if(o.t.flute&&-o.zmin>o.t.flute+.01)add(1,side,'The cut is deeper than the cutting edge',`${nm}: ${mm(-o.zmin)} deep, with ${mm(o.t.flute)} of cutting edge.`);
      if(o.biteAt>=0)add(2,side,'The cutter bites too deep',`${nm}: up to ${mm(o.bite)} of metal in one pass.`,o.biteAt);
      if(o.vol<.01)add(1,side,'An operation cuts nothing',`${nm} never touches the plate.`,o.from)}
    // cuts that run past the edge of the plate, or into the hole in it
    {const p=L.plate[side],b=side===1?L.b1:L.b2,v=s.void,q=v&&(side===1?[CORNER+v[0],CORNER+v[1],CORNER+v[2],CORNER+v[3]]:[L.M+s.o1[0]-v[2],CORNER+v[1],L.M+s.o1[0]-v[0],CORNER+v[3]]);let far=.05,at=-1,hole=-1;
      for(const o of R.ops){const rad=o.t.half?0:o.t.dia/2;for(let i=o.from;i<o.to;i++){if(!f.G[i]||!o.hit[i-o.from]||f.P[3*i+2]>-.05)continue;const x=f.P[3*i]+b[0]+sh[0],y=f.P[3*i+1]+b[1]+sh[1];
        const d=Math.max(p[0]-x,x-p[2],p[1]-y,y-p[3])+rad;if(d>far){far=d;at=i}
        if(q&&hole<0&&Math.hypot(Math.max(q[0]-x,0,x-q[2]),Math.max(q[1]-y,0,y-q[3]))<rad-.05)hole=i}}
      if(at>=0)add(1,side,'The cut runs off the edge of the plate',`By ${mm(far)}. Part of the piece may be missing.`,at);
      if(hole>=0)add(1,side,'The cut runs into the hole in the plate','Part of the piece may be missing.',hole)}
    // what holds the plate
    const pb=L.plate[side],fx=s.fix[side].filter(q=>q.k!=='bracket');
    for(const q of s.fix[side]){if(q.k==='clamp'){const p=clampPlace(q,pb);if(p.at<9.4||p.at>55.6)add(2,side,'A clamp cannot reach the plate',`The one at X ${q.hole[0]}, Y ${q.hole[1]}: its screw would sit ${mm(p.at)} from the tip, and the slot goes from 9.5 to 55.5 mm.`)}
      if(q.k==='screw'||q.k==='clamp'){const g=room(s,L,side,q.hole);if(g<0)add(2,side,'A screw does not go in',`The plate covers the hole at X ${q.hole[0]}, Y ${q.hole[1]}.`);
        else if(g<.8)add(1,side,'A screw may not go in',`Only ${n(g)} mm between the screw at X ${q.hole[0]}, Y ${q.hole[1]} and the plate.`+(side===2?' After the flip, the edge moves by any error in the width of the plate.':''))}}
    if(fx.length<3)add(1,side,fx.length?`Only ${fx.length} clamp${fx.length>1?'s hold':' holds'} the plate`:'Nothing holds the plate','Add thin double-sided tape under the whole plate, or one more clamp.');
  }
  if(nc[1]&&nc[2]){
    if(s.align==='pins'){const p=res.pins;if(p.length<2)add(2,2,'No pair of pin holes was found','Side 1 must drill two 4 mm holes through the plate and into the MDF.');
      else{if(p.length===2&&Math.abs(p[0].y-p[1].y)>.06)add(2,2,'The plate will not go back on the pins','The two holes must have the same Y.');
        const up=s.pin-p[0].bed-s.h;if(up>.05)add(1,2,'The pins stand above the plate',`By ${mm(up)}. Pins of ${n(s.h+p[0].bed)} mm at most stay below it, or pull them out once the plate is clamped.`)}}
    const e=[L.off[0]-s.shift[2][0]-s.shift[1][0],L.off[1]+s.shift[2][1]-s.shift[1][1]];
    if(Math.hypot(...e)>.02)add(2,2,'The two sides are not lined up',`Side 2 is cut ${n(Math.abs(e[0]))} mm off in X and ${n(Math.abs(e[1]))} mm off in Y.`);
  }
  if(res.loose&&res.loose.length){const b=res.loose[0];add(1,nc[2]?2:1,res.loose.length>1?`${res.loose.length} pieces come loose`:'A piece comes loose',`Nothing holds ${res.loose.length>1?'them':'it'} at the end. The largest is ${n(b.w,0)} × ${n(b.h,0)} mm. Add tabs, unless tape holds it.`)}
  return A.sort((a,b)=>b.lv-a.lv||a.side-b.side);
}
const low=t=>t[0]==='L'?t:t[0].toLowerCase()+t.slice(1);
// free space between a 5 mm screw in this hole and the plate; negative when the plate covers it
function room(s,L,side,h){const p=L.plate[side],inside=h[0]>p[0]&&h[0]<p[2]&&h[1]>p[1]&&h[1]<p[3];
  if(!inside)return Math.hypot(Math.max(p[0]-h[0],0,h[0]-p[2]),Math.max(p[1]-h[1],0,h[1]-p[3]))-2.5;
  const v=s.void;if(!v)return-1;const b=side===1?[CORNER+v[0],CORNER+v[1],CORNER+v[2],CORNER+v[3]]:[L.M+s.o1[0]-v[2],CORNER+v[1],L.M+s.o1[0]-v[0],CORNER+v[3]];
  return Math.min(h[0]-b[0],b[2]-h[0],h[1]-b[1],b[3]-h[1])-2.5}

// the same file, moved by dx, dy
function shifted(text,dx,dy){return text.split('\n').map(l=>l[0]===';'||/G(28|53|91)\b/.test(l)?l:l.replace(/([XY])(-?\d*\.?\d+)/g,(m,k,v)=>k+String(+(+v+(k==='X'?dx:dy)).toFixed(3)))).join('\n')}

root.CNC={CORNER,HOLES,DIR,parse,start,layout,mir,Plate,runMoves,simulate,check,clampPlace,shifted,room,blobs,tips};
})(typeof window==='undefined'?globalThis:window);
