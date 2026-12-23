{
const $=i=>document.getElementById(i),stage=$('stage'),esc=t=>String(t).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const clamp=(x,y,dir)=>({k:'clamp',hole:[x,y],dir}),screw=(x,y)=>({k:'screw',hole:[x,y]}),bracket=()=>({k:'bracket'});
const std=()=>({1:[bracket(),clamp(34,159,'-y'),clamp(125,80,'-x'),screw(12,45)],2:[clamp(34,159,'-y'),clamp(125,80,'-x')]});
// the plates at hand. void: the hole in the plate, from its front left corner on side 1
const STOCK={
  p100:{name:'Makera plate 100 × 100 × 5 mm',w:100,l:100,h:5,o1:[50,50],o2:[50,50],fix:std},
  p72:{name:'Plate 100 × 100 × 5 mm with the clamp hole',w:100,l:100,h:5,void:[1.65,26.2,28,97.5],o1:[64,50],o2:[64,50],fix:()=>({1:[bracket(),clamp(34,159,'-y'),clamp(125,80,'-x'),screw(40,90)],2:[clamp(125,159,'-y'),clamp(34,80,'+x')]})},
  p97:{name:'Plate 97 × 100 × 5 mm',w:97,l:100,h:5,o1:[48.5,50],o2:[48.5,50],fix:std},
  own:{name:'Another plate',w:100,l:100,h:5,o1:[50,50],o2:[50,50],fix:std}};
const fresh=k=>{const p=STOCK[k];return{stock:k,w:p.w,l:p.l,h:p.h,void:p.void,o1:[...p.o1],o2:[...p.o2],align:'pins',pins:'auto',pin:9,stick:20,shift:{1:[0,0],2:[0,0]},fix:p.fix()}};
const good=s=>s&&STOCK[s.stock]&&s.fix&&s.fix[1]&&s.fix[2]&&s.shift&&[s.w,s.l,s.h,s.pin,s.stick,...s.o1,...s.o2].every(Number.isFinite);
const KEY='z1-checker';
const WHY={2:'Slow move above the plate',4:'Metal already gone',5:'Already cut in this operation'};
const num=(v,d=2)=>String(+(+v).toFixed(d)),fmt=s=>{const m=Math.round(s/60);return m<1?'under 1 min':m<60?m+' min':Math.floor(m/60)+' h '+String(m%60).padStart(2,'0')};

const boot=()=>{
  let s=null;try{s=JSON.parse(localStorage.getItem(KEY))}catch(e){}
if(!good(s))s=fresh('p100');
  const nc={1:null,2:null},name={1:'',2:''};let res=null,alerts=[],side=2,t=0,playing=false,at=0,busy=0,sel=null,tips=[],pathKey='';
  let r;try{r=new THREE.WebGLRenderer({antialias:true,alpha:true})}catch(e){$('msg').textContent='The 3D view could not start: this browser does not show WebGL.';return}
  r.outputEncoding=THREE.sRGBEncoding;r.toneMapping=THREE.ACESFilmicToneMapping;r.toneMappingExposure=1.15;r.setPixelRatio(Math.min(devicePixelRatio,2));stage.prepend(r.domElement);
  r.domElement.setAttribute('role','img');r.domElement.setAttribute('aria-label','The plate on the bed of the Z1');
  const scene=new THREE.Scene(),cam=new THREE.PerspectiveCamera(32,1,1,3000),ctl=new THREE.OrbitControls(cam,r.domElement);ctl.minDistance=30;ctl.maxDistance=900;
  const metal=makeMetal(r,scene);metal.setJob('none',null);const W=makeScene({metal,scene});
  let queued=0;const draw=()=>{if(!queued){queued=1;requestAnimationFrame(()=>{queued=0;metal.light(cam);r.render(scene,cam)})}};
  const target=()=>{const L=CNC.layout(s),b=L.plate[side];return new THREE.Vector3((b[0]+b[2])/2,s.h,-(b[1]+b[3])/2)};
  const view=k=>{const a=stage.clientWidth/stage.clientHeight,d=290/Math.min(1,a*.95),c=target();ctl.target.copy(c);cam.position.copy(c).add(new THREE.Vector3(...{q:[-.45,1,.95],t:[0,1,.0001],s:[0,.12,1]}[k]).setLength(d));ctl.update();draw()};
  const size=()=>{const w=stage.clientWidth,h=stage.clientHeight;if(!w||!h)return;r.setSize(w,h);cam.aspect=w/h;cam.updateProjectionMatrix();draw()};
  ctl.addEventListener('change',draw);

  // ---- run the whole check; a newer request replaces the one in progress
  const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(s))}catch(e){}};
  const again=async(keep)=>{
    save();const me=++busy;stop();$('spot').textContent='';const old=[side,t],ended=!res||!nc[side]||t>=nc[side].T[nc[side].n-1]-1e-6;
    const L=CNC.layout(s);W.setHold(s,L,null);
    if(!nc[1]&&!nc[2]){res=null;alerts=[];const pl=new CNC.Plate(s);W.setPlate(s,pl);W.paint();side=1;W.pose(L,s,1);W.tool.visible=false;W.setPath();pathKey='';$('msg').textContent='';$('now').textContent='Drop a .nc file here';$('bar').hidden=true;panel();draw();return}
    const g=CNC.simulate(s,nc);let q,last=performance.now();
    while(!(q=g.next()).done){if(performance.now()-last>40){$('msg').textContent='Checking… '+Math.round(q.value*100)+' %';await new Promise(f=>setTimeout(f));if(me!==busy)return;last=performance.now()}}
    res=q.value;alerts=CNC.check(s,nc,res);$('msg').textContent='';$('bar').hidden=false;
    const bad={1:new Set(),2:new Set()};for(const k of[1,2])if(res.clear[k])for(const o of res.clear[k].obs)if(o.i!==undefined&&(o.min<0||o.nut<0))bad[k].add(o.i);
    W.setPlate(s,res.pl);W.setHold(s,res.L,res,bad);pathKey='';
    if(!nc[side])side=nc[2]?2:1;const end=nc[side].T[nc[side].n-1];strip();t=keep&&!ended&&side===old[0]?Math.min(old[1],end):end;seek(t);panel();
  };

  // ---- playback
  // the whole file as a strip: blue where it cuts, orange where it cuts nothing
  let gaps=[];
  const strip=()=>{const c=$('strip'),w=c.width=Math.max(1,c.clientWidth*devicePixelRatio|0),g=c.getContext('2d');gaps=[];if(!res||!res.side[side])return;
    const f=nc[side],end=f.T[f.n-1],b=[new Float32Array(w),new Float32Array(w)];let run=null;
    for(const o of res.side[side].ops)for(let i=o.from;i<o.to;i++){const y=o.why[i-o.from],t0=i?f.T[i-1]:0,t1=f.T[i],lost=y===2||y>3;
      if(lost){if(!run)gaps.push(run={i,t:t0,d:0});run.d+=t1-t0}else if(y)run=null;
      if(y===0||y===3)continue;for(let x=t0/end*w|0,x1=Math.min(w-1,t1/end*w|0);x<=x1;x++)b[lost?1:0][x]+=Math.min(t1,(x+1)/w*end)-Math.max(t0,x/w*end)}
    gaps=gaps.filter(q=>q.d>=5);
    for(let x=0;x<w;x++){const n=b[0][x]+b[1][x];if(n){g.fillStyle=b[1][x]>n/2?'#ff6a2b':'#4da3ff';g.fillRect(x,0,1,c.height)}}$('gap').disabled=!gaps.length};
  const idx=(f,v)=>{let a=0,b=f.n-1;while(a<b){const m=a+b>>1;if(f.T[m]<v)a=m+1;else b=m}return a};
  const from=(f,i)=>{const o=opAt(f,i);return i===o.from?CNC.start(f,i):[f.P[3*i-3],f.P[3*i-2],f.P[3*i-1]]};
  const opAt=(f,i)=>f.ops.find(o=>i<o.to)||f.ops[f.ops.length-1];
  const tip=()=>{const f=nc[side],i=idx(f,t),a=from(f,i),d=f.T[i]-(i?f.T[i-1]:0),u=d>0?Math.min(1,Math.max(0,(t-(i?f.T[i-1]:0))/d)):1;return{i,p:[0,1,2].map(k=>a[k]+(f.P[3*i+k]-a[k])*u)}};
  const cutTo=(i0,first,q)=>{const f=nc[side],sh=s.shift[side];if(q.i>i0)CNC.runMoves(res.pl,res.L,side,f,sh,i0,q.i,null,first);
    const o=opAt(f,q.i),a=q.i===i0&&first?first:from(f,q.i),S=side===2,x=v=>S?CNC.mir(res.L,v+sh[0]):v+sh[0],y=v=>v+sh[1]+(S?res.L.off[1]:0);
    res.pl.lim=1e9;res.pl.cut(side,f.meta.tools[o.tool],x(a[0]),y(a[1]),a[2],x(q.p[0]),y(q.p[1]),q.p[2])};
  let head=null;   // where the plate on screen has been cut to
  const seek=v=>{if(!res||!res.side[side])return;const f=nc[side];t=Math.max(0,Math.min(f.T[f.n-1],v));const q=tip();
    if(t>=f.T[f.n-1]-1e-6&&side===(nc[2]?2:1))res.pl.load(res.end);
    else{let b=null;for(const k of res.snap)if(k.side===side&&k.i<=q.i)b=k;res.pl.load(b.d);cutTo(b.i,null,q)}
    head=q;show()};
  const tick=now=>{if(!playing)return;const f=nc[side],dt=Math.min(.06,(now-at)/1000);at=now;t=Math.min(f.T[f.n-1],t+dt*$('speed').value);const q=tip();cutTo(head.i,head.p,q);head=q;if(t>=f.T[f.n-1])playing=false;show();if(playing)requestAnimationFrame(tick)};
  const stop=()=>{playing=false;$('play').textContent='Play'};
  const show=()=>{const f=nc[side],q=head,o=res.side[side].ops[f.ops.indexOf(opAt(f,q.i))],b=side===1?res.L.b1:res.L.b2,sh=s.shift[side],end=t>=f.T[f.n-1]-1e-6;
    W.paint();W.pose(res.L,s,side);W.setTool(o.t,s);W.moveTool(q.p[0]+b[0]+sh[0],q.p[1]+b[1]+sh[1],q.p[2],s);W.tool.visible=!end;
    const on=$('hd').checked;W.board.visible=on;if(!on){W.hold[1].visible=W.hold[2].visible=false}
    const key=$('tp').checked?side+':'+o.from+':'+busy:'';if(key!==pathKey){pathKey=key;W.setPath(f,key&&o,[b[0]+sh[0],b[1]+sh[1]],s)}
    const i=q.i,why=opAt(f,i)&&o.why[i-o.from],lost=!end&&(why===2||why>3);$('now').className=lost?'air':'';
    $('now').textContent=end?`Side ${side}, finished`:`Side ${side}: T${o.tool} ${o.name}, line ${f.line[q.i]}, Z ${num(q.p[2])}${lost?'. '+WHY[why]:''}`;
    $('prog').value=t/f.T[f.n-1]*1000;$('play').textContent=playing?'Pause':end?'Replay':'Play';
    for(const k of[1,2]){$('s'+k).setAttribute('aria-pressed',side===k);$('s'+k).disabled=!nc[k]}
    document.querySelectorAll('#ops li[data-k]').forEach(li=>li.toggleAttribute('aria-current',!end&&li.dataset.k===side+':'+o.from));draw()};
  const go=(k,v)=>{if(!nc[k])return;if(!res||!res.side[k])return;const was=side;$('spot').textContent='';stop();side=k;if(was!==k)strip();seek(v);if(was!==k)ctl.target.copy(target()),ctl.update()};

  // ---- panel
  const panel=()=>{
    for(const k of[1,2])$('n'+k).textContent=name[k]||'Choose a file';
    const n2=alerts.filter(a=>a.lv===2).length,n1=alerts.length-n2,V=$('verdict');V.hidden=!res;
    V.dataset.l=n2?2:n1?1:0;V.textContent=n2?`Do not cut yet: ${n2} problem${n2>1?'s':''}`:n1?`No collision found, ${n1} thing${n1>1?'s':''} to check`:'No problem found';
    $('list').innerHTML=alerts.map((a,i)=>`<li data-l="${a.lv}"><button data-i="${i}"><b>${esc(a.title)}</b><span>Side ${a.side}. ${esc(a.text)}${a.at!==undefined?` Line ${nc[a.side].line[a.at]}, tap to see it.`:''}</span></button></li>`).join('');
    let air=0,all=0;
    $('ops').innerHTML=!res?'':[1,2].filter(k=>nc[k]).map(k=>{const R=res.side[k];all+=R.time;
      return`<li class="h">Side ${k}: about ${fmt(R.time)}</li>`+R.ops.map(o=>{air+=o.air;const a=o.time?o.air/o.time*100:0;
        return`<li data-k="${k}:${o.from}"><button data-s="${k}" data-t="${o.from?nc[k].T[o.from-1]:0}"><b><span style="font-size:16px;color:inherit;font-weight:500">T${o.tool} ${esc(o.name)}</span>${fmt(o.time)}</b><i><u style="width:${a}%"></u></i><span>${a>=1?`${Math.round(a)} % without cutting the plate. `:''}Down to ${num(-o.zmin)} mm deep${o.chamfer&&o.chamfer>.03?`, chamfer about ${num(o.chamfer,1)} mm`:''}. At 120 % feed: ${fmt(o.time/1.2)}.</span></button></li>`}).join('')}).join('');
    $('lost').hidden=!res;tips=res?CNC.tips(nc,res).filter(q=>q.save>=60):[];
    if(res){const by=[0,0,0,0,0,0];for(const k of[1,2])if(res.side[k])for(const o of res.side[k].ops)o.by.forEach((v,i)=>by[i]+=v);
      $('sum').textContent=`${fmt(air)} of ${fmt(all)} go by without cutting: ${fmt(by[5])} where the same operation has just cut, ${fmt(by[4])} where the metal was already gone, ${fmt(by[2])} in slow moves above the plate.`}
    $('tips').innerHTML=tips.map((q,i)=>`<li><button data-p="${i}"><b>${esc(q.title)}<u>${fmt(q.save)}</u></b><span>Side ${q.side}. ${esc(q.text)}</span></button></li>`).join('');
    $('leg').textContent=res?'Blue: cutting. Orange: moving without cutting. Grey: fast moves, and cuts into the MDF.':'The operations show here once a file is open.';
    for(const k of['w','l','h','pin','stick'])$(k).value=num(s[k]);$('stock').value=s.stock;$('align').value=s.align;$('pin').disabled=s.align!=='pins';
    const hs=(v,side)=>CNC.HOLES.map((h,i)=>`<option value="${i}"${h[0]===v[0]&&h[1]===v[1]?' selected':''}>X ${h[0]}, Y ${h[1]}</option>`).join('');
    $('sides').innerHTML=[1,2].map(k=>`<h2>Setup, side ${k}</h2><div class="two">${['X','Y'].map((a,i)=>`<label>Origin offset ${a}<input id="o${k}${i}" data-o="${k}${i}" type="text" inputmode="decimal" value="${num(s['o'+k][i])}"></label>`).join('')}</div><h3>What holds the plate</h3>`+
      s.fix[k].map((f,i)=>f.k==='bracket'?`<div class="fx one"><span>L-bracket</span><button data-x="${k}${i}" aria-label="Remove the L-bracket">×</button></div>`:
        `<div class="fx"><select id="k${k}${i}" data-f="${k}${i}k" aria-label="Type">${f.k==='screw'?'<option value="screw">Edge screw</option>':[['-y','Back clamp'],['-x','Right clamp'],['+x','Left clamp'],['+y','Front clamp']].map(([v,n])=>`<option value="${v}"${f.dir===v?' selected':''}>${n}</option>`).join('')}</select><select id="h${k}${i}" data-f="${k}${i}h" aria-label="Hole in the bed">${hs(f.hole)}</select><button data-x="${k}${i}" aria-label="Remove">×</button></div>`).join('')+
      `<div class="three"><button data-a="${k}c">+ Clamp</button><button data-a="${k}s">+ Screw</button><button data-a="${k}b"${s.fix[k].some(f=>f.k==='bracket')?' disabled':''}>+ Bracket</button></div>`).join('')+'<p style="margin-top:8px">Holes are counted from the front left corner of the MDF bed.</p>';
    $('shift').innerHTML=[1,2].map(k=>`<div class="three"><label>Side ${k}, X<input id="d${k}0" data-d="${k}0" type="text" inputmode="decimal" value="${num(s.shift[k][0],3)}"></label><label>Side ${k}, Y<input id="d${k}1" data-d="${k}1" type="text" inputmode="decimal" value="${num(s.shift[k][1],3)}"></label><button data-save="${k}" style="align-self:end" ${nc[k]&&saver?'':'disabled'}>Save .nc</button></div>`).join('');
  };
  const val=(e,o,a,b)=>{const v=parseFloat(String(e.value).replace(',','.'));return Number.isFinite(v)?Math.min(b,Math.max(a,v)):o};
  $('stock').innerHTML=Object.entries(STOCK).map(([k,p])=>`<option value="${k}">${p.name}</option>`).join('');
  $('stock').onchange=e=>{const k=s;s=fresh(e.target.value);s.pin=k.pin;s.stick=k.stick;again().then(()=>view('q'))};
  for(const [k,a,b] of[['w',5,206],['l',5,206],['h',.2,40],['pin',2,40],['stick',5,40]])$(k).onchange=e=>{const v=val(e.target,s[k],a,b);if(v===s[k]){panel();return}
    s[k]=v;if('wlh'.includes(k)){s.stock='own';if(k!=='h'){const i=k==='w'?0:1;s.o1[i]=s.o2[i]=v/2;s.void=undefined}}again(1)};
  $('align').onchange=e=>{s.align=e.target.value;again(1)};
  document.querySelector('aside').addEventListener('change',e=>{const d=e.target.dataset;
    if(d.o){s['o'+d.o[0]][+d.o[1]]=val(e.target,s['o'+d.o[0]][+d.o[1]],-50,250);again(1)}
    if(d.d){s.shift[d.d[0]][+d.d[1]]=val(e.target,0,-150,150);again(1)}
    if(d.f){const f=s.fix[d.f[0]][+d.f.slice(1,-1)];if(d.f.slice(-1)==='h')f.hole=[...CNC.HOLES[+e.target.value]];else if(f.k==='clamp')f.dir=e.target.value;again(1)}});
  document.querySelector('aside').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;
    if(d.x){s.fix[d.x[0]].splice(+d.x.slice(1),1);again(1)}
    if(d.a){s.fix[d.a[0]].push(d.a[1]==='c'?clamp(80,159,'-y'):d.a[1]==='s'?screw(12,45):bracket());again(1)}
    if(d.t!==undefined)go(+d.s,+d.t+.001);
    if(d.i!==undefined){const a=alerts[d.i];if(a.at!==undefined){go(a.side,nc[a.side].T[a.at]);ctl.target.copy(W.tool.getWorldPosition(new THREE.Vector3()));ctl.update();draw()}else if(nc[a.side])go(a.side,a.side===side?t:nc[a.side].T[nc[a.side].n-1])}
    if(d.p!==undefined){const q=tips[d.p];$('tp').checked=true;const i=q.at===undefined||q.at<0?q.op.from:q.at;go(q.side,(i?nc[q.side].T[i-1]:0)+.01)}
    if(d.save){const k=+d.save,sh=s.shift[k];$('said').textContent='Preparing the file…';
      saver(name[k].replace(/(\.\w+)?$/,'')+'_moved.nc',CNC.shifted(nc[k].lines,sh[0],sh[1])).then(()=>{$('said').textContent=`Saved. Side ${k} is moved by X ${num(sh[0],3)}, Y ${num(sh[1],3)}.`}).catch(x=>{$('said').textContent=x&&x.code==='declined'?'':'The file could not be saved. Try again.'})}});
  let saver=null;
  saver=async(n,t)=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([t]));a.download=n;a.click()};

  // ---- files
  const open=(k,n,text)=>{try{nc[k]=CNC.parse(text);name[k]=n;return true}catch(e){nc[k]=null;name[k]=n+': '+e.message;return false}};
  const take=async(files,k)=>{const l=[...files];if(!l.length)return;
    if(l.length>1){l.sort((a,b)=>/bottom|side.?2|face.?2/i.test(a.name)-/bottom|side.?2|face.?2/i.test(b.name));open(1,l[0].name,await l[0].text());open(2,l[1].name,await l[1].text());side=2}
    else{k=k||(/bottom|side.?2|face.?2/i.test(l[0].name)?2:1);open(k,l[0].name,await l[0].text());side=k}
    res=null;again().then(()=>nc[side]&&view('q'))};
  for(const k of[1,2]){$('i'+k).onchange=e=>{take(e.target.files,k);e.target.value=''};const f=$('f'+k);f.ondragover=e=>{e.preventDefault();f.classList.add('over')};f.ondragleave=()=>f.classList.remove('over');f.ondrop=e=>{e.preventDefault();e.stopPropagation();f.classList.remove('over');take(e.dataTransfer.files,k)}}
  addEventListener('dragover',e=>e.preventDefault());addEventListener('drop',e=>{e.preventDefault();if(e.dataTransfer)take(e.dataTransfer.files)});
  $('clr').onclick=()=>{nc[1]=nc[2]=null;name[1]=name[2]='';again()};
  $('play').onclick=()=>{if(!res)return;if(playing){stop();show();return}const f=nc[side];if(t>=f.T[f.n-1]-1e-6)seek(0);playing=true;at=performance.now();requestAnimationFrame(tick)};
  $('prog').oninput=e=>{if(!res)return;stop();const f=nc[side];seek(e.target.value/1000*f.T[f.n-1])};
  for(const k of[1,2])$('s'+k).onclick=()=>{go(k,nc[k].T[nc[k].n-1])};
  for(const k of['q','t','s'])$('v-'+k).onclick=()=>view(k);
  $('gap').onclick=()=>{const q=gaps.find(q=>q.t>t+.5)||gaps[0];if(q){$('tp').checked=true;go(side,q.t+.02)}};
  $('tp').onchange=$('hd').onchange=()=>{if(res&&head)show()};

  // ---- point at the plate to read its thickness
  const ray=new THREE.Raycaster(),mv=new THREE.Matrix4();let down=null;
  const spot=e=>{if(!res)return;const b=r.domElement.getBoundingClientRect();ray.setFromCamera(new THREE.Vector2((e.clientX-b.left)/b.width*2-1,1-(e.clientY-b.top)/b.height*2),cam);
    W.plate.updateWorldMatrix(true,false);const q=ray.ray.clone().applyMatrix4(mv.copy(W.plate.matrixWorld).invert()),pl=res.pl,H=s.h/2;$('spot').textContent='';if(Math.abs(q.direction.z)<1e-3)return;
    const u0=(Math.sign(-q.direction.z)*-H-q.origin.z)/q.direction.z,u1=(Math.sign(-q.direction.z)*H-q.origin.z)/q.direction.z,N=60;
    for(let n=0;n<=N;n++){const u=u0+(u1-u0)*n/N,x=q.origin.x+q.direction.x*u,y=q.origin.y+q.direction.y*u,z=q.origin.z+q.direction.z*u,i=Math.floor((x-pl.x0)/pl.C),j=Math.floor((y-pl.y0)/pl.C);if(i<0||j<0||i>=pl.nx||j>=pl.ny)continue;const k=j*pl.nx+i;
      if(pl.thick(k)<.02||z>H+pl.A[k]+.05||z<-H-pl.B[k]-.05)continue;
      const w=side===2?CNC.mir(res.L,x):x;$('spot').textContent=`X ${num(w,1)}, Y ${num(side===2?y-res.L.off[1]:y,1)}: ${num(pl.thick(k))} mm thick, cut ${num(-(side===1?pl.A:pl.B)[k])} mm deep on this side`;return}};
  r.domElement.addEventListener('pointerdown',e=>{down=[e.clientX,e.clientY]});r.domElement.addEventListener('pointerup',e=>{if(down&&Math.hypot(e.clientX-down[0],e.clientY-down[1])<5)spot(e)});

  const ro=new ResizeObserver(()=>{size();strip()});ro.observe(stage);size();again();view('q');
};
if(!window.THREE||!THREE.OrbitControls||!window.CNC||!window.makeScene||!window.makeMetal)$('msg').textContent='The page could not load. Reload it.';
else boot();
}
