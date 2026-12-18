/* Santa's room: a painted vintage illustration on a 2D canvas, with live overlays (fire, snow, tree lights, ornaments) and a chromatic dither to match the Tavus look. No WebGL. */
{
const $=s=>document.querySelector(s);
const stage=$('#stage'),cv=$('#cv');
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const toastEl=$('#toast');let tt;
const toast=m=>{toastEl.textContent=m;toastEl.classList.add('show');clearTimeout(tt);tt=setTimeout(()=>toastEl.classList.remove('show'),2400)};

/* ---------- scene image and view transform (scene space is 1536 x 864) ---------- */
const SW=1448,SH=864,PX=2;
const cx=cv.getContext('2d',{alpha:false,willReadFrequently:true});
const img=new Image();img.src='scene.jpg';
const orn=new Image();orn.src='ornaments.png';let ornCv=null;
orn.onload=()=>{ornCv=document.createElement('canvas');ornCv.width=orn.width;ornCv.height=orn.height;const k=ornCv.getContext('2d');k.drawImage(orn,0,0);const d=k.getImageData(0,0,ornCv.width,ornCv.height),p=d.data;for(let i=0;i<p.length;i+=4){const m=Math.min(p[i],p[i+1],p[i+2]);if(m>215)p[i+3]=Math.max(0,Math.min(255,(252-m)*9))}k.putImageData(d,0,0)};
const sack=new Image();sack.src='sack.png';const ext=new Image();ext.src='ext.png';let ptr=null,extParts=null;const mkExt=()=>{const W=ext.width,H=ext.height;const body=document.createElement('canvas');body.width=W;body.height=H;const k=body.getContext('2d');k.drawImage(ext,0,0);k.clearRect(0,0,Math.round(W*.33),Math.round(H*.5));k.clearRect(0,Math.round(H*.5),Math.round(W*.31),H);const horn=document.createElement('canvas');horn.width=Math.round(W*.31);horn.height=Math.round(H*.5);horn.getContext('2d').drawImage(ext,0,Math.round(H*.5),horn.width,horn.height,0,0,horn.width,horn.height);extParts={body,horn}};
let game=null,grate=null,stockHov=-1;const STOCK=[{x:76,y:296,w:70,h:165,top:[[78,327],[143,306]],bot:[[80,356],[142,336]],cx:112,items:['g']},{x:176,y:276,w:62,h:165,top:[[178,302],[236,288]],bot:[[177,330],[237,316]],cx:207,items:['c']},{x:250,y:254,w:70,h:160,top:[[253,289],[319,268]],bot:[[250,320],[320,300]],cx:286,items:['g','c']}];const cuffAt=(l,x)=>l[0][1]+(l[1][1]-l[0][1])*(x-l[0][0])/(l[1][0]-l[0][0]);const peek=[0,0,0];const GR=[36,570,230,120];const foam=[],sparks=[];const FLAMES=[[150,46,140,0,'255,110,40',.11],[116,30,96,1.3,'255,150,55',.13],[184,30,90,2.6,'255,150,55',.13],[150,28,104,4,'255,185,70',.16],[134,17,62,5.2,'255,235,160',.19],[166,17,58,.7,'255,235,160',.19],[150,11,40,2,'255,250,215',.22]];
const V={s:1,ox:0,oy:0};let panX=stage.clientWidth/stage.clientHeight<1.1?.8:.5;let narrow=false;
const fit=()=>{const w=stage.clientWidth,h=stage.clientHeight;if(!w||!h)return;cv.width=Math.ceil(w/PX);cv.height=Math.ceil(h/PX);narrow=w/h<1.1;V.s=Math.max(w/SW,h/SH);V.oy=(SH*V.s-h)/2;clampPan()};
const clampPan=()=>{const w=stage.clientWidth,over=SW*V.s-w;if(over<=0){V.ox=over/2;return}if(narrow){V.ox=Math.max(0,Math.min(over,panX*SW*V.s-w/2));return}const first=58*V.s,rest=Math.max(0,over-first);V.ox=rest/2};
const ro=new ResizeObserver(fit);ro.observe(stage);fit();
const toScene=(px,py)=>[(px+V.ox)/V.s,(py+V.oy)/V.s];
const toScreen=(x,y)=>[x*V.s-V.ox,y*V.s-V.oy];

/* ---------- hotspots (rectangles and one polygon for the tree) ---------- */
const HOT=[
 {k:'santa',l:'Santa',r:[1062,150,320,290],th:[1140,150,220,220]},
 {k:'doc',l:'Santa.doc',r:[1072,385,165,70],th:[1095,350,130,130]},
 {k:'radio',l:'Radio',r:[12,128,240,122],th:[50,105,170,170]},
 {k:'fire',l:'Fireplace',r:[30,440,270,290],th:[55,470,200,200]},
 {k:'tree',l:'Tree',poly:[[500,5],[690,500],[345,500]],th:[370,110,300,300],drop:true},
 {k:'tree',l:'Ornament box',r:[360,478,150,118]},
 {k:'games',l:'Games',r:[556,522,275,230],th:[580,535,230,205]},
 {k:'window',l:'Window',r:[735,0,226,345],th:[760,40,200,200]},
];
const inPoly=(p,x,y)=>{let c=false;for(let i=0,j=p.length-1;i<p.length;j=i++){const [xi,yi]=p[i],[xj,yj]=p[j];if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi)c=!c}return c};
const hitAt=(x,y)=>{for(let i=HOT.length-1;i>=0;i--){const h=HOT[i];if(h.drop)continue;if(h.poly?inPoly(h.poly,x,y):(x>=h.r[0]&&x<=h.r[0]+h.r[2]&&y>=h.r[1]&&y<=h.r[1]+h.r[3]))return h}return null};
const treeHot=HOT[4];

/* ---------- tree lights, snow, fire ---------- */
const bulbSets=[['#ffe9a6'],['#ff8a8a','#ffe9a6','#9af0b8','#a9c4ff','#ffb0e0'],['#fffaf0']];const bulbNames=['Warm white','Multicolor','Snow white'];let bulbMode=0;
const bulbs=[];{let n=0,tries=0;while(n<46&&tries<4000){tries++;const y=70+Math.random()*420,x=345+Math.random()*345;if(inPoly([[500,40],[670,490],[350,490]],x,y)){bulbs.push({x,y,ph:Math.random()*6.3,sp:1.5+Math.random()*2});n++}}}
const NF=90,flakes=[];for(let i=0;i<NF;i++)flakes.push({x:741+Math.random()*213,y:Math.random()*345,v:18+Math.random()*30,w:Math.random()*6.3,r:1+Math.random()*1.4});
let heavy=false;
const hung=[];try{(JSON.parse(localStorage.getItem('sr-orn')||'[]')).forEach(o=>hung.push(o))}catch(e){}
const saveHung=()=>{try{localStorage.setItem('sr-orn',JSON.stringify(hung))}catch(e){}};
const ORN=[['Red ball',0xd33a3a],['Gold ball',0xe9b64a],['Blue ball',0x3b6fc4],['Pink ball',0xee7c86],['Green ball',0x3a8a50],['Candy cane',0xf6efe2],['Snowflake',0xfffaf0],['Bow',0xc8323a]];
const TILES=[[0,55,190,275],[205,60,175,270],[385,60,175,270],[575,60,175,270],[5,365,185,295],[200,330,160,370],[355,380,205,290],[555,395,210,260]];
const tile=i=>{const u=(ornCv?ornCv.width:768)/768;return TILES[i].map(v=>v*u)};

/* ---------- drawing ---------- */
const B=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5].map(v=>(v+.5)/16-.5);
let noisePat=null;{const n=document.createElement('canvas');n.width=n.height=64;const q=n.getContext('2d');const d=q.createImageData(64,64);for(let i=0;i<d.data.length;i+=4){const r=Math.random();if(r<.08){d.data[i]=Math.random()*255;d.data[i+1]=Math.random()*255;d.data[i+2]=Math.random()*255}else{const v=14+Math.random()*26;d.data[i]=v+8;d.data[i+1]=v-6;d.data[i+2]=v}d.data[i+3]=255}q.putImageData(d,0,0);noisePat=cx.createPattern(n,'repeat')}
let t=0,fireOn=true,playing=false,hov=null,picking=null,fire=1;const RM=!!(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches);
const ginger=(k,x,y,h)=>{const u=h/34;k.save();k.translate(x,y);k.scale(u,u);k.lineJoin='round';k.lineCap='round';k.fillStyle='#cf8a3e';k.strokeStyle='#4a2409';k.lineWidth=1.6;
 const body=()=>{k.beginPath();k.arc(0,-26,7.5,0,6.3);k.moveTo(-5,-20);k.lineTo(-14,-13);k.lineTo(-11,-9);k.lineTo(-4,-13);k.lineTo(-7,0);k.lineTo(-1,0);k.lineTo(0,-6);k.lineTo(1,0);k.lineTo(7,0);k.lineTo(4,-13);k.lineTo(11,-9);k.lineTo(14,-13);k.lineTo(5,-20);k.closePath()};
 body();k.fill();k.stroke();k.fillStyle='#fff';k.strokeStyle='#fff';k.lineWidth=1.2;k.beginPath();k.moveTo(-5,-18);k.lineTo(5,-18);k.stroke();k.beginPath();k.arc(-2.6,-27,1.1,0,6.3);k.arc(2.6,-27,1.1,0,6.3);k.fill();k.beginPath();k.arc(0,-25,3,.4,2.7);k.stroke();k.fillStyle='#d9323c';k.beginPath();k.arc(0,-12,1.5,0,6.3);k.fill();k.fillStyle='#4f9a4a';k.beginPath();k.arc(0,-7,1.5,0,6.3);k.fill();k.restore()};
const render=()=>{const w=cv.width,h=cv.height;if(!w||!img.complete||!img.naturalWidth)return;
 const k=V.s/PX;cx.setTransform(k,0,0,k,-V.ox/PX,-V.oy/PX);cx.imageSmoothingEnabled=true;
 cx.drawImage(img,0,0,SW,SH);
 /* tree lights */
 const pal=bulbSets[bulbMode];
 if(!pal.length){cx.fillStyle='rgba(20,10,30,.42)';cx.beginPath();treeHot.poly.forEach((p,i)=>i?cx.lineTo(p[0],p[1]):cx.moveTo(p[0],p[1]));cx.closePath();cx.fill()}
 else{cx.globalCompositeOperation='lighter';bulbs.forEach((b,i)=>{const a=reduce?.9:.45+.55*Math.max(0,Math.sin(t*b.sp+b.ph));cx.globalAlpha=a;cx.fillStyle=pal[i%pal.length];cx.beginPath();cx.arc(b.x,b.y,2.6,0,6.3);cx.fill();cx.globalAlpha=a*.35;cx.beginPath();cx.arc(b.x,b.y,7,0,6.3);cx.fill()});cx.globalAlpha=1;cx.globalCompositeOperation='source-over'}
 /* fire (level 0..1 while the game runs) */
 const lv=game?game.level:(fireOn?1:0);
 if(lv>0){cx.globalCompositeOperation='lighter';const g=cx.createRadialGradient(150,585,10,150,585,250);const f=(.09+fire*.10)*lv;g.addColorStop(0,`rgba(255,150,60,${f})`);g.addColorStop(.5,`rgba(255,110,40,${f*.45})`);g.addColorStop(1,'rgba(255,90,30,0)');cx.fillStyle=g;cx.fillRect(0,330,520,534);
  const FY=594;FLAMES.forEach(([x,w,h,ph,col,al],i)=>{const f1=Math.sin(t*8.5+ph*1.7),f2=Math.sin(t*16+ph*3.1),f3=Math.sin(t*27+ph);const hh=h*lv*(.8+.12*f1+.06*f2+.03*f3),sw=(7*f1+3*f2)*lv,ww=w*(1+.1*f2)*(.6+.4*lv);cx.fillStyle=`rgba(${col},${al*lv*(.85+.15*f3)})`;
   cx.beginPath();cx.moveTo(x-ww,FY);cx.quadraticCurveTo(x-ww*1.05,FY-hh*.42,x+sw*.35-ww*.15,FY-hh*.74);cx.quadraticCurveTo(x+sw*.7,FY-hh*.9,x+sw,FY-hh);cx.quadraticCurveTo(x+sw*.8+ww*.35,FY-hh*.72,x+ww,FY);cx.closePath();cx.fill()});
  sparks.forEach(p=>{const a=Math.max(0,1-p.life/p.max);cx.fillStyle=`rgba(255,${150+90*a|0},${70*a|0},${.95*a})`;cx.fillRect(p.x,p.y,2.4,2.4)});
  cx.fillStyle=`rgba(255,130,50,${(.14+.1*fire)*lv})`;cx.beginPath();cx.ellipse(150,594,72,13,0,0,6.3);cx.fill();cx.globalCompositeOperation='source-over'}
 if(lv<1){const k2=1-lv;const dg=cx.createRadialGradient(150,585,20,150,585,150);dg.addColorStop(0,`rgba(28,12,8,${.5*k2})`);dg.addColorStop(.75,`rgba(28,12,8,${.28*k2})`);dg.addColorStop(1,'rgba(28,12,8,0)');cx.fillStyle=dg;cx.fillRect(0,420,310,290);cx.globalCompositeOperation='lighter';cx.fillStyle=`rgba(255,90,30,${.18*k2})`;cx.beginPath();cx.ellipse(150,640,60,12,0,0,6.3);cx.fill();cx.globalCompositeOperation='source-over'}
 /* foam from the extinguisher */
 if(foam.length){cx.fillStyle='#fffaf0';foam.forEach(p=>{cx.globalAlpha=Math.min(1,p.life*2);cx.beginPath();cx.arc(p.x,p.y,p.r,0,6.3);cx.fill()});cx.globalAlpha=1}
 /* the sack of presents coming down the chimney */
 if(game&&game.sackY!==undefined&&sack.complete){const sw=118,sh=sw*sack.height/sack.width;const rot=game.landed?-.2:-.2+Math.sin((game.sw||0)*3.2)*.09;cx.save();if(game.landed)cx.globalAlpha=Math.max(0,Math.min(1,(3.2-(t-game.landedAt))/1));cx.beginPath();cx.rect(50,468,200,212);cx.clip();cx.translate(152,game.sackY);cx.rotate(rot);cx.drawImage(sack,-sw/2,-sh,sw,sh);cx.restore();if(grate)cx.drawImage(grate,GR[0],GR[1],GR[2],GR[3])}
 /* snow through the window */
 cx.save();cx.beginPath();cx.rect(741,0,215,345);cx.clip();cx.fillStyle='#fffaf0';flakes.forEach(f=>{cx.globalAlpha=.7;cx.beginPath();cx.arc(f.x,f.y,f.r,0,6.3);cx.fill()});cx.restore();cx.globalAlpha=1;
 /* treats peeking out of the stockings on hover */
 STOCK.forEach((st,i)=>{const p=peek[i];if(p<=0.01)return;const e=1-Math.pow(1-p,3);const n=st.items.length;st.items.forEach((it,j)=>{const ox=n===1?0:(j?14:-14);const bx=st.cx+ox,by=edgeAt(st,bx)+44-e*40,sw=Math.sin(t*3+i+j*2)*.08*e;cx.save();cx.translate(bx,by);cx.rotate(sw+(it==='c'?.25:0));if(it==='g')ginger(cx,0,0,40);else if(ornCv){const [tx,ty,tw,th]=tile(5);const h=52,w=h*tw/th;cx.drawImage(ornCv,tx,ty,tw,th,-w/2,-h,w,h)}cx.restore()});
  /* paint the cuff back over them so they sit inside */cx.save();cx.beginPath();const E=st.edge||[[st.top[0][0],st.top[0][1]],[st.top[1][0],st.top[1][1]]];cx.moveTo(E[0][0]-6,E[0][1]+1);E.forEach(p=>cx.lineTo(p[0],p[1]+1));cx.lineTo(E[E.length-1][0]+6,E[E.length-1][1]+1);cx.lineTo(E[E.length-1][0]+6,E[E.length-1][1]+60);cx.lineTo(E[0][0]-6,E[0][1]+60);cx.closePath();cx.clip();const rx=st.x-10,ry=st.top[1][1]-20,rw=st.w+20,rh=120;cx.drawImage(img,rx,ry,rw,rh,rx,ry,rw,rh);cx.restore()});
 /* extinguisher in hand */
 if(game&&!game.won&&ptr&&ext.complete){if(!extParts)mkExt();const eh=150,ew=eh*ext.width/ext.height,bx=ptr[0]-ew*.12,by=ptr[1]-8;const T=[150,540];const vx=bx+ew*.4,vy=by+eh*.07;let dx=T[0]-vx,dy=T[1]-vy;const dist=Math.hypot(dx,dy)||1;dx/=dist;dy/=dist;const reach=Math.min(90,dist*.55);const hx=vx+dx*reach,hy=vy+dy*reach;const ang=Math.atan2(dy,dx)-Math.PI/2;
  /* hose */cx.strokeStyle='#201c1c';cx.lineWidth=6;cx.lineCap='round';cx.beginPath();cx.moveTo(vx,vy);cx.quadraticCurveTo(vx-40,vy-10,hx,hy);cx.stroke();cx.strokeStyle='#5a5252';cx.lineWidth=1.5;cx.beginPath();cx.moveTo(vx-1,vy-2);cx.quadraticCurveTo(vx-41,vy-12,hx-1,hy-2);cx.stroke();
  /* body */cx.drawImage(extParts.body,bx,by,ew,eh);
  /* horn aimed at the fire */const hw=extParts.horn.width/ext.height*eh,hh=extParts.horn.height/ext.height*eh;cx.save();cx.translate(hx,hy);cx.rotate(ang);cx.drawImage(extParts.horn,-hw*.55,-6,hw,hh);cx.restore();
  /* spray */if(game.sq&&t-game.sq<.35){const tipx=hx+dx*(hh-6),tipy=hy+dy*(hh-6),k2=(t-game.sq)/.35;cx.fillStyle='#fffaf0';for(let i=0;i<14;i++){const f=(i+1)/14,sp=(1-k2)*(.7+.5*Math.sin(i*7.3+t*40));const px=tipx+(T[0]-tipx)*f*Math.min(1,k2*3+.2)+Math.sin(i*5.1+t*30)*6*f,py=tipy+(T[1]-tipy)*f*Math.min(1,k2*3+.2)+Math.cos(i*3.7+t*25)*6*f;cx.globalAlpha=.85*sp;cx.beginPath();cx.arc(px,py,3+f*7,0,6.3);cx.fill()}cx.globalAlpha=1}}
 /* hung ornaments */
 if(ornCv){hung.forEach(o=>{const [x,y,w,hh]=ornRect(o);cx.globalAlpha=o===dragOrn?.75:1;cx.drawImage(ornCv,...tile(o.i),x,y,w,hh)});cx.globalAlpha=1;
  cx.save();cx.setTransform(1,0,0,1,0,0);hung.forEach(o=>{const [x,y,w,hh]=ornRect(o);const px=Math.floor((x*V.s-V.ox)/PX)-1,py=Math.floor((y*V.s-V.oy)/PX)-1,pw=Math.ceil(w*V.s/PX)+2,ph=Math.ceil(hh*V.s/PX)+2;if(px+pw<0||py+ph<0||px>cv.width||py>cv.height)return;const id=cx.getImageData(px,py,pw,ph),d=id.data,L=4;for(let yy=0;yy<ph;yy++){const by=((py+yy)&3)<<2;for(let xx=0;xx<pw;xx++){const i=(yy*pw+xx)<<2;for(let ch=0;ch<3;ch++)d[i+ch]=Math.round(d[i+ch]/255*L+B[by|((px+xx+ch)&3)]*.9)*255/L}}cx.putImageData(id,px,py)});cx.restore()}
 /* hint from the bar */
 if(hint){if(performance.now()>hint.until)hint=null;else{const hh=hint.h,pu=.6+.4*Math.sin(t*9);cx.lineWidth=3/V.s*PX;cx.strokeStyle=`rgba(238,124,134,${pu})`;cx.setLineDash([10,6]);cx.beginPath();if(hh.poly){hh.poly.forEach((p,i)=>i?cx.lineTo(p[0],p[1]):cx.moveTo(p[0],p[1]));cx.closePath()}else cx.rect(...hh.r);cx.stroke();cx.setLineDash([]);cx.fillStyle=`rgba(238,124,134,${.12*pu})`;cx.fill()}}
 /* hover */
 if(hov&&!win_.classList.contains('open')){cx.lineWidth=2/V.s*PX;cx.strokeStyle='rgba(246,239,226,.85)';cx.setLineDash([6,5]);cx.beginPath();if(hov.poly){hov.poly.forEach((p,i)=>i?cx.lineTo(p[0],p[1]):cx.moveTo(p[0],p[1]));cx.closePath()}else cx.rect(...hov.r);cx.stroke();cx.setLineDash([]);cx.fillStyle='rgba(255,245,220,.10)';cx.fill()}
 cx.setTransform(1,0,0,1,0,0);
 /* chromatic ordered dither (5 levels per channel, Bayer 4x4, per-channel offset) */
 const id=cx.getImageData(0,0,w,h),d=id.data;const L=4;
 for(let y=0;y<h;y++){const by=(y&3)<<2;for(let x=0;x<w;x++){const i=(y*w+x)<<2,b=B[by|(x&3)];
  d[i]=Math.round(d[i]/255*L+b*.9)*255/L;d[i+1]=Math.round(d[i+1]/255*L+B[by|((x+1)&3)]*.9)*255/L;d[i+2]=Math.round(d[i+2]/255*L+B[by|((x+2)&3)]*.9)*255/L}}
 cx.putImageData(id,0,0)};
const placeHud=()=>{if(hudEl.hidden)return;const [sx,sy]=toScreen(165,432);hudEl.style.left=Math.max(8,Math.min(stage.clientWidth-hudEl.offsetWidth-8,sx-hudEl.offsetWidth/2))+'px';hudEl.style.top=Math.max(8,sy-hudEl.offsetHeight-6)+'px'};
let last=0,lastT=performance.now();
const step=now=>{const dt=Math.max(0,Math.min(.1,(now-lastT)/1000));lastT=now;if(reduce&&t>0)return;t+=dt;fire=.5+.5*Math.sin(t*11)*Math.sin(t*5.3);
 peek.forEach((p,i)=>{const tg=stockHov===i?1:0;peek[i]=tg>p?Math.min(1,p+dt*5):Math.max(0,p-dt*4)});
 {const lvs=game?game.level:(fireOn?1:0);if(lvs>0&&Math.random()<dt*16*lvs)sparks.push({x:112+Math.random()*76,y:585-Math.random()*30,vx:(Math.random()-.5)*22,vy:-(45+Math.random()*75),life:0,max:.6+Math.random()*1.1});for(let i=sparks.length-1;i>=0;i--){const p=sparks[i];p.life+=dt;p.x+=p.vx*dt+Math.sin(t*7+p.y*.1)*.5;p.y+=p.vy*dt;p.vy-=10*dt;if(p.life>=p.max||p.y<440)sparks.splice(i,1)}}
 for(let i=foam.length-1;i>=0;i--){const p=foam[i];p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy-=60*dt;p.r+=8*dt;p.life-=dt;if(p.life<=0)foam.splice(i,1)}
 if(game){if(!game.won){game.level=Math.min(1,game.level+dt*.07);game.left-=dt;hud(); if(game.left<=0){endGame(false)}}
  else if(!game.landed){game.sw=(game.sw||0)+dt;game.sackY=Math.min(game.floor,game.sackY+(game.sackY<game.floor-40?42:22)*dt);if(game.sackY>=game.floor){game.landed=true;game.landedAt=t;game.quiet=true;hud();toast('Santa made it! A sack of presents came down the chimney')}}
  else if(t-game.landedAt>3.2){game=null;fireOn=true;if(soundOn)startCrackle();hud();toast('The fire is back on for the next round')}}
 flakes.forEach(f=>{f.y+=f.v*dt*(heavy?2:1);f.x+=Math.sin(t*1.3+f.w)*dt*9;if(f.y>350){f.y=-4;f.x=741+Math.random()*213}})};
const loop=now=>{step(now);if(now-last>(game||fireOn?48:70)){last=now;render();placeHud()}requestAnimationFrame(loop)};
const mkGrate=()=>{const c=document.createElement('canvas');c.width=GR[2]*2;c.height=GR[3]*2;const k=c.getContext('2d');k.drawImage(img,GR[0],GR[1],GR[2],GR[3],0,0,c.width,c.height);const id=k.getImageData(0,0,c.width,c.height),d=id.data;for(let i=0;i<d.length;i+=4){const l=d[i]*.3+d[i+1]*.59+d[i+2]*.11;d[i+3]=l<60?255:l<95?Math.round(255*(95-l)/35):0}k.putImageData(id,0,0);grate=c};
const mkCuffs=()=>{const c=document.createElement('canvas');c.width=SW;c.height=SH;const k=c.getContext('2d');k.drawImage(img,0,0);STOCK.forEach(st=>{const x0=st.top[0][0],x1=st.top[1][0];const d=k.getImageData(x0,st.top[1][1]-40,x1-x0+1,110).data,W=x1-x0+1;const pts=[];for(let x=0;x<W;x+=3){const guess=cuffAt(st.top,x0+x)-(st.top[1][1]-40);let found=-1;for(let y=Math.max(0,guess-28);y<108;y++){let ok=true;for(let j=0;j<5;j++){const i=((y+j)*W+x)*4;const r=d[i],g=d[i+1],b=d[i+2];if(!(r>185&&g>170&&b>140&&r+g+b>560)){ok=false;break}}if(ok){found=y;break}}pts.push([x0+x,found<0?cuffAt(st.top,x0+x):found+st.top[1][1]-40])}
 /* median-smooth */const ys=pts.map(p=>p[1]);st.edge=pts.map((p,i)=>{const w=ys.slice(Math.max(0,i-2),i+3).sort((a,b)=>a-b);return [p[0],w[w.length>>1]]})})};
const edgeAt=(st,x)=>{const e=st.edge;if(!e)return cuffAt(st.top,x);if(x<=e[0][0])return e[0][1];for(let i=1;i<e.length;i++)if(x<=e[i][0]){const a=e[i-1],b=e[i];return a[1]+(b[1]-a[1])*(x-a[0])/(b[0]-a[0])}return e[e.length-1][1]};
img.onload=()=>{mkGrate();mkCuffs();render();requestAnimationFrame(loop);if(narrow)toast('Drag sideways to look around the room')};
img.onerror=()=>toast('The room picture did not load');

/* ---------- pointer: hover labels, clicks, drag to pan on narrow screens ---------- */
const lbl=$('#lbl');const win_=$('#win');
const showLbl=(h,x,y,txt)=>{hov=h;lbl.textContent=txt||h.l;lbl.style.left=Math.min(Math.max(x,70),stage.clientWidth-70)+'px';lbl.style.top=Math.max(y-16,70)+'px';lbl.classList.add('on');cv.style.cursor='pointer'};
const hideLbl=()=>{hov=null;lbl.classList.remove('on');cv.style.cursor=''};
let drag=null;
const pos=e=>{const r=cv.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]};
cv.addEventListener('pointerdown',e=>{if(!game){const [x,y]=toScene(...pos(e));const o=ornAt(x,y);if(o){dragOrn=o;cv.setPointerCapture(e.pointerId);cv.classList.add('grab');render();return}}drag={x:e.clientX,ox:V.ox,moved:false};cv.setPointerCapture(e.pointerId)});
cv.addEventListener('pointermove',e=>{if(dragOrn){const [x,y]=toScene(...pos(e));dragOrn.x=x;dragOrn.y=y;cv.classList.toggle('bad',!inPoly(treeHot.poly,x,y));render();return}if(!drag&&!game&&!win_.classList.contains('open')){const [x,y]=toScene(...pos(e));cv.classList.toggle('grab',!!ornAt(x,y))}if(drag&&e.buttons){const dx=e.clientX-drag.x;if(Math.abs(dx)>6&&!game)drag.moved=true;if(drag.moved){const w=stage.clientWidth,over=SW*V.s-w;if(over>0){V.ox=Math.max(0,Math.min(over,drag.ox-dx));panX=(V.ox+w/2)/(SW*V.s)}}return}
 if(win_.classList.contains('open'))return;const [px,py]=pos(e);ptr=toScene(px,py);stockHov=game?-1:STOCK.findIndex(st=>ptr[0]>=st.x&&ptr[0]<=st.x+st.w&&ptr[1]>=st.y&&ptr[1]<=st.y+st.h);const h=hitAt(...ptr);
 if(h){showLbl(h,px,py,game&&h.k==='fire'?(game.won?(game.landed?'Open the sack':'Here it comes'):'Click fast!'):picking&&h.k==='tree'&&h.poly?'Click to hang the '+picking.name.toLowerCase():null)}else hideLbl()});
cv.addEventListener('pointerleave',()=>{hideLbl();ptr=null;stockHov=-1});
cv.addEventListener('pointerup',e=>{if(dragOrn){const o=dragOrn;dragOrn=null;cv.classList.remove('grab','bad');const [x,y]=toScene(...pos(e));if(inPoly(treeHot.poly,x,y)){o.x=x;o.y=y;toast(ORN[o.i][0]+' moved')}else{hung.splice(hung.indexOf(o),1);toast(ORN[o.i][0]+' back in the box')}saveHung();render();const oc=$('#ocount');if(oc)oc.textContent=hung.length+' ornament'+(hung.length===1?'':'s')+' on the tree so far.';return}const d=drag;drag=null;if(!d||d.moved)return;const [px,py]=pos(e);const [x,y]=toScene(px,py);const h=hitAt(x,y);if(!h)return;
 if(picking&&h.poly){hang(x,y);return}
 if(game&&h.k==='fire'){if(!game.won)squirt(x,y);return}
 visit(h);act[h.k](h)});

/* ---------- put out the fire: Santa is on the roof ---------- */
const hudEl=$('#hud'),hudTxt=$('#hudt'),hudBar=$('#hudb'),hudTime=$('#hudc');
const hud=msg=>{if(!game||game.quiet){hudEl.hidden=true;stage.classList.remove('ext');return}hudEl.hidden=false;placeHud();if(msg)hudTxt.textContent=msg;else hudTxt.textContent=game.won?'Fire out! Santa is coming down':'Put the fire out! Santa is on the roof';hudBar.style.width=Math.round(game.level*100)+'%';hudTime.textContent=game.won?'':Math.max(0,Math.ceil(game.left))+'s';stage.classList.toggle('ext',!game.won)};
const startGame=()=>{game={level:1,left:12,won:false};fireOn=true;stopCrackle();hud();toast('Click the fire fast to put it out (or tap Space)')};
addEventListener('keydown',e=>{if(game&&!game.won&&!win_.classList.contains('open')&&(e.code==='Space'||e.code==='Enter')&&!(e.target&&/INPUT|TEXTAREA|BUTTON/.test(e.target.tagName))){e.preventDefault();if(!e.repeat)squirt(150,540)}});
const squirt=(x,y)=>{if(!game||game.won)return;game.sq=t;game.level=Math.max(0,game.level-.075);for(let i=0;i<7;i++)foam.push({x:x+(Math.random()-.5)*30,y:y+(Math.random()-.5)*20,vx:(Math.random()-.5)*60,vy:-20-Math.random()*50,r:4+Math.random()*5,life:.5+Math.random()*.4});
 hud();if(game.level<=0)endGame(true)};
const stopGame=()=>{if(!game)return;game=null;fireOn=true;foam.length=0;if(soundOn)startCrackle();hud();render();toast('Fire game stopped')};$('#hudx').onclick=stopGame;
const endGame=won=>{if(won){game.won=true;game.sackY=470;game.vy=0;game.floor=652;game.landed=false;game.sw=0;fireOn=false;hud('Something is coming down the chimney');toast('Ho ho ho! Something is coming down the chimney')}else{game=null;fireOn=true;if(soundOn)startCrackle();hud();toast('The fire won. Click it to try again')}};

let dragOrn=null;const ornRect=o=>{const [sx,sy,sw,sh]=tile(o.i);const S=o.i>=5?1.1:1;const dw=30*S,dh=dw*sh/sw;return [o.x-dw/2,o.y-dh*.12,dw,dh]};const ornAt=(x,y)=>{for(let i=hung.length-1;i>=0;i--){const [ox,oy,w,h]=ornRect(hung[i]);if(x>=ox-4&&x<=ox+w+4&&y>=oy-4&&y<=oy+h+4)return hung[i]}return null};
const OPOS=[[16.5,31],[38.9,31],[61.3,31],[83.7,31],[16.5,69],[38.9,69],[61.3,69],[83.7,69]];
const hangAuto=i=>{const poly=HOT.find(h=>h.poly).poly;const xs=poly.map(p=>p[0]),ys=poly.map(p=>p[1]);const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);let best=null,bd=-1;for(let k=0;k<400;k++){const x=x0+8+Math.random()*(x1-x0-16),y=y0+30+Math.random()*(y1-y0-50);if(!inPoly(poly,x,y)||!inPoly(poly,x-16,y)||!inPoly(poly,x+16,y)||!inPoly(poly,x,y+18))continue;const d=hung.reduce((m,o)=>Math.min(m,Math.hypot(o.x-x,o.y-y)),1e9);if(d>bd){bd=d;best=[x,y]}}if(best)hang(best[0],best[1],{i,name:ORN[i][0]})};
const hang=(x,y,o)=>{o=o||picking;hung.push({i:o.i,x,y});saveHung();toast(o.name+' hung. '+hung.length+' on the tree');render();const oc=$('#ocount');if(oc)oc.textContent=hung.length+' ornament'+(hung.length===1?'':'s')+' on the tree so far.'};

let ac,master,soundOn=false,music=null,crackle=null;
const ctx=()=>{if(!ac){ac=new (window.AudioContext||window.webkitAudioContext)();master=ac.createGain();master.gain.value=$('#vol').value/100;master.connect(ac.destination)}if(ac.state==='suspended')ac.resume();return ac};
const volFill=()=>{const v=$('#vol').value;$('#vol').style.setProperty('--p',v+'%');$('#vol2').style.setProperty('--p',v+'%')};volFill();$('#vol').oninput=e=>{if(master)master.gain.value=e.target.value/100;volFill()};
const sndBtn=$('#snd');
const N={C4:261.6,D4:293.7,E4:329.6,F4:349.2,G4:392,A4:440,B4:493.9,C5:523.3,B3:246.9};
const songs=[
 {t:"A PAL\u2019s First Christmas",bpm:150,n:'G4 E4 C4 E4 G4h C5h B4 A4 G4h E4w F4 A4 C5 A4 G4h E4h D4 F4 E4 D4 C4w'},
 {t:'Phoenix in the Fireplace',bpm:200,n:'E4 E4 E4h E4 E4 E4h E4 G4 C4 D4 E4w F4 F4 F4 F4 F4 E4 E4 E4 E4 D4 D4 E4 D4h G4h'},
 {t:'Dithered Snow',bpm:170,n:'G4h F4 E4h D4h C4h D4h E4h C4h D4 E4 F4 D4 E4h D4 C4h B3h C4w'},
 {t:'Sparrow\u2019s Turn to Carol',bpm:180,n:'D4 G4 G4 A4 G4 F4 E4h C4 E4 A4 A4 B4 A4 G4 F4h D4 F4 B4 B4 C5 B4 A4 G4h E4 D4 D4 E4h A4h F4h G4w'},
 {t:'Raven on the Rooftop',bpm:160,n:'C5 C5 B4 C5 A4h G4h E4 G4 A4 G4 E4h D4h C4 E4 G4 G4 A4 G4 E4h G4 A4 B4 C5 B4 A4 G4w'}];
let station=0;
const PLAYI='<svg class="ico" viewBox="0 0 24 24"><path d="M6 3h3v2h3v3h3v3h3v2h-3v3h-3v3H9v2H6z" fill="currentColor" stroke="none"/></svg>',PAUSEI='<svg class="ico" viewBox="0 0 24 24"><path d="M5 4h5v16H5zM14 4h5v16h-5z" fill="currentColor" stroke="none"/></svg>';
const ui=()=>{$('#player').classList.toggle('playing',playing);$('#pp').innerHTML=playing?PAUSEI:PLAYI;$('#pp').setAttribute('aria-label',playing?'Pause music':'Play music');$('#track').textContent=songs[station].t;$('#rpp').innerHTML=playing?PAUSEI:PLAYI;$('#rpp').setAttribute('aria-label',playing?'Pause':'Play');$('#rtitle').textContent=songs[station].t;$('#tmini').classList.toggle('playing',playing);$('#tpp').innerHTML=playing?PAUSEI:PLAYI;$('#tpp').setAttribute('aria-label',playing?'Pause music':'Play music');$('#ttrack').textContent=songs[station].t;document.querySelectorAll('#rlist button').forEach((b,i)=>{b.classList.toggle('cur',i===station&&playing)});
 document.querySelectorAll('.stations button').forEach(b=>b.setAttribute('aria-pressed',playing&&+b.dataset.i===station))};
let resumeAfterCall=false;const mailAnim=done=>{const ov=document.createElement('div');ov.id='mailov';const pc='<svg viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true"><path d="M1 2h14v9H9v2h3v1H4v-1h3v-2H1z"/></svg>',mb='<svg viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true"><path d="M3 4h8a3 3 0 0 1 3 3v4H3zM4 11h2v4H4zM5 6h4v1H5z"/></svg>';if(document.body.classList.contains('pc')){ov.innerHTML=`<div class="senddlg" role="status"><div class="t">Sending letter</div><div class="b"><div>To: santa@northpole.xmas</div><div class="lane"><span class="pc">${pc}</span><span class="env"></span><span class="mb">${mb}</span></div><div class="bar"><i></i></div><div class="st" id="mailst">Connecting to the North Pole\u2026</div></div></div>`}else{ov.innerHTML='<div class="mailroom" role="status" aria-label="Your letter is being mailed"><div class="paper"></div><div class="envl"><span class="stp"></span><span class="pmk"></span></div></div>'}document.body.classList.toggle('rm',!!RM);(win_.querySelector('#body')||win_).appendChild(ov);const T=RM?300:(document.body.classList.contains('pc')?2300:3000);setTimeout(()=>{const st=$('#mailst');if(st)st.textContent='Sent! The elves have it.'},RM?0:2000);setTimeout(()=>{ov.remove();done&&done()},T)};
const stopMusic=()=>{if(music){clearTimeout(music);music=null}playing=false;ui()};
const stopCrackle=()=>{if(crackle){crackle.stop();crackle=null}};
const startCrackle=()=>{};// fire sound removed on request: the noise was distracting
const setSound=v=>{soundOn=v;sndBtn.setAttribute('aria-label',v?'Sound on':'Sound off');sndBtn.setAttribute('aria-pressed',v);sndBtn.querySelector('.w').style.display=v?'':'none';if(!v){stopMusic();stopCrackle()}else if(fireOn)startCrackle()};
sndBtn.querySelector('.w').style.display='none';sndBtn.onclick=e=>{window.__openVol?window.__openVol(e,sndBtn):(()=>{try{ctx();setSound(!soundOn)}catch(_){toast('Sound is not available here')}})()};
let playStart=0;const dur=s=>{const beat=60/s.bpm;return s.n.split(' ').reduce((a,tok)=>a+beat*(tok.endsWith('h')?2:tok.endsWith('w')?4:1),0)+beat*2};const fmt=x=>{x=Math.max(0,Math.floor(x));return Math.floor(x/60)+':'+String(x%60).padStart(2,'0')};
const play=i=>{stopMusic();station=(i+songs.length)%songs.length;i=station;const a=ctx();if(!soundOn)setSound(true);const s=songs[i],beat=60/s.bpm,seq=s.n.split(' ');playing=true;playStart=a.currentTime;ui();
 const run=()=>{let tm=a.currentTime+.05;seq.forEach(tok=>{const m=tok.match(/^([A-G]\d)([hw]?)$/);const d=beat*(m[2]==='h'?2:m[2]==='w'?4:1);
  const o=a.createOscillator(),g=a.createGain();o.type='triangle';o.frequency.value=N[m[1]];g.gain.setValueAtTime(.0001,tm);g.gain.exponentialRampToValueAtTime(.2,tm+.02);g.gain.exponentialRampToValueAtTime(.0001,tm+d*.95);o.connect(g).connect(master);o.start(tm);o.stop(tm+d);
  const b=a.createOscillator(),bg=a.createGain();b.type='sine';b.frequency.value=N[m[1]]*2;bg.gain.setValueAtTime(.05,tm);bg.gain.exponentialRampToValueAtTime(.0001,tm+.3);b.connect(bg).connect(master);b.start(tm);b.stop(tm+.3);tm+=d});
  music=setTimeout(run,(tm-a.currentTime)*1000+beat*2000)};
 run()};
const togglePlay=()=>{try{playing?stopMusic():play(station)}catch(e){toast('Sound is not available here')}};
$('#pp').onclick=e=>{togglePlay();e.currentTarget.blur()};$('#tpp').onclick=e=>{togglePlay();e.currentTarget.blur()};$('#rpp').onclick=togglePlay;$('#rback').onclick=()=>{try{play(station-1)}catch(e){toast('Sound is not available here')}};$('#rnext').onclick=()=>{try{play(station+1)}catch(e){toast('Sound is not available here')}};
/* big player window */
const radio=$('#radio'),rlist=$('#rlist'),eqg=$('#eqg');const lv=new Array(28).fill(0);let rtimer=null;
for(let c=0;c<28;c++){const col=document.createElement('span');for(let r=0;r<5;r++){const i=document.createElement('i');col.appendChild(i)}eqg.appendChild(col)}
songs.forEach((sg,i)=>{const b=document.createElement('button');b.innerHTML=`<span class="n">${String(i+1).padStart(2,'0')}</span><span class="eqi"><i></i><i></i><i></i></span><span class="t">${sg.t}</span><span class="d">${fmt(dur(sg))}</span>`;b.onclick=()=>{try{play(i)}catch(e){toast('Sound is not available here')}};rlist.appendChild(b)});
const rtick=()=>{for(let c=0;c<28;c++){lv[c]=playing?Math.max(0,Math.min(5,lv[c]+Math.round((Math.random()-.5)*2.4))):0;const col=eqg.children[c];for(let r=0;r<5;r++)col.children[r].className=lv[c]>=5-r?(r<2?'p':'c'):''}
 const d=dur(songs[station]),el=playing&&ac?(ac.currentTime-playStart)%d:0;$('#rel').textContent=fmt(el);$('#rdur').textContent=fmt(d);$('#rprog').style.width=(el/d*100)+'%';$('#rvoln').textContent=$('#vol').value};
const openRadio=()=>{rLast=document.activeElement;radio.classList.add('open');$('#rcover').innerHTML='';$('#rcover').appendChild(crop(50,105,170,170,.7));ui();rtick();clearInterval(rtimer);rtimer=setInterval(rtick,140);radio.setAttribute('tabindex','-1');radio.focus({preventScroll:true})};
let rLast=null;const closeRadio=()=>{radio.classList.remove('open');clearInterval(rtimer);rtimer=null;rLast&&rLast.focus&&rLast.focus();rLast=null};
$('#big').onclick=openRadio;$('#tbig').onclick=openRadio;$('#rsmall').onclick=closeRadio;$('#rx').onclick=closeRadio;
$('#vol2').oninput=e=>{$('#vol').value=e.target.value;if(master)master.gain.value=e.target.value/100;$('#rvoln').textContent=e.target.value;volFill()};$('#vol').addEventListener('input',e=>{$('#vol2').value=e.target.value});

/* ---------- windows ---------- */
const body=$('#body'),wt=$('#wt');let lastFocus;
const open=(title,html,after)=>{lastFocus=document.activeElement;wt.textContent=title;body.innerHTML=html;win_.classList.add('open');$('#x').focus();after&&after()};
const close=()=>{if(onClose){const f=onClose;onClose=null;f()}if(resumeAfterCall){resumeAfterCall=false;try{play(station)}catch(_){}}win_.classList.remove('open','wide','paper','arcade','max','games','side','outside','app','callw','launch','lfold');lastFocus&&lastFocus.focus&&lastFocus.focus()};
$('#x').onclick=close;
addEventListener('keydown',e=>{if(e.key==='Escape'){if(radio.classList.contains('open'))closeRadio();else if(win_.classList.contains('open'))close();else if(game)stopGame();else if(picking){picking=null;toast('Ornament box closed');render()}}});

const portrait=c=>{const k=c.getContext('2d');if(!img.naturalWidth)return;k.drawImage(img,1127,130,230,230,0,0,c.width,c.height);const id=k.getImageData(0,0,c.width,c.height),d=id.data,L=4;for(let y=0;y<c.height;y++){const by=(y&3)<<2;for(let x=0;x<c.width;x++){const i=(y*c.width+x)<<2;for(let ch=0;ch<3;ch++)d[i+ch]=Math.round(d[i+ch]/255*L+B[by|((x+ch)&3)]*.9)*255/L}}k.putImageData(id,0,0)};

const swatch=()=>'';
const drawSwatches=()=>body.querySelectorAll('.card.up[data-i]').forEach(b=>{const c=document.createElement('canvas');c.width=60;c.height=84;const [sx,sy,sw,sh]=tile(+b.dataset.i);if(ornCv){const k=c.getContext('2d');const f=Math.min(60/sw,84/sh);k.drawImage(ornCv,sx,sy,sw,sh,(60-sw*f)/2,(84-sh*f)/2,sw*f,sh*f)}b.appendChild(c)});

const paintPh=root=>{root.querySelectorAll('.ph,.face').forEach(p=>{const [x,y,w,h]=p.dataset.c.split(',').map(Number);const c=crop(x,y,w,h,.7,p.dataset.fx);if(p.classList.contains('face')){p.prepend(crop(x,y,w,h,.5));return}if(p.parentElement.classList.contains('pc')){const k=c.getContext('2d');k.globalCompositeOperation='destination-in';const g=k.createRadialGradient(c.width*.5,c.height*.42,c.width*.22,c.width*.5,c.height*.42,c.width*.62);g.addColorStop(0,'rgba(0,0,0,1)');g.addColorStop(1,'rgba(0,0,0,0)');k.fillStyle=g;k.fillRect(0,0,c.width,c.height)}p.appendChild(c)});};
const act={
 santa:()=>{const DEP='e0f2ff9c-b5d7-4f35-a0a2-cdd30010883d';win_.classList.add('callw');open('Santa',`<div class="callhero" id="chero"><div class="tcard"><div class="row"><div><h2 class="serif">Talk to AI Santa</h2><p>It\u2019s a live video demo from Tavus, so turn on your camera and mic. He\u2019ll work out if you\u2019ve been naughty or nice.</p></div><button class="cb" id="callgo"><span>Call Santa</span><b aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/></svg></b></button></div><hr><p class="fp">By clicking Call Santa, you confirm you\u2019re 18 or older and agree to the Tavus <a href="https://www.tavus.io/terms-of-service" target="_blank" rel="noopener">Terms of Service</a>, <a href="https://www.tavus.io/acceptable-use-policy" target="_blank" rel="noopener">Acceptable Use Policy</a>, <a href="https://www.tavus.io/privacy-policy" target="_blank" rel="noopener">Privacy Policy</a>, and consent to audio and video recording of this call. Calls on this plan end after 5 minutes.</p></div></div>`,()=>{
  const hero=$('#chero');if(img.naturalWidth)hero.prepend(crop(860,0,560,350,1.2));
  $('#callgo').onclick=()=>{hero.outerHTML=`<div class="callbox"><tavus-embed id="tv" deployment-id="${DEP}" layout="inline" camera-on-start="on" conversational-context="The caller clicked Santa at his desk inside a painted North Pole room on a retro computer screen. Greet them warmly and ask their name. Early in the call, in one or two short sentences, tell them they can press End call under your window when they are done, and that around the room there are board games on the table, a radio on the mantel, Santa.doc for their wish list and a window with the reindeer outside; the start menu switches between the computer view and the room view."></tavus-embed><div class="callwait mono" id="tvwait"><canvas id="por" width="120" height="120"></canvas><span id="st">Calling the North Pole&hellip;</span></div></div><div class="callbar"><button class="btn" id="endcall">End call</button><span class="small">Santa hangs up when you end the call or close this window. Then try the games, the radio or Santa.doc.</span></div>`;if(playing){resumeAfterCall=true;stopMusic();toast('Radio paused for the call')}startCall();$('#endcall').onclick=()=>{close();toast('Call ended. Ho ho ho, merry Christmas!')}};
  const startCall=()=>{
  portrait($('#por'));const tv=$('#tv'),wait=$('#tvwait');
  const fail=msg=>{$('#st').textContent=msg;wait.classList.add('err')};
  if(window.top!==window.self){try{const fp=document.featurePolicy||document.permissionsPolicy;if(fp&&!fp.allowsFeature('microphone')){fail('This frame cannot use the microphone. Open the prototype in its own tab to call Santa.')}}catch(_){}}
  tv.addEventListener('tavus:ready',()=>{wait.hidden=true});
  tv.addEventListener('tavus:error',e=>{const d=e.detail||{};fail('Santa is away from his desk ('+(d.code||'error')+'). Try again in a moment.')});
  tv.addEventListener('tavus:conversation-started',()=>{visit(HOT[0])});
  if(!document.querySelector('script[data-tavus]')){const sc=document.createElement('script');sc.src='https://unpkg.com/@tavus/embed@latest';sc.dataset.tavus='1';sc.onerror=()=>fail('The Tavus call script could not load here.');document.head.appendChild(sc)}
  setTimeout(()=>{if(!wait.hidden&&!wait.classList.contains('err')&&$('#st'))$('#st').textContent='Still connecting to the North Pole\u2026'},8000)}})},
 doc:()=>{win_.classList.add('wide','paper');const logo=$('#bar .logo svg').outerHTML;open('Santa.doc',`<div class="gaz">
   <div class="mast"><span class="mono">Est. 2024 &middot; North Pole edition</span><h1>The North Pole Gazette</h1><span class="mono">${new Date().toLocaleDateString([],{weekday:'long',month:'long',day:'numeric',year:'numeric'})} &middot; Price: one cookie</span></div>
   <h2 class="head">Santa through the years</h2>
   <p class="deck">AI Santa is a Tavus tradition. In 2024 we released the very first AI Santa the world had ever seen, and he's been back every December since.</p>
   <div class="yr"><div class="y"><b>2024</b><span class="mono">AI Santa</span></div><div class="tx"><p>The world's first AI Santa went live at santa.tavus.io on December 10, 2024.</p><p>You told him what you wanted for Christmas. He told you if you'd been naughty or nice.</p><p class="links"><a href="https://www.tavus.io/post/introducing-ai-santa-the-magic-of-christmas-powered-by-tavus" target="_blank" rel="noopener">Tavus blog</a></p></div>
    <div class="im ad"><div class="ph" data-c="980,150,400,300" data-fx="bw"></div><div class="adtx"><span class="brand">tavus</span><span class="big">Chat with AI Santa<br>anytime, anywhere</span><span class="cta">&#9654; Talk to AI Santa</span></div></div></div>
   <div class="yr"><div class="y"><b>2025</b><span class="mono">AI Santa 2.0</span></div><div class="tx"><p>Santa came back as a Tavus PAL, and this time he remembered you.</p><p class="links"><a href="https://techcrunch.com/2025/12/10/ai-startup-tavus-founder-says-users-talk-to-its-ai-santa-for-hours-per-day" target="_blank" rel="noopener">TechCrunch</a><a href="https://www.tavus.io/post/new-ai-santa" target="_blank" rel="noopener">Tavus blog</a></p></div>
    <div class="im pc"><div class="cardtx"><i>Greetings <small>from the</small></i><b>North Pole</b><span class="pw">Powered by ${logo}</span></div><div class="ph" data-c="1180,160,160,200"></div>
     <svg class="stampi" viewBox="0 0 64 44" aria-hidden="true"><g fill="none" stroke="#140206" stroke-width="1.2" stroke-linecap="round"><path d="M2 14c6-2 12 2 18 0M2 20c6-2 12 2 18 0M2 26c6-2 12 2 18 0M2 32c6-2 12 2 18 0"/></g><rect x="26" y="4" width="34" height="36" fill="#f6efe2"/><rect x="26" y="4" width="34" height="36" fill="none" stroke="#f6efe2" stroke-width="3" stroke-dasharray="2 2"/><rect x="29" y="7" width="28" height="30" fill="#5d7a66"/><g stroke="#e9e2d0" stroke-width="1" fill="none" opacity=".85"><path d="M43 11v22M32 22h22M35 14l16 16M51 14L35 30M43 15l-3-3M43 15l3-3M43 29l-3 3M43 29l3 3M36 22l-3-3M36 22l-3 3M50 22l3-3M50 22l3 3"/></g></svg></div></div>
   <div class="yr"><div class="y"><b>2026</b><span class="mono">AI Santa</span></div><div class="tx"><p>He's back on a live video call. He sees you, hears you and talks back.</p><p>He scores your answers as you talk. If you're nice enough, you unlock an interview to work with Santa.</p></div>
    <div class="im live"><div class="ph" data-c="1030,92,360,180"></div></div></div>
   <div class="callrow"><button class="callbtn" id="callnow"><span class="face" data-c="1150,110,210,210"><i></i></span><span class="ct"><b>Call Santa</b><span>Live video from the North Pole</span></span><span class="ring"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.9 2.1z" fill="#140206" stroke="#140206" stroke-width="1" stroke-linejoin="round"/></svg></span></button></div>
   <p class="small fine">By clicking start conversation, you confirm you're 18 or older and agree to the Tavus <a href="https://www.tavus.io/terms-of-service" target="_blank" rel="noopener">Terms of Service</a>, <a href="https://www.tavus.io/acceptable-use-policy" target="_blank" rel="noopener">Acceptable Use Policy</a>, <a href="https://www.tavus.io/privacy-policy" target="_blank" rel="noopener">Privacy Policy</a>, and consent to audio and video recording of this call.</p>
   <div class="letter"><h3 class="serif">Write to Santa</h3><p class="small">Number your wishes and Santa reads every one.</p><form id="rform"><textarea id="rtxt" spellcheck="false" aria-label="Your letter to Santa" rows="6"></textarea><div class="row"><button type="submit" class="btn">Mail it to the North Pole</button><span class="small" id="rsv" role="status"></span></div></form></div>
   </div>`,()=>{
   {let saved='';try{saved=localStorage.getItem('sr-doc')||''}catch(e){}const ta=$('#rtxt');ta.value=saved||'Dear Santa,\n\nThis year I would like:\n1. \n2. \n3. \n\nLove,';$('#rform').onsubmit=e=>{e.preventDefault();const lines=ta.value.split('\n');let wish=lines.map(l=>(l.match(/^\s*\d+[.)]\s*(.+)/)||[])[1]).filter(Boolean);if(!wish.length)wish=lines.map(l=>l.trim()).filter(l=>l&&!/^dear|^love/i.test(l)).slice(0,4);try{localStorage.setItem('sr-doc',ta.value);localStorage.setItem('sr-wish',wish.join('\n'))}catch(e){}const sec=ta.closest('.letter');sec.innerHTML=`<div class="mailed"><div class="sentenv" aria-hidden="true"><span class="stamp"><span class="sin"><span class="stop">North Pole</span><span class="sbot"><span>Christmas 2026</span><b>25</b></span></span><svg class="pmark" viewBox="0 0 220 110"><g fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="52" cy="55" r="44"/><circle cx="52" cy="55" r="37"/><path d="M104 36c9-6 18 6 27 0s18 6 27 0 18 6 27 0 18 6 27 0M104 48c9-6 18 6 27 0s18 6 27 0 18 6 27 0 18 6 27 0M104 60c9-6 18 6 27 0s18 6 27 0 18 6 27 0 18 6 27 0M104 72c9-6 18 6 27 0s18 6 27 0 18 6 27 0 18 6 27 0"/></g><defs><path id="pmc" d="M52 55m-31 0a31 31 0 1 1 62 0a31 31 0 1 1-62 0"/></defs><text font-family="Archivo Narrow,Inter,sans-serif" font-size="8.5" letter-spacing="1.4" fill="currentColor"><textPath href="#pmc" startOffset="2%">NORTH POLE \u00b7 DEC 24 \u00b7 2026 \u00b7 AIR MAIL</textPath></text><text x="52" y="52" text-anchor="middle" font-family="Archivo Narrow,Inter,sans-serif" font-size="9" letter-spacing="1" fill="currentColor">DEC 24</text><text x="52" y="63" text-anchor="middle" font-family="Archivo Narrow,Inter,sans-serif" font-size="7.5" letter-spacing="1" fill="currentColor">11:58 PM</text></svg></span><div class="addr"><i>Santa Claus</i><i>The Workshop</i><i>North Pole</i></div></div><div><h3 class="serif">Your letter is on its way</h3><p class="small">Mailed to the North Pole with ${wish.length} wish${wish.length===1?'':'es'}. Santa reads every letter himself.</p><button type="button" class="btn alt" id="rwrite">Write another</button></div></div>`;{const si=sec.querySelector('.sentenv .sin');if(si&&img.naturalWidth)si.prepend(window.__engrave(1125,85,240,260,240,260))}toast('Letter mailed to the North Pole');$('#rwrite').onclick=()=>{act.doc()}}}
   paintPh(body);
   $('#callnow').onclick=()=>{close();visit(HOT[0]);act.santa()}})},
 radio:()=>{openRadio();if(!playing){try{play(station)}catch(e){}}},
 fire:()=>{if(game)return;if(!fireOn){fireOn=true;render();startCrackle();toast('Fire lit');return}startGame()},
 sackOpen:()=>{let w=[];try{w=(localStorage.getItem('sr-wish')||'').split('\n').map(s=>s.trim()).filter(Boolean)}catch(e){}
  open('Presents',`<h2>Santa made it</h2><p>${w.length?'He read your letter. In the sack: <b>'+w.slice(0,4).join('</b>, <b>')+'</b>.':'A sack of presents came down the chimney. Santa packs what you ask him for on the call.'}</p>
  <div class="row"><button class="btn" id="relight">Light the fire again</button><span class="small">The fireplace resets for the next round.</span></div>`,()=>{$('#relight').onclick=()=>{game=null;fireOn=true;if(soundOn)startCrackle();hud();close();render()}})},
 tree:()=>{win_.classList.add('side');open('Decorate the tree',`<p>Drag an ornament onto the tree, or click one and it hangs itself. Drag one off the tree to put it back.</p>
  <div class="obox" id="obox">${ORN.map((o,i)=>`<button class="card up" data-i="${i}" aria-label="${o[0]}" style="left:${OPOS[i][0]}%;top:${OPOS[i][1]}%"></button>`).join('')}</div>
  <div class="row"><button class="btn alt" id="lights">Lights: ${bulbNames[bulbMode]}</button><button class="btn alt" id="clear">Clear tree</button></div>
  <p class="small" id="ocount" style="margin-top:10px">${hung.length} ornament${hung.length===1?'':'s'} on the tree so far.</p>`,()=>{
  {const im=new Image();im.src='obox.jpg';const put=()=>$('#obox').prepend(dimg(im,900,540));im.complete&&im.naturalWidth?put():im.onload=put}
  drawSwatches();let ghost=null,gi=-1,moved=false,sx=0,sy=0;
  const treeHot=HOT.find(h=>h.poly);
  const end=e=>{if(!ghost)return;const g=ghost;ghost=null;g.remove();cv.classList.remove('drop');
   if(moved){const [px,py]=pos(e);const [x,y]=toScene(px,py);const i=gi;if(inPoly(treeHot.poly,x,y)){hang(x,y,{i,name:ORN[i][0]})}else toast('Drop it on the tree to hang it')}
   else hangAuto(gi)};
  const endAny=e=>{if(ghost)end(e);document.querySelectorAll('.ghost').forEach(g=>g.remove());cv.classList.remove('drop')};addEventListener('pointerup',endAny);addEventListener('blur',endAny);const prevClose=onClose;onClose=()=>{removeEventListener('pointerup',endAny);removeEventListener('blur',endAny);endAny();prevClose&&prevClose()};
  body.querySelectorAll('.card').forEach(b=>{b.onpointerdown=e=>{e.preventDefault();document.querySelectorAll('.ghost').forEach(g=>g.remove());ghost=null;gi=+b.dataset.i;moved=false;sx=e.clientX;sy=e.clientY;try{b.setPointerCapture(e.pointerId)}catch(_){}
    const c=b.querySelector('canvas');ghost=document.createElement('canvas');ghost.width=c.width;ghost.height=c.height;ghost.getContext('2d').drawImage(c,0,0);ghost.className='ghost';ghost.style.width=c.clientWidth+'px';ghost.style.height=c.clientHeight+'px';ghost.style.left=(e.clientX-c.clientWidth/2)+'px';ghost.style.top=(e.clientY-c.clientHeight*.3)+'px';document.body.appendChild(ghost);ghost.style.visibility='hidden'};
   b.onpointermove=e=>{if(!ghost)return;if(!moved&&Math.hypot(e.clientX-sx,e.clientY-sy)>5){moved=true;ghost.style.visibility='visible';cv.classList.add('drop')}if(moved){ghost.style.left=(e.clientX-ghost.clientWidth/2)+'px';ghost.style.top=(e.clientY-ghost.clientHeight*.3)+'px';const [x,y]=toScene(...pos(e));ghost.classList.toggle('ok',inPoly(treeHot.poly,x,y))}};
   b.onpointerup=b.onpointercancel=b.onlostpointercapture=end;b.onclick=e=>{e.preventDefault();if(e.detail===0&&!ghost)hangAuto(+b.dataset.i)}});
  $('#lights').onclick=e=>{bulbMode=(bulbMode+1)%bulbSets.length;render();e.target.textContent='Lights: '+bulbNames[bulbMode]};
  $('#clear').onclick=()=>{hung.length=0;saveHung();render();$('#ocount').textContent='0 ornaments on the tree so far.'}})},
 window:()=>{win_.classList.add('wide','outside');open('Outside the window',`<div class="out" id="out"><canvas id="oc" width="1200" height="800" aria-label="The snowy clearing outside Santa's window"></canvas><div class="olbl mono" id="olbl"></div><div class="obub" id="obub" hidden><div class="who mono" id="obwho"></div><div class="txt" id="obtxt"></div></div></div><div class="owho" id="owho" aria-label="Visitors"></div><p class="small" style="margin:8px 14px 12px">Click a visitor to talk. They answer live, the way Santa does, for about a minute each.</p>`,()=>{
  const c=$('#oc'),k=c.getContext('2d'),W=c.width,H=c.height,im=new Image();im.src='outside.jpg';let base=null,lights=[],raf=0,t=0,hv=null;
  const flakes=Array.from({length:RM?0:140},()=>({x:Math.random()*W,y:Math.random()*H,r:1+Math.random()*2.2,v:.6+Math.random()*1.1,d:Math.random()*6.3}));
  const WHO=[['Dasher, resting before the big night',8,14,30,66],['Frosty, keeping watch',51,44,20,37],['Clover and Biscuit',37,62,26,28],['Ember the fox, warming her paws',71,52,23,38],['A cardinal with a message',84,21,10,13],['The elves\u2019 cottage, lights still on',71,22,13,13],['A North Pole moon',59,2,15,17]];
  const build=()=>{base=dimg(im,W,H);const tc=document.createElement('canvas');tc.width=300;tc.height=200;const tk=tc.getContext('2d');tk.drawImage(im,0,0,300,200);const d=tk.getImageData(0,0,300,200).data;const pts=[];for(let y=0;y<200;y++)for(let x=0;x<300;x++){const i=(y*300+x)*4,r=d[i],g=d[i+1],b=d[i+2];if((r>225&&g>150&&b<130)||(r>215&&g<110&&b<110)){pts.push([x*4+2,y*4+2,g>150?0:1])}}
   for(let i=pts.length-1;i>0;i--){const j=Math.random()*(i+1)|0;[pts[i],pts[j]]=[pts[j],pts[i]]}lights=pts.slice(0,160).map(p=>({x:p[0],y:p[1],c:p[2],ph:Math.random()*6.3,sp:1.5+Math.random()*2.5}));
   const frame=()=>{t+=.016;k.drawImage(base,0,0);
    k.globalCompositeOperation='lighter';lights.forEach(l=>{const a=RM?.34:.18+.32*Math.max(0,Math.sin(t*l.sp+l.ph));k.fillStyle=l.c?`rgba(255,120,90,${a})`:`rgba(255,215,130,${a})`;k.beginPath();k.arc(l.x,l.y,6,0,6.3);k.fill()});
    const mg=.12+.05*Math.sin(t*.8);const g=k.createRadialGradient(W*.665,H*.1,20,W*.665,H*.1,170);g.addColorStop(0,`rgba(255,240,200,${mg})`);g.addColorStop(1,'rgba(255,240,200,0)');k.fillStyle=g;k.fillRect(W*.45,0,W*.45,H*.4);
    const cw=.25+.15*Math.sin(t*5.3)+.1*Math.sin(t*9.1);k.fillStyle=`rgba(255,200,120,${cw})`;k.beginPath();k.arc(W*.763,H*.3,10,0,6.3);k.fill();k.globalCompositeOperation='source-over';
    k.fillStyle='#fffaf0';flakes.forEach(f=>{f.y+=f.v;f.x+=Math.sin(t*1.2+f.d)*.4;if(f.y>H){f.y=-4;f.x=Math.random()*W}k.globalAlpha=.75;k.beginPath();k.arc(f.x,f.y,f.r,0,6.3);k.fill()});k.globalAlpha=1;
    if(hv){const [,x,y,w,hh]=hv;k.strokeStyle='rgba(255,107,138,.9)';k.lineWidth=3;k.setLineDash([12,8]);k.lineDashOffset=-t*40;k.strokeRect(x/100*W,y/100*H,w/100*W,hh/100*H);k.setLineDash([])}
    raf=requestAnimationFrame(frame)};frame()};
  im.complete&&im.naturalWidth?build():im.onload=build;
  const lbl=$('#olbl');c.onpointermove=e=>{const r=c.getBoundingClientRect(),px=(e.clientX-r.left)/r.width*100,py=(e.clientY-r.top)/r.height*100;hv=WHO.find(([,x,y,w,hh])=>px>=x&&px<=x+w&&py>=y&&py<=y+hh)||null;if(hv&&bub.hidden){lbl.textContent=hv[0]+'  ·  click to talk';lbl.style.display='block';lbl.style.left=Math.min(r.width-lbl.offsetWidth-8,e.clientX-r.left+14)+'px';lbl.style.top=(e.clientY-r.top-30)+'px'}else lbl.style.display='none'};c.onpointerleave=()=>{hv=null;lbl.style.display='none'};
  const SAY=[['Oh, hi there! So glad you came by. I\u2019m Dasher. Are you getting excited for Christmas Eve?','Want to know a secret? I always get butterflies before the big flight. Santa says that\u2019s normal.','Thanks for stopping to say hello. You\u2019d be surprised how few people do!','I hope you get everything on your list. If you were kind this year, I have a good feeling about it.'],
   ['Hello, friend! I\u2019m Frosty. Isn\u2019t it a beautiful night out here?','Come stand with me a minute. The stars are extra bright tonight.','I\u2019ve been keeping an eye out for Santa\u2019s sleigh. I\u2019ll wave when I see it, I promise.','Stay warm in there! I\u2019m perfectly happy out here, as you can imagine.'],
   ['Clover: Hi! Biscuit: Hi hi! We\u2019re so happy you found us.','Clover: We love your window. Biscuit: We love the lights in it even more!','Clover: Biscuit wants to know if you have cookies. Biscuit: I do want to know that.','Clover: Merry Christmas from both of us! Biscuit: And a cozy night too!'],
   ['Well hello! I\u2019m Ember. It\u2019s so nice to see a friendly face at the window.','I found the warmest spot by the trees. Come see it sometime, I\u2019ll save you a seat.','The elves gave me this scarf. Isn\u2019t it lovely? I feel very fancy.','Thank you for the chat. It made my evening. Sweet dreams tonight!'],
   ['Hello, hello! I\u2019m carrying a little message just for you: you\u2019re doing great.','Santa asked me to tell everyone the sleigh is on schedule. Happy Christmas!','I love visiting your window. Your tree looks wonderful from out here.'],
   ['The elves say hello from the cottage! They\u2019re wrapping the last presents and singing.','There\u2019s cocoa on the stove in here. We\u2019re saving a mug for you.','The lights stay on all night tonight. Everyone is too excited to sleep!'],
   ['Good evening! I\u2019m lighting the way for Santa tonight. Lovely to meet you.','From up here your window looks like the coziest spot in the whole North Pole.','Rest well tonight. I\u2019ll keep watch over everyone until morning.']];
  const VOICE=[[.85,.92],[.95,.95],[1.25,1.08],[1.1,1.02],[1.3,1.1],[1,1],[.9,.88]];const pickVoice=i=>{try{const all=speechSynthesis.getVoices().filter(v=>/^en/i.test(v.lang)&&!/compact|eloquence|zarvox|albert|bad news|bells|boing|bubbles|cellos|deranged|good news|hysterical|pipe|trinoids|whisper|wobble|junior|ralph|fred|kathy|princess|jester|organ|superstar|rocko|shelley|grandma|grandpa|sandy|flo|reed/i.test(v.name));const good=all.filter(v=>/premium|enhanced|natural|neural|google|aria|samantha|daniel|karen|moira|tessa|ava|allison|susan|tom|zoe|evan|nathan|oliver|alex/i.test(v.name));const pool=good.length?good:all;return pool.length?pool[i%pool.length]:null}catch(_){return null}};const said=SAY.map(()=>0);
  const bub=$('#obub'),bwho=$('#obwho'),btxt=$('#obtxt');let typer=0,hider=0;
  const say=(i,e)=>{const w=WHO[i],line=SAY[i][said[i]++%SAY[i].length];const r=c.getBoundingClientRect();bwho.textContent=w[0].split(',')[0];btxt.textContent='';bub.hidden=false;lbl.style.display='none';bub.classList.remove('flip');
   const cxp=(w[1]+w[3]/2)/100*r.width;let left=cxp-bub.offsetWidth/2;left=Math.max(8,Math.min(r.width-bub.offsetWidth-8,left));bub.style.left=left+'px';let top=(w[2]+w[4]*.28)/100*r.height-bub.offsetHeight-14;if(top<8)top=8;bub.style.top=top+'px';bub.style.setProperty('--tail',(cxp-left)+'px');
   clearInterval(typer);clearTimeout(hider);let n=0;typer=setInterval(()=>{n++;btxt.textContent=line.slice(0,n);if(n>=line.length){clearInterval(typer);hider=setTimeout(()=>{bub.hidden=true},3800)}},28);
   if(soundOn&&'speechSynthesis'in window){try{speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(line.replace(/^\w+: /,'').replace(/\. \w+: /g,'. '));const vc=pickVoice(i);if(vc)u.voice=vc;u.pitch=VOICE[i][0];u.rate=VOICE[i][1];u.volume=.8;speechSynthesis.speak(u)}catch(_){}}};
  /* Tavus hook: localStorage sr-tavus = {"0":"<deployment-id>",...} per visitor index. When set, a click mounts a live <tavus-embed> (audio first, camera off) instead of the canned line. */
  let TV={};try{TV=JSON.parse(localStorage.getItem('sr-tavus')||'{}')}catch(_){}
  const ANIM_DEP='53ad9575-84fa-4b7b-b9b5-51cda06b5ff2';
  const live=(i)=>{const id=TV[i]||ANIM_DEP;if(!id)return false;let box=$('#tvbox');if(!box){box=document.createElement('div');box.id='tvbox';box.className='tvbox';$('#out').appendChild(box)}box.innerHTML='';const w=WHO[i],name=w[0].split(',')[0].replace(/^A |^The /,'');
   const hd=document.createElement('div');hd.className='who mono';hd.innerHTML='<span>'+name+' &middot; live</span>';const x=document.createElement('button');x.className='tvx';x.setAttribute('aria-label','End the chat');x.innerHTML='<svg viewBox="0 0 14 13" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><path d="M2.6 2.1l8.8 8.8M11.4 2.1l-8.8 8.8"/></svg>';hd.appendChild(x);box.appendChild(hd);
   const fr=document.createElement('div');fr.className='tvfr';const el=document.createElement('tavus-embed');el.setAttribute('deployment-id',id);el.setAttribute('camera-on-start','off');el.setAttribute('layout','inline');el.setAttribute('conversational-context','For this call you are '+w[0]+'. The caller clicked you in the painted scene outside Santa\u2019s window. Greet them as '+name+' in one short sentence, then ask their name.');el.setAttribute('custom-greeting',SAY[i][0]);fr.appendChild(el);
   const ov=document.createElement('div');ov.className='tvov';ov.hidden=true;const pc=document.createElement('canvas');pc.className='pic';pc.width=360;pc.height=203;ov.appendChild(pc);const sn=document.createElement('canvas');sn.className='snow';sn.width=360;sn.height=203;ov.appendChild(sn);const tag=document.createElement('span');tag.className='mono';tag.textContent=name+' hears you \u00b7 just talk';ov.appendChild(tag);fr.appendChild(ov);box.appendChild(fr);const bar=document.createElement('div');bar.className='tvbar';bar.innerHTML='<button class="btn" id="tvend">End chat</button><span class="small">Just talk. Say goodbye or press End chat when you are done. Calls last about a minute.</span>';box.appendChild(bar);
   const paint=()=>{const k=pc.getContext('2d');const sx=w[1]/100*c.width,sy=w[2]/100*c.height,sw=w[3]/100*c.width,sh=w[4]/100*c.height;const r=Math.max(pc.width/sw,pc.height/sh);const dw=sw*r,dh=sh*r;k.imageSmoothingEnabled=false;k.drawImage(c,sx,sy,sw,sh,(pc.width-dw)/2,(pc.height-dh)/2,dw,dh)};
   let snowT=null;const flakes=Array.from({length:40},()=>({x:Math.random()*360,y:Math.random()*203,v:.25+Math.random()*.5,r:.6+Math.random()*1.2}));const snowLoop=()=>{if(!box.isConnected||ov.hidden){snowT=null;return}const k=sn.getContext('2d');k.clearRect(0,0,360,203);k.fillStyle='rgba(255,255,255,.85)';flakes.forEach(f=>{f.y+=f.v;f.x+=Math.sin(f.y/22)*.2;if(f.y>203){f.y=-2;f.x=Math.random()*360}k.beginPath();k.arc(f.x,f.y,f.r,0,7);k.fill()});snowT=requestAnimationFrame(snowLoop)};const end=()=>{box.remove();if(resumeAfterCall){resumeAfterCall=false;try{play(station)}catch(_){}}};x.onclick=end;bar.querySelector('#tvend').onclick=()=>{end();toast(name+' waves goodbye')};
   el.addEventListener('tavus:conversation-started',()=>{paint();ov.hidden=false;if(!RM&&!snowT)snowLoop();if(playing){resumeAfterCall=true;stopMusic()}});
   el.addEventListener('tavus:conversation-ended',()=>{ov.hidden=true});el.addEventListener('tavus:error',e=>{toast('The North Pole line is busy ('+((e.detail||{}).code||'error')+')')});
   if(!document.querySelector('script[data-tavus]')){const sc=document.createElement('script');sc.src='https://unpkg.com/@tavus/embed@latest';sc.dataset.tavus='1';sc.onerror=()=>toast('The Tavus call script could not load here');document.head.appendChild(sc)}return true};
  c.onclick=e=>{if(hv){const i=WHO.indexOf(hv);if(!live(i))say(i,e)}else{bub.hidden=true;clearInterval(typer)}};
  {const row=$('#owho');WHO.forEach((w,i)=>{const b=document.createElement('button');b.type='button';b.textContent=w[0].split(',')[0].replace(/^A |^The /,'');b.setAttribute('aria-label','Talk to '+w[0].split(',')[0]);b.onclick=()=>{if(!live(i))say(i)};row.appendChild(b)})}

  onClose=()=>{const tb=$('#tvbox');if(tb){tb.remove();if(resumeAfterCall){resumeAfterCall=false;try{play(station)}catch(_){}}}cancelAnimationFrame(raf);clearInterval(typer);clearTimeout(hider);try{speechSynthesis.cancel()}catch(_){}}})},
 games:()=>{win_.classList.add('games');open('Games',`<div class="gpile" id="gpile"></div><p class="small" style="margin:8px 0 0;text-align:center">Click a box to play. &uarr;&darr; and Enter work too.</p>`,()=>{
  let cur=0;const rows=[];const im=new Image();im.src='stack2.jpg';const pile=$('#gpile');
  const BANDS=[[1.3,21.6,7,86.5],[22.9,18.8,4.5,90],[41.6,18.1,4.7,92.3],[59.7,18.4,2.8,92.8],[78.1,19.6,1,97]];
  const set=i=>{cur=(i+rows.length)%rows.length;rows.forEach((r,j)=>r.classList.toggle('on',j===cur))};
  const SW=820,SH=925;const paint=()=>{const cv=document.createElement('canvas');cv.width=SW;cv.height=SH;const k=cv.getContext('2d');k.drawImage(im,0,0,SW,SH);
   GAMES.forEach((g,i)=>{const [t,h,l,w]=BANDS[i];const bx=(l+w)/100*SW,by=t/100*SH,bh=h/100*SH;const hi=best(g.k),pl=played.has(g.k);
    const tag=(x,y,rot,w,h,draw)=>{k.save();k.translate(x,y);k.rotate(rot);k.shadowColor='rgba(20,2,6,.5)';k.shadowBlur=4;k.shadowOffsetX=2;k.shadowOffsetY=3;
     const g=k.createLinearGradient(-w/2,-h/2,w/2,h/2);g.addColorStop(0,'#fbf6ea');g.addColorStop(1,'#eadfc5');k.fillStyle=g;k.beginPath();k.roundRect(-w/2,-h/2,w,h,4);k.fill();
     k.shadowColor='transparent';k.strokeStyle='rgba(120,95,60,.45)';k.lineWidth=1;k.stroke();k.fillStyle='#b8262e';k.textAlign='center';draw();k.restore()};
    const y0=by+bh*(i?.3:.36)+8;
    if(hi)tag(bx-84,y0,-.06,124,46,()=>{k.textBaseline='alphabetic';k.font='500 11px "Archivo Narrow","Arial Narrow",sans-serif';k.fillText('BEST SCORE',0,-6);k.font='700 23px "Archivo Narrow","Arial Narrow",sans-serif';k.fillText(String(hi),0,16)});
    if(pl)tag(l/100*SW+50,y0+4,-.08,78,30,()=>{k.textBaseline='middle';k.font='500 15px "Archivo Narrow","Arial Narrow",sans-serif';k.fillText('PLAYED',0,1)})});
   return cv};
  const build=()=>{pile.prepend(dimg(paint(),820,925));GAMES.forEach((g,i)=>{const [t,h,l,w]=BANDS[i];const b=document.createElement('button');b.className='gb'+(played.has(g.k)?' done':'');b.style.cssText=`top:${t}%;height:${h}%;left:${l}%;width:${w}%`;b.setAttribute('aria-label',g.t+(played.has(g.k)?', played':''));
   
   b.onclick=()=>{b.animate([{transform:'translateY(0)'},{transform:'translateY(-26px) rotate(-2deg)',opacity:.3}],{duration:380,easing:'ease-in'});setTimeout(()=>{markPlayed(g.k);g.open()},360)};b.onmouseenter=()=>set(i);b.onfocus=()=>set(i);pile.appendChild(b);rows.push(b)});set(0);rows[0].focus()};
  const go=()=>document.fonts.load('700 20px "Archivo Narrow"').then(()=>document.fonts.load('500 9px "Archivo Narrow"')).then(build,build);im.complete&&im.naturalWidth?go():im.onload=go;
  const key=e=>{if(!win_.classList.contains('open')||!$('#gpile'))return removeEventListener('keydown',key);if(!rows.length)return;if(e.code==='ArrowDown'){e.preventDefault();set(cur+1)}else if(e.code==='ArrowUp'){e.preventDefault();set(cur-1)}else if(e.code==='Enter'||e.code==='Space'){e.preventDefault();rows[cur].click()}};addEventListener('keydown',key);onClose=()=>removeEventListener('keydown',key)})},
 match:()=>arcade('Jingle match','Turn two over and find the pairs.',matchGame,330),
 run:()=>arcade('Reindeer run','',runGame),
 sleigh:()=>arcade('Sleigh ride','',sleighGame),
 drop:()=>arcade('Present drop','Move the sack with the mouse, finger or arrow keys. Catch the presents, leave the coal.',dropGame),
 find:()=>arcade('Find Santa','He is the one in the red hat with the white beard. Click him.',findGame,360)
};
const GAMES=[{k:'run',t:'Reindeer run',d:'Jump the snowmen and trees',band:[0.8,21.4],open:()=>act.run()},{k:'sleigh',t:'Sleigh ride',d:'Fly between the chimneys',band:[22.2,18.5],open:()=>act.sleigh()},{k:'drop',t:'Present drop',d:'Catch the presents, leave the coal',band:[40.7,18.6],open:()=>act.drop()},{k:'find',t:'Find Santa',d:'Spot him in the crowd',band:[59.3,19.7],open:()=>act.find()},{k:'match',t:'Jingle match',d:'Find the pairs',band:[79,20.2],open:()=>act.match()}];
const best=k=>{try{return +localStorage.getItem('sr-best-'+k)||0}catch(e){return 0}};
const setBest=(k,v,lower)=>{const b=best(k);if(!b||(lower?v<b:v>b)){try{localStorage.setItem('sr-best-'+k,v)}catch(e){}return true}return false};

/* ---------- small arcade games drawn on a canvas in the window, in Tavus's pixel style ---------- */
let cur=null;
const arcade=(title,help,fn,h)=>{win_.classList.add('arcade');open(title,`<div class="arc"><canvas id="ac" width="640" height="${h||300}" tabindex="0" aria-label="${title} game"></canvas></div>${help?`<p class="small">${help}</p>`:''}`,()=>{const c=$('#ac');c.focus();cur={fn,h:h||300,stop:fn(c)};onClose=()=>{cur&&cur.stop();cur=null;if(document.fullscreenElement)document.exitFullscreen().catch(()=>{})}})};
const refit=()=>{const c=$('#ac');if(!cur||!c)return;cur.stop();const arc=c.parentElement;if(win_.classList.contains('max')){const aw=arc.clientWidth||640,ah=Math.max(240,(document.fullscreenElement?innerHeight:innerHeight-16)-arc.getBoundingClientRect().top-24);c.height=Math.max(240,Math.min(720,Math.round(640*ah/aw)))}else c.height=cur.h;cur.stop=cur.fn(c);c.focus()};
addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement&&win_.classList.contains('max')){win_.classList.remove('max');setTimeout(refit,60)}});
$('#allg').onclick=()=>{close();act.games()};
$('#fs').onclick=()=>{const on=win_.classList.toggle('max');let p=Promise.resolve();if(on&&win_.requestFullscreen)p=win_.requestFullscreen().catch(()=>{});else if(!on&&document.fullscreenElement)p=document.exitFullscreen().catch(()=>{});p.then(()=>setTimeout(refit,80))};
const INK='#140206',PINK='#ff6b8a',GRN='#5be35b',CREAM='#ebe4d6',SKIN='#f3c9a8',PEACH='#f3b6a0';
const PAL={'#':INK,P:PINK,G:GRN,W:'#fff',S:SKIN,K:PEACH,X:'#bdb5a8'};
const PIX=(rows,pal)=>{pal=Object.assign({},PAL,pal||{});const h=rows.length,w=rows[0].length;const c=document.createElement('canvas');c.width=w;c.height=h;const k=c.getContext('2d');rows.forEach((r,y)=>{for(let x=0;x<w;x++){const ch=r[x];if(pal[ch])k.fillStyle=pal[ch],k.fillRect(x,y,1,1)}});return c};
const DEER_ROWS=[
"............#..#..",
"............#..#..",
"............####..",
".............#....",
"............####..",
"............#W##P.",
"............####..",
"............##....",
"...#........##....",
"..############....",
"..############....",
"..############....",
"..############....",
"...##.##...##.##..",
"...##.##...##.##..",
"...##.##...##.##..",
"...##.##...##.##..",
"...##.##...##.##..",
"...##.##...##.##.."];
const DEER_ROWS2=DEER_ROWS.slice(0,13).concat(["...##.##...##.##..","...##.##...##.##..","...##.##...##.##..","...##.##...##.##..","......##......##..","......##......##.."]);
const DEER=PIX(DEER_ROWS),DEER2=PIX(DEER_ROWS2);
const TREE=PIX(["....G....","...GGG...","..GGGGG..","...GGG...","..GGGGG..",".GGGGGGG.","..GGGGG..",".GGGGGGG.","GGGGGGGGG","....#....","....#...."]);
const giftRows=["..C..C..","...CC...","CCCCCCCC","#..CC..#","#..CC..#","CCCCCCCC","#..CC..#","########"];
const GIFT=PIX(giftRows,{C:PINK}),GIFT2=PIX(giftRows,{C:GRN});
const FLAKE=PIX(["W...W...W",".W..W..W.","..W.W.W..","...WWW...","WWWWWWWWW","...WWW...","..W.W.W..",".W..W..W.","W...W...W"]);
const outlined=sp=>{const c=document.createElement('canvas');c.width=sp.width+2;c.height=sp.height+2;const k=c.getContext('2d');[[0,1],[2,1],[1,0],[1,2],[0,0],[2,0],[0,2],[2,2]].forEach(([dx,dy])=>k.drawImage(sp,dx,dy));k.globalCompositeOperation='source-in';k.fillStyle=INK;k.fillRect(0,0,c.width,c.height);k.globalCompositeOperation='source-over';k.drawImage(sp,1,1);c.src=sp;return c};
const SNOWMAN=PIX(["....####....","....####....","..########..","...WWWWWW...","..WW#WW#WW..","..WWWWWWWW..","..PPPPPPPP..","...PWWWWP...","..WWWWWWWW..",".WWWW#WWWWW.",".WWWWWWWWWW.",".WWWW#WWWWW.",".WWWWWWWWWW.","..WWWWWWWW..","...WWWWWW..."]);
const COAL=PIX(["..####..",".######.","########","########","########",".######.","..####.."]);
const HEART=PIX([".PP..PP.","PPPPPPPP","PPPPPPPP","PPPPPPPP",".PPPPPP.","..PPPP..","...PP..."]),HEART0=PIX([".XX..XX.","XXXXXXXX","XXXXXXXX","XXXXXXXX",".XXXXXX.","..XXXX..","...XX..."]);
const SACK=PIX(["......##..##......",".....#PP##GG#.....","....#PWWP#GWG#....","....#PPPP#GGG#....","....##########....",".....#KKKKKK#.....","....#K#KKKK#K#....","...#KK######KK#...","..#KKKKKKKKKKKK#..",".#KKKKKKKKKKKKKK#.",".#KKKK#KKKKKKKKK#.",".#KKKKKKKKKKK#KK#.",".#KKKKKKKKKKKKKK#.",".#KKKKKKKKKKKKKK#.","..#KKKKKKKKKKKK#..","...############..."]);
const SLEIGH=PIX([
"..............PPP...............",
".............PPPPP..............",
".............WWWWW..............",
".............SS#S...............",
"......GG.....WWWW...............",
".....GGGG....WWW................",
"....GGGGGG..PPPPPP..............",
"...GGGGGGGG.PPPPPP........##....",
"#PPPPPPPPPPPPPPPPPPPPPPPP##.....",
"#PPPPPPPPPPPPPPPPPPPPPPP#.......",
"#PPPPPPPPPPPPPPPPPPPPPP#........",
"##PPPPPPPPPPPPPPPPPPPP##........",
".##PPPPPPPPPPPPPPPPPP##.........",
"...#.................#..........",
"...###################..........",
"..........#......#.............."]);
const folkRows=(hat,beard)=>["....."+hat+"......","...."+hat+hat+hat+".....","..."+hat+hat+hat+hat+hat+"....",".."+hat+hat+hat+hat+hat+hat+hat+"...","."+(beard?'W':hat).repeat(9)+"..","..SSSSSSS...","..S#SSS#S...",beard?"..WWWWWWW...":"..SSSSSSS...",beard?"...WWWWW....":"..RRRRRRR...",".RRRRRRRRR..","..RRRRRRR...","..RRRRRRR...","..##...##...","..##...##..."];
const ELF_P=PIX(folkRows('G'),{R:PINK}),ELF_G=PIX(folkRows('G'),{R:GRN}),PINKHAT=PIX(folkRows('P'),{R:PINK}),SANTA=PIX(folkRows('P',true),{R:PINK});
const ICO={fs:'<svg width="14" height="13" viewBox="0 0 14 13" fill="none" aria-hidden="true"><path d="M1.6 4.7V1.6h3.3M9.1 1.6h3.3v3.1M12.4 8.3v3.1H9.1M4.9 11.4H1.6V8.3" stroke="#140206" stroke-width="1.05"/></svg>',back:'<svg width="14" height="13" viewBox="0 0 14 13" fill="none" aria-hidden="true"><path d="M12.2 6.5H2.2M6 2.7L2.2 6.5 6 10.3" stroke="#140206" stroke-width="1.05"/></svg>',x:'<svg width="14" height="13" viewBox="0 0 14 13" fill="none" aria-hidden="true"><path d="M2.6 2.1l8.8 8.8M11.4 2.1l-8.8 8.8" stroke="#140206" stroke-width="1.05"/></svg>'};
[['#fs',ICO.fs],['#allg',ICO.back],['#x',ICO.x],['#rx',ICO.x],['#hudx',ICO.x]].forEach(([q,svg])=>{$(q).innerHTML=svg});
const AF='"Archivo Narrow","Arial Narrow",sans-serif';
const ghud=(k,W,txt)=>{k.fillStyle=INK;k.textAlign='right';k.font='14px '+AF;k.fillText(txt,W-12,22)};
const sceneOverlay=(k,W,H,big,small)=>{k.font='400 32px "Instrument Serif",Georgia,serif';const bw=Math.max(300,k.measureText(big).width+70,(k.font='15px Inter,sans-serif',k.measureText(small).width+60),(k.font='400 32px "Instrument Serif",Georgia,serif',0));k.fillStyle='#f6efe2';k.fillRect(W/2-bw/2,H/2-52,bw,104);k.strokeStyle=PINK;k.lineWidth=4;k.strokeRect(W/2-bw/2,H/2-52,bw,104);k.lineWidth=1;k.strokeStyle=INK;k.strokeRect(W/2-bw/2+6,H/2-46,bw-12,92);k.fillStyle=INK;k.textAlign='center';k.fillText(big,W/2,H/2-4);k.font='15px Inter,sans-serif';k.fillText(small,W/2,H/2+28)};
const snow=(W,H,n)=>{const f=[];for(let i=0;i<n;i++)f.push([Math.random()*W,Math.random()*H,1+Math.random()*2]);return f};
const drawSnow=(k,f,W,H,dx)=>{k.fillStyle='#fff';f.forEach(s=>{s[1]+=s[2]*.4;s[0]-=dx||0;if(s[1]>H)s[1]=0;if(s[0]<0)s[0]=W;k.fillRect(s[0],s[1],s[2],s[2])})};
const ground=(k,W,G,x)=>{k.fillStyle=INK;k.fillRect(0,G,W,3);for(let i=0;i<8;i++)k.fillRect(((i*97-x*1.5)%W+W)%W,G+10+(i%3)*4,20+i*3,2)};
const runGame=c=>{const k=c.getContext('2d'),W=c.width,H=c.height,G=H-60;let st='idle',x=0,vy=0,y=0,sp=5,sc=0,obs=[],raf,t=0,want=0,overAt=0;const fl=snow(W,G,40);k.imageSmoothingEnabled=false;
 const start=()=>{st='run';sc=0;obs=[];sp=5;y=0;vy=0;x=0};
 const jump=()=>{if(st==='run'){if(y===0)vy=-11;else want=t}else if(st==='idle'||t-overAt>30)start()};
 const key=e=>{if(e.code==='Space'||e.code==='ArrowUp'){e.preventDefault();if(!e.repeat)jump()}};addEventListener('keydown',key);c.onpointerdown=e=>{e.preventDefault();jump()};
 const frame=()=>{t++;k.fillStyle=CREAM;k.fillRect(0,0,W,H);drawSnow(k,fl,W,G,sp*.1);ground(k,W,G,x);
  if(st==='run'){x+=sp;sc=Math.floor(x/12);sp+=.0015;vy+=.55;y=Math.min(0,y+vy);if(y===0){vy=0;if(t-want<10){want=0;vy=-11}}
   if(!obs.length||obs[obs.length-1].x<W-240-Math.random()*320)obs.push({x:W+20,t:Math.random()<.5?2:Math.random()<.5?1:0});obs.forEach(o=>o.x-=sp);obs=obs.filter(o=>o.x>-40);
   obs.forEach(o=>{const hb=o.t===1?-40:o.t===2?-54:-22,ow=o.t===1?36:o.t===2?48:28;if(o.x<106&&o.x+ow>72&&y>hb){st='over';overAt=t;k.nb=setBest('run',sc)}})}
  obs.forEach(o=>o.t===1?k.drawImage(TREE,o.x,G-44,36,44):o.t===2?k.drawImage(SNOWMAN,o.x,G-60,48,60):k.drawImage(GIFT,o.x,G-28,28,28));
  const d=(st==='run'&&y===0&&(t>>3)&1)?DEER2:DEER;k.drawImage(d,62,G-57+y,54,57);
  ghud(k,W,(best('run')?'BEST '+best('run')+'   ':'')+sc);
  if(st==='idle')sceneOverlay(k,W,H,'Reindeer run','Space to jump.');if(st==='over')sceneOverlay(k,W,H,(k.nb?'New best: ':'Game over: ')+sc,'Space to run again.');
  raf=requestAnimationFrame(frame)};frame();
 return()=>{cancelAnimationFrame(raf);removeEventListener('keydown',key)}};
const candy=(k,x,w,h)=>{const r=w/2;k.save();k.beginPath();k.moveTo(x,0);k.lineTo(x,h-r);k.arc(x+r,h-r,r,Math.PI,0,true);k.lineTo(x+w,0);k.closePath();k.clip();k.fillStyle='#fff';k.fillRect(x,0,w,h);k.fillStyle=PINK;const P=30;for(let i=-h-P;i<h+w;i+=P){k.beginPath();k.moveTo(x+i,0);k.lineTo(x+i+P/2,0);k.lineTo(x+i+P/2+h,h);k.lineTo(x+i+h,h);k.fill()}k.restore();k.beginPath();k.moveTo(x,-2);k.lineTo(x,h-r);k.arc(x+r,h-r,r,Math.PI,0,true);k.lineTo(x+w,-2);k.lineWidth=5;k.strokeStyle=INK;k.stroke();k.lineWidth=1};
const chimney=(k,x,y,w,H)=>{k.fillStyle=PINK;k.fillRect(x,y,w,H-y);k.save();k.beginPath();k.rect(x,y,w,H-y);k.clip();k.fillStyle=INK;const BH=18,BW=36;for(let r=y+8,row=0;r<H;r+=BH,row++){k.fillRect(x,r,w,3);const off=row%2?BW/2:0;for(let b=x+off;b<x+w;b+=BW)k.fillRect(b,r-BH,3,BH)}k.restore();k.fillStyle=INK;k.fillRect(x,y,4,H-y);k.fillRect(x+w-4,y,4,H-y);k.fillStyle='#fff';k.fillRect(x-6,y-12,w+12,12);k.fillStyle=INK;k.fillRect(x-6,y-12,w+12,3);k.fillRect(x-6,y-3,w+12,4);k.fillRect(x-6,y-12,3,12);k.fillRect(x+w+3,y-12,3,12)};
const sleighGame=c=>{const k=c.getContext('2d'),W=c.width,H=c.height,G=H-30;let st='demo',y=H/2-20,sc=0,pipes=[],raf,t=0,x=0,overAt=0,keys={},ptr=null,lit={};const fl=snow(W,G,40);k.imageSmoothingEnabled=false;const SX=110,SW=96,SH=48,SPD=2.2,BOOST=4,VS=3;
 const start=()=>{st='run';sc=0;pipes=[];y=H/2-20;x=0;t=0};
 const KEYS=['ArrowRight','ArrowUp','ArrowDown','ArrowLeft','Space'];const ALT={KeyW:'ArrowUp',KeyS:'ArrowDown',KeyD:'ArrowRight',KeyA:'ArrowLeft'};
 const key=e=>{const code=ALT[e.code]||e.code;if(!KEYS.includes(code))return;e.preventDefault();keys[code]=e.type==='keydown';if(e.type==='keydown'&&!e.repeat&&st!=='run'&&(st==='demo'||t-overAt>30))start()};addEventListener('keydown',key);addEventListener('keyup',key);
 const PAD=[['ArrowUp',16,14],['ArrowDown',16,50],['ArrowRight',54,32]];const padAt=e=>{const r=c.getBoundingClientRect(),px=(e.clientX-r.left)/r.width*W,py=(e.clientY-r.top)/r.height*H;return PAD.find(([k2,x2,y2])=>px>=x2-4&&px<=x2+34&&py>=y2-4&&py<=y2+30)};let padKey=null;
 c.onpointerdown=e=>{e.preventDefault();try{c.setPointerCapture(e.pointerId)}catch(_){}const p=padAt(e);if(p){padKey=p[0];keys[padKey]=true}else ptr=e;if(st!=='run'&&(st==='demo'||t-overAt>30))start()};c.onpointermove=e=>{if(ptr)ptr=e};c.onpointerup=c.onpointercancel=c.onpointerleave=()=>{ptr=null;if(padKey){keys[padKey]=false;padKey=null}};
 const spawn=()=>{if(!pipes.length||pipes[pipes.length-1].x<W-300){const gap=92+Math.random()*24,top=26+Math.random()*(G-gap-52);pipes.push({x:W+10,top,bot:top+gap,w:50,n:0})}};
 const keycap=(kx,ky,glyph,on)=>{k.fillStyle=on?PINK:'#fff';k.fillRect(kx,ky,30,26);k.fillStyle=INK;k.fillRect(kx,ky,30,2);k.fillRect(kx,ky+24,30,3);k.fillRect(kx,ky,2,26);k.fillRect(kx+28,ky,3,26);k.fillStyle=on?'#fff':INK;k.font='bold 15px Inter,sans-serif';k.textAlign='center';k.textBaseline='middle';k.fillText(glyph,kx+15,ky+13);k.textBaseline='alphabetic'};
 const frame=()=>{t++;let sp=0,vy=0;
  if(st==='demo'){sp=2.4;spawn();const nx=pipes.find(p=>p.x+p.w>SX-SW/2);const target=nx?(nx.top+nx.bot)/2-SH/2:H/2-20;const d=target-y;vy=Math.max(-2.4,Math.min(2.4,d));lit={ArrowRight:true,ArrowUp:vy<-.4,ArrowDown:vy>.4}}
  if(st==='run'){const px=ptr?(ptr.offsetY*(H/c.clientHeight)):null;sp=keys.ArrowRight?BOOST:keys.ArrowLeft?SPD*.6:SPD;vy=(keys.ArrowUp||keys.Space)?-VS:keys.ArrowDown?VS:px!=null?Math.max(-VS,Math.min(VS,(px-SH/2-y)*.2)):0;lit={ArrowRight:keys.ArrowRight,ArrowUp:vy<0,ArrowDown:vy>0}}
  k.fillStyle=CREAM;k.fillRect(0,0,W,H);drawSnow(k,fl,W,G,sp*.2);ground(k,W,G,x);
  if(st!=='over'){x+=sp;y=Math.max(0,Math.min(G-SH,y+vy));if(sp>0)spawn();pipes.forEach(p=>{p.x-=sp;if(!p.n&&p.x+p.w<SX){p.n=1;if(st==='run')sc++}});pipes=pipes.filter(p=>p.x>-40);
   if(st==='run'){const bx=SX-SW/2+12,bx2=SX+SW/2-12,by=y+6,by2=y+SH-6;const hit=pipes.some(p=>p.x<bx2&&p.x+p.w>bx&&(by<p.top||by2>p.bot));if(hit){st='over';overAt=t;k.nb=setBest('sleigh',sc)}}}
  pipes.forEach(p=>{candy(k,p.x,p.w,p.top);chimney(k,p.x-6,p.bot,p.w+12,G)});
  k.save();k.translate(SX,y+SH/2);k.rotate(Math.max(-.15,Math.min(.15,vy*.04)));k.drawImage(SLEIGH,-SW/2,-SH/2,SW,SH);k.restore();
  if(st!=='demo')ghud(k,W,(best('sleigh')?'BEST '+best('sleigh')+'   ':'')+sc);
  if(st==='demo'){k.fillStyle='rgba(235,228,214,.45)';k.fillRect(0,0,W,H);const bw=440,bh=124,bx=W/2-bw/2,by=H/2-bh/2-10;k.fillStyle='#f6efe2';k.fillRect(bx,by,bw,bh);k.strokeStyle=PINK;k.lineWidth=4;k.strokeRect(bx,by,bw,bh);k.lineWidth=1;k.strokeStyle=INK;k.strokeRect(bx+6,by+6,bw-12,bh-12);
   k.fillStyle=INK;k.textAlign='center';k.font='400 28px "Instrument Serif",Georgia,serif';k.fillText('Sleigh ride',W/2,by+40);k.font='12px Inter,sans-serif';k.fillText('\u2191 \u2193 or W S steer. Hold \u2192 to go faster. Any key or tap starts.',W/2,by+62);
   keycap(W/2-64,by+80,'\u2191',lit.ArrowUp);keycap(W/2-30,by+80,'\u2193',lit.ArrowDown);keycap(W/2+18,by+80,'\u2192',lit.ArrowRight)}
  if(st==='run'){k.globalAlpha=t<150?1:.55;PAD.forEach(([k2,x2,y2])=>keycap(x2,y2,k2==='ArrowUp'?'\u2191':k2==='ArrowDown'?'\u2193':'\u2192',lit[k2]));k.globalAlpha=1}
  if(st==='over')sceneOverlay(k,W,H,(k.nb?'New best: ':'Game over: ')+sc,'Press any arrow to fly again.');
  raf=requestAnimationFrame(frame)};frame();
 return()=>{cancelAnimationFrame(raf);removeEventListener('keydown',key);removeEventListener('keyup',key)}};
const dropGame=c=>{const k=c.getContext('2d'),W=c.width,H=c.height,G=H-14;let st='idle',sx=W/2,items=[],sc=0,lives=3,raf,t=0,keys={},shake=0;const fl=snow(W,G,30);k.imageSmoothingEnabled=false;
 const start=()=>{st='run';sc=0;lives=3;items=[];t=0};
 const key=e=>{if(e.code==='ArrowLeft'||e.code==='ArrowRight')keys[e.code]=e.type==='keydown';if(e.type==='keydown'&&e.code==='Space'&&st!=='run'){e.preventDefault();start()}};addEventListener('keydown',key);addEventListener('keyup',key);
 c.onpointermove=e=>{const r=c.getBoundingClientRect();sx=(e.clientX-r.left)/r.width*W};c.onpointerdown=e=>{if(st!=='run')start();else c.onpointermove(e)};
 const frame=()=>{t++;k.fillStyle=CREAM;k.fillRect(0,0,W,H);drawSnow(k,fl,W,G);k.fillStyle=INK;k.fillRect(0,G,W,3);
  const santaX=W/2+Math.sin(t/90)*(W/2-80)+Math.sin(t/37)*30;
  if(st==='run'){if(keys.ArrowLeft)sx-=7;if(keys.ArrowRight)sx+=7;sx=Math.max(34,Math.min(W-34,sx));
   if(t%Math.max(26,55-Math.floor(sc/3))===0)items.push({x:santaX,y:40,v:2+Math.random()*1.2+sc*.04,c:Math.random()<.28?2:Math.random()<.5?0:1});
   items.forEach(g=>{g.y+=g.v;if(g.y>G-44&&g.y<G-16&&Math.abs(g.x-sx)<34){g.hit=1;if(g.c===2){lives--;shake=12}else sc++}else if(g.y>G-10){g.hit=1;if(g.c!==2){lives--;shake=12}}});items=items.filter(g=>!g.hit);
   if(lives<=0){lives=0;st='over';k.nb=setBest('drop',sc)}}
  k.drawImage(SLEIGH,santaX-40,6,80,40);
  items.forEach(g=>g.c===2?k.drawImage(COAL,g.x-9,g.y,18,16):k.drawImage(g.c?GIFT2:GIFT,g.x-12,g.y,24,24));
  const ox=shake>0?Math.sin(shake*2)*3:0;if(shake>0)shake--;k.drawImage(SACK,sx-36+ox,G-64,72,64);
  for(let i=0;i<3;i++)k.drawImage(i<lives?HEART:HEART0,14+i*24,12,16,14);
  ghud(k,W,(best('drop')?'BEST '+best('drop')+'   ':'')+sc);
  if(st==='idle')sceneOverlay(k,W,H,'Present drop','Catch the presents, leave the coal. Click to start.');if(st==='over')sceneOverlay(k,W,H,(k.nb?'New best: ':'Game over: ')+sc,'Click to play again.');
  raf=requestAnimationFrame(frame)};frame();
 return()=>{cancelAnimationFrame(raf);removeEventListener('keydown',key);removeEventListener('keyup',key)}};
const findGame=c=>{const k=c.getContext('2d'),W=c.width,H=c.height;let st='idle',round=0,folks=[],t0=0,pen=0,raf,flash=0,total=0,wrong=null;k.imageSmoothingEnabled=false;
 const KINDS=[ELF_P,ELF_G,PINKHAT,SNOWMAN,TREE,GIFT,GIFT2];
 const layout=()=>{folks=[];const n=34+round*12,cols=14,rows=7,cw=(W-20)/cols,rh=(H-40)/rows;const cells=[];for(let r=0;r<rows;r++)for(let q=0;q<cols;q++)cells.push([q,r]);cells.sort(()=>Math.random()-.5);
  for(let i=0;i<Math.min(n,cells.length);i++){const [q,r]=cells[i];folks.push({x:10+q*cw+Math.random()*(cw-28),y:34+r*rh+Math.random()*(rh-34),s:i===0?SANTA:KINDS[Math.random()*KINDS.length|0],santa:i===0})}
  folks.sort((a,b)=>a.y-b.y)};
 const start=()=>{st='run';round=1;pen=0;total=0;layout();t0=performance.now()};
 const size=s=>s===TREE?[27,33]:s===SNOWMAN?[24,30]:(s===GIFT||s===GIFT2)?[24,24]:[24,28];
 c.onpointerdown=e=>{if(st!=='run'){if(st!=='flash')start();return}const r=c.getBoundingClientRect(),px=(e.clientX-r.left)/r.width*W,py=(e.clientY-r.top)/r.height*H;
  const hit=[...folks].reverse().find(f=>{const [w,h]=size(f.s);return px>=f.x-2&&px<=f.x+w+2&&py>=f.y-2&&py<=f.y+h+2});
  if(hit&&hit.santa){flash=18;st='flash';setTimeout(()=>{if(round>=4){total=(performance.now()-t0)/1000+pen;st='over';k.nb=setBest('find',Math.round(total*10)/10,true)}else{round++;layout();st='run'}},450)}
  else if(hit){pen+=1;wrong={x:hit.x,y:hit.y,s:hit.s,t:12}}};
 const frame=()=>{k.fillStyle=CREAM;k.fillRect(0,0,W,H);
  folks.forEach(f=>{const [w,h]=size(f.s);k.drawImage(f.s,f.x,f.y,w,h)});
  if(wrong&&wrong.t>0){const [w,h]=size(wrong.s);k.strokeStyle=INK;k.lineWidth=2;k.strokeRect(wrong.x-4,wrong.y-4,w+8,h+8);k.fillStyle=INK;k.font='12px '+AF;k.textAlign='center';k.fillText('+1 S',wrong.x+w/2,wrong.y-8);wrong.t--}
  if(st==='flash'){const f=folks.find(f=>f.santa);const [w,h]=size(f.s);k.strokeStyle=PINK;k.lineWidth=4;k.strokeRect(f.x-6,f.y-6,w+12,h+12)}
  const el=st==='run'||st==='flash'?((performance.now()-t0)/1000+pen).toFixed(1):'';
  ghud(k,W,st==='idle'||st==='over'?(best('find')?'BEST '+best('find')+' S':''):'ROUND '+round+' OF 4   '+el+' S');
  if(st==='idle')sceneOverlay(k,W,H,'Find Santa','He is the one in the red hat with the white beard. Click him.');if(st==='over')sceneOverlay(k,W,H,(k.nb?'New best: ':'Found him in ')+total.toFixed(1)+' s','Click to play again.');
  raf=requestAnimationFrame(frame)};frame();
 return()=>cancelAnimationFrame(raf)};
const matchGame=c=>{const k=c.getContext('2d'),W=c.width,H=c.height;let st='idle',cards=[],up=[],turns=0,found=0,raf,lock=false;k.imageSmoothingEnabled=false;
 const FACES=[TREE,GIFT,SNOWMAN,SLEIGH,ELF_G,HEART].map(outlined);const FLAKE_O=outlined(FLAKE);const CW=86,CH=86,GX=14,GY=12,cols=4,rows=3,X0=(W-cols*CW-(cols-1)*GX)/2,Y0=(H-rows*CH-(rows-1)*GY)/2+6;
 const start=()=>{st='run';turns=0;found=0;up=[];lock=false;const d=[...FACES,...FACES].sort(()=>Math.random()-.5);cards=d.map((f,i)=>({f,x:X0+(i%cols)*(CW+GX),y:Y0+((i/cols)|0)*(CH+GY),up:false,done:false}))};
 c.onpointerdown=e=>{if(st!=='run'){start();return}if(lock)return;const r=c.getBoundingClientRect(),px=(e.clientX-r.left)/r.width*W,py=(e.clientY-r.top)/r.height*H;
  const cd=cards.find(q=>px>=q.x&&px<=q.x+CW&&py>=q.y&&py<=q.y+CH);if(!cd||cd.up||cd.done)return;cd.up=true;up.push(cd);
  if(up.length===2){turns++;const [a,b]=up;up=[];if(a.f.src===b.f.src){a.done=b.done=true;if(++found===FACES.length){st='over';k.nb=setBest('match',turns,true)}}else{lock=true;setTimeout(()=>{a.up=b.up=false;lock=false},750)}}};
 const ph=Array.from({length:12},(_,i)=>({x:X0+(i%cols)*(CW+GX),y:Y0+((i/cols)|0)*(CH+GY)}));
 const frame=()=>{k.fillStyle=CREAM;k.fillRect(0,0,W,H);if(st==='idle')k.globalAlpha=.5;
  (st==='idle'?ph:cards).forEach(q=>{k.fillStyle=INK;k.fillRect(q.x,q.y,CW,CH);if(q.up||q.done){k.fillStyle=q.done?'#f1e7d2':'#f8f2e4';k.fillRect(q.x+3,q.y+3,CW-6,CH-6);k.strokeStyle=q.done?'#b8262e':INK;k.lineWidth=1;k.strokeRect(q.x+8.5,q.y+8.5,CW-17,CH-17);k.strokeStyle=q.done?'#b8262e':PINK;k.strokeRect(q.x+11.5,q.y+11.5,CW-23,CH-23);k.drawImage(FLAKE,q.x+14,q.y+14,7,7);k.drawImage(FLAKE,q.x+CW-21,q.y+CH-21,7,7);const f=q.f.src;const s=f===SLEIGH?[64,32]:f===HEART?[40,35]:f===TREE?[40,49]:[40,40];const sw=s[0]*(f.width+2)/f.width,sh=s[1]*(f.height+2)/f.height;k.drawImage(q.f,q.x+CW/2-sw/2,q.y+CH/2-sh/2,sw,sh)}
   else{const cx=q.x+CW/2,cy=q.y+CH/2;k.fillStyle='#f6efe2';k.fillRect(q.x+3,q.y+3,CW-6,CH-6);k.fillStyle=PINK;k.fillRect(q.x+8,q.y+8,CW-16,CH-16);
    k.save();k.beginPath();k.rect(q.x+8,q.y+8,CW-16,CH-16);k.clip();k.strokeStyle='rgba(255,250,240,.5)';k.lineWidth=1;for(let d=-CH;d<CW+CH;d+=8){k.beginPath();k.moveTo(q.x+d+.5,q.y);k.lineTo(q.x+d+CH+.5,q.y+CH);k.stroke();k.beginPath();k.moveTo(q.x+d+CH+.5,q.y);k.lineTo(q.x+d+.5,q.y+CH);k.stroke()}k.restore();
    k.strokeStyle='#f8f2e4';k.lineWidth=2;k.strokeRect(q.x+12,q.y+12,CW-24,CH-24);k.strokeStyle=INK;k.lineWidth=1;k.strokeRect(q.x+8.5,q.y+8.5,CW-17,CH-17);
    k.fillStyle='#f8f2e4';k.beginPath();k.arc(cx,cy,20,0,6.3);k.fill();k.strokeStyle=INK;k.lineWidth=1;k.beginPath();k.arc(cx,cy,20.5,0,6.3);k.stroke();k.strokeStyle=PINK;k.lineWidth=1.5;k.beginPath();k.arc(cx,cy,16,0,6.3);k.stroke();k.drawImage(FLAKE_O,cx-12,cy-12,24,24);
    [[q.x+17,q.y+17],[q.x+CW-17,q.y+17],[q.x+17,q.y+CH-17],[q.x+CW-17,q.y+CH-17]].forEach(([px,py])=>{k.fillStyle='#f8f2e4';k.beginPath();k.moveTo(px,py-4);k.lineTo(px+4,py);k.lineTo(px,py+4);k.lineTo(px-4,py);k.closePath();k.fill();k.fillStyle=PINK;k.fillRect(px-1,py-1,2,2)})}});k.globalAlpha=1;
  ghud(k,W,(st==='idle'&&best('match')?'BEST '+best('match')+' TURNS':'TURNS '+turns));
  if(st==='idle')sceneOverlay(k,W,H,'Jingle match','Turn two over and find the pairs. Click to start.');if(st==='over')sceneOverlay(k,W,H,(k.nb?'New best: ':'Matched in ')+turns+' turns','Click to play again.');
  raf=requestAnimationFrame(frame)};frame();
 return()=>cancelAnimationFrame(raf)};
/* bottom-bar icons: one per object, outlined until visited */
const objs=$('#objs');const seen=new Set();try{(JSON.parse(localStorage.getItem('sr-seen')||'[]')).forEach(k=>seen.add(k))}catch(e){}
const ICONS=HOT.filter((h,i)=>HOT.findIndex(x=>x.k===h.k)===i);
const thumb=(h,size)=>{const c=document.createElement('canvas');c.width=c.height=size;const k=c.getContext('2d');if(!img.naturalWidth)return c;k.drawImage(img,...h.th,0,0,size,size);const id=k.getImageData(0,0,size,size),d=id.data,L=4;for(let y=0;y<size;y++){const by=(y&3)<<2;for(let x=0;x<size;x++){const i=(y*size+x)<<2;for(let ch=0;ch<3;ch++)d[i+ch]=Math.round(d[i+ch]/255*L+B[by|((x+ch)&3)]*.9)*255/L}}k.putImageData(id,0,0);return c};
const count=$('#found');
const crop=(x,y,w,h,sc,fx)=>{const c=document.createElement('canvas');c.width=Math.round(w*sc);c.height=Math.round(h*sc);if(!img.naturalWidth)return c;const k=c.getContext('2d');k.drawImage(img,x,y,w,h,0,0,c.width,c.height);const id=k.getImageData(0,0,c.width,c.height),d=id.data,L=4,W=c.width;if(fx==='bw'){for(let i=0;i<d.length;i+=4){const l=d[i]*.3+d[i+1]*.59+d[i+2]*.11;d[i]=Math.min(255,l*1.05+8);d[i+1]=l*.98+6;d[i+2]=l*.86}}const cs=fx==='bw'?0:1;for(let yy=0;yy<c.height;yy++){const by=(yy&3)<<2;for(let xx=0;xx<W;xx++){const i=(yy*W+xx)<<2;for(let ch=0;ch<3;ch++)d[i+ch]=Math.round(d[i+ch]/255*L+B[by|((xx+ch*cs)&3)]*.9)*255/L}}k.putImageData(id,0,0);return c};
const dimg=(im,size,hh)=>{const c=document.createElement('canvas');c.width=size;c.height=hh||size;const k=c.getContext('2d');k.drawImage(im,0,0,c.width,c.height);const id=k.getImageData(0,0,c.width,c.height),d=id.data,L=4,HH=c.height;for(let y=0;y<HH;y++){const by=(y&3)<<2;for(let x=0;x<size;x++){const i=(y*size+x)<<2;for(let ch=0;ch<3;ch++)d[i+ch]=Math.round(d[i+ch]/255*L+B[by|((x+ch)&3)]*.9)*255/L}}k.putImageData(id,0,0);return c};
const played=new Set();try{(JSON.parse(localStorage.getItem('sr-played')||'[]')).forEach(k=>played.add(k))}catch(e){}
const markPlayed=k=>{played.add(k);try{localStorage.setItem('sr-played',JSON.stringify([...played]))}catch(e){}};
let onClose=null;
const paintBar=()=>{objs.querySelectorAll('button').forEach(b=>{b.classList.toggle('seen',seen.has(b.dataset.k));b.parentNode.classList.toggle('seen',seen.has(b.dataset.k))});count.textContent=seen.size+' / '+ICONS.length};
const buildBar=()=>{objs.innerHTML='';ICONS.forEach(h=>{const wr=document.createElement('span');wr.className='st';const pm=document.createElementNS('http://www.w3.org/2000/svg','svg');pm.setAttribute('viewBox','0 0 40 40');pm.setAttribute('class','pm');pm.innerHTML='<path d="M2 10c8 3 14-1 22 2M2 17c8 3 14-1 22 2M2 24c8 3 14-1 22 2M2 31c8 3 14-1 22 2"/>';wr.appendChild(pm);objs.appendChild(wr);const b=document.createElement('button');b.dataset.k=h.k;b.setAttribute('aria-label',(seen.has(h.k)?'Found: ':'Show me the ')+h.l+'. Enter or double-click opens it');b.title=h.l;b.appendChild(thumb(h,30));b.onclick=()=>pointAt(h);b.ondblclick=()=>{visit(h,true);act[h.k](h)};b.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();visit(h,true);act[h.k](h)}};wr.appendChild(b)});paintBar()};
let hint=null;const pointAt=h=>{if(narrow){const box=h.poly?[345,5,345,495]:h.r;panX=(box[0]+box[2]/2)/SW;clampPan()}hint={h,until:performance.now()+2600};toast(seen.has(h.k)?h.l+': found already':'Click the '+h.l.toLowerCase()+' in the room');render()};
const visit=(h,fromBar)=>{if(seen.has(h.k))return;seen.add(h.k);try{localStorage.setItem('sr-seen',JSON.stringify([...seen]))}catch(e){}
 const b=objs.querySelector('[data-k="'+h.k+'"]');if(!b||fromBar||reduce){paintBar();return}
 const box=h.poly?[345,5,345,495]:h.r;const [x0,y0]=toScreen(box[0]+box[2]/2,box[1]+box[3]/2);const sr=stage.getBoundingClientRect(),br=b.getBoundingClientRect();
 const f=document.createElement('div');f.className='fly';f.appendChild(thumb(h,80));stage.appendChild(f);
 const x1=br.left+br.width/2-sr.left,y1=br.top+br.height/2-sr.top;
 const done=()=>{if(!f.parentNode)return;f.remove();paintBar();b.animate([{transform:'scale(1.5)'},{transform:'scale(1)'}],{duration:300})};f.animate([{transform:`translate(${x0-40}px,${y0-40}px) scale(1)`,opacity:1},{transform:`translate(${x1-40}px,${y1-40}px) scale(.38)`,opacity:.9}],{duration:650,easing:'cubic-bezier(.3,0,.2,1)'}).onfinish=done;setTimeout(done,900)};
img.addEventListener('load',buildBar);if(img.complete&&img.naturalWidth)buildBar();

/* taskbar */
const tick=()=>{const n=new Date();$('#clock').textContent=n.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});
 const today=new Date(n.getFullYear(),n.getMonth(),n.getDate());let x=new Date(n.getFullYear(),11,25);if(today>x)x=new Date(n.getFullYear()+1,11,25);const d=Math.round((x-today)/864e5);
 $('#days').textContent=d===0?'Merry Christmas':d+(d===1?' day':' days')+' to Christmas'};
tick();setInterval(tick,15000);
ui();

/* ---------- computer view: Tavus-style desktop, Windows 95 taskbar in Tavus colours ---------- */
{const desk=$('#desk'),tasks=$('#tasks'),tlogo=$('#tlogo');let mode='room',curK=null;
 tlogo.innerHTML=$('#bar .logo svg').outerHTML;
 const syncClock=()=>{$('#days2').textContent=$('#days').textContent;$('#clock2').textContent=$('#clock').textContent};setInterval(syncClock,15000);
 const keyFor=t=>{const h=HOT.find(x=>x.l===t);if(h)return h.k;if(GAMES.some(g=>g.t===t))return 'games';if(t==='Presents'||t==='Fireplace')return 'fire';if(t==='Tree')return 'tree';if(t==='Outside the window')return 'window';if(t==='Santa.doc')return 'doc';return curK||'santa'};
 const paintTasks=()=>{tasks.innerHTML='';const add=(t,el)=>{const b=document.createElement('button');const min=el.classList.contains('min');b.className='tb task'+(min?'':' on');b.innerHTML='<span>'+t+'</span>';if(typeof pico==='function')b.prepend(pico(el===radio?'radio':keyFor(t),16));b.title=min?'Show '+t:'Minimise '+t;b.onclick=()=>{el.classList.toggle('min');paintTasks()};tasks.appendChild(b)};
  if(win_.classList.contains('open'))add(wt.textContent,win_);if(radio.classList.contains('open'))add('North Pole Radio',radio);
  desk.querySelectorAll('.ico').forEach(i=>i.classList.toggle('sel',i.dataset.k===curK&&win_.classList.contains('open')))};
 const mo=new MutationObserver(()=>{[win_,radio].forEach(el=>{if(!el.classList.contains('open')&&el.classList.contains('min'))el.classList.remove('min')});paintTasks()});
 mo.observe(win_,{attributes:true,attributeFilter:['class']});mo.observe(radio,{attributes:true,attributeFilter:['class']});mo.observe(wt,{childList:true,characterData:true,subtree:true});

 /* pixel desktop icons, 16x16, drawn 4x */
 const IPAL={'#':INK,W:'#fff',P:PINK,G:GRN,R:'#e0343f',Y:'#ffd84a',B:'#8a5a2b',S:SKIN,L:'#9bd7ff',C:'#f6efe2',D:'#2a3a6a',O:'#ff8a3d',X:'#bdb5a8',T:'#5a3a22'};
 const PICO={
 maker:["......RRRR......",".....RRRRRRW....","....RRRRRRRRW...","...WWWWWWWWWW...","################","#CCCCCCCCCCCCCC#","#CCPPPPPPPPPPCC#","#CCPWWPPPPWWPCC#","#CCPPPPPPPPPPCC#","#CCPPPWWWWPPPCC#","#CCPPPPPPPPPPCC#","#CCCCCCCCCCCCCC#","################","......####......","....########....","....XXXXXXXX...."],
 santa:["......RRRR......",".....RRRRRR.....","....RRRRRRRR.W..","...RRRRRRRRRRWW.","...WWWWWWWWWW.W.","..WWWWWWWWWWWW..","..SSSSSSSSSSSS..","..SS#SSSSSS#SS..","..SSSSSSSSSSSS..","..SSSSRRRRSSSS..",".WWSSSSSSSSSSWW.",".WWWWSSSSSSWWWW.","WWWWWWWWWWWWWWWW","WWWWWWWWWWWWWWWW",".WWWWWWWWWWWWWW.","..WWWWWWWWWWWW.."],
 doc:["..##########....","..#WWWWWWWW##...","..#WWWWWWWW#W#..","..#WWWWWWWW####.","..#W####WWWWWW#.","..#WWWWWWWWWWW#.","..#W#######WWW#.","..#WWWWWWWWWWW#.","..#W########WW#.","..#WWWWWWWWWWW#.","..#W######WWWW#.","..#WWWWWWWWWWW#.","..#WWWWWWWRRWW#.","..#WWWWWWRRRRW#.","..#WWWWWWWRRWW#.","..#############."],
 radio:["................","....BBBBBBBB....","..BBBBBBBBBBBB..",".BBBBBBBBBBBBBB.",".BBCCCCCCBBCCBB.",".BBC#C#C#BBCYCB.",".BBCCCCCCBBCCBB.",".BBC#C#C#BBBBBB.",".BBCCCCCCBBCCBB.",".BBC#C#C#BBC#CB.",".BBCCCCCCBBCCBB.",".BBBBBBBBBBBBBB.",".BB#BBBB#BBBB#B.",".BBBBBBBBBBBBBB.","..##........##..","................"],
 fire:["RRRRRRRRRRRRRRRR","R.R.R.R.R.R.R.R.","RRR##########RRR","R.R#........#R.R","RRR#........#RRR","R.R#....O...#R.R","RRR#...OYO..#RRR","R.R#..OYYYO.#R.R","RRR#.OYYWYYO#RRR","R.R#.OYWWWYO#R.R","RRR#OOYWWWYOO#RR","R.R#TTTTTTTTT#.R","RRR#.TTTTTTT.#RR","R.R###########.R","RRRRRRRRRRRRRRRR","R.R.R.R.R.R.R.R."],
 games:["....########....","...#CCCCCCCC#...","...#C######C#...","...#C#GGGGGC#...","...#C#GGGGGC#...","...#C#GG#GGC#...","...#C#GGGGGC#...","...#C######C#...","...#CCCCCCCC#...","...#C#C.CRCC#...","...#C###CCRC#...","...#C#C.CCCC#...","...#CCCCCCCC#...","...#CCCCCCCC#...","....########....","................"],
 tree:[".......Y........","......YYY.......",".......Y........","......GGG.......",".....GGGGG......","....GGRGGGG.....","...GGGGGGYGG....","....GGGGGGG.....","...GGGYGGGGG....","..GGGGGGGRGGG...",".GGGRGGGGGGGGG..","..GGGGGGYGGGG...",".GGGGGGGGGGGGG..","GGGGGGGGGGGGGGG.","......TTT.......","......TTT......."],
 window:["BBBBBBBBBBBBBBBB","BDDDDDDBBDDDDDDB","BDDDDDDBBDDYYDDB","BDDWDDDBBDYYYYDB","BDDDDDDBBDDYYDDB","BDDDDDWBBDDDDDDB","BBBBBBBBBBBBBBBB","BBBBBBBBBBBBBBBB","BDDDDDDBBDDDDDDB","BDWDDDDBBDDDDWDB","BDDDDDDBBDDDDDDB","BDDDDWDBBDDWDDDB","BWWWWWWBBWWWWWWB","BWWWWWWBBWWWWWWB","BBBBBBBBBBBBBBBB","..BBBBBBBBBBBB.."]};
 const pico=(k,sz)=>{const sp=PIX(PICO[k],IPAL);const c=document.createElement('canvas');c.width=c.height=sz;const x=c.getContext('2d');x.imageSmoothingEnabled=false;x.drawImage(sp,0,0,sz,sz);return c};
 const buildDesk=()=>{if(!img.naturalWidth||desk.dataset.ok)return;desk.dataset.ok=1;desk.innerHTML='';const ql=$('#ql');ql.innerHTML='';ICONS.forEach(h=>{const q=document.createElement('button');q.className='tql';q.title=h.l;q.setAttribute('aria-label','Open '+h.l);q.appendChild(pico(h.k,16));q.onclick=()=>{curK=h.k;visit(h,true);close();act[h.k](h);paintTasks()};ql.appendChild(q)});ICONS.forEach((h,i)=>{const b=document.createElement('button');b.className='ico';b.dataset.k=h.k;const col=i<5?0:1,row=i<5?i:i-5;b.style.left=(16+col*110)+'px';b.style.top=(12+row*125)+'px';b.setAttribute('aria-label','Open '+h.l);
   const pic=document.createElement('span');pic.className='pic';pic.appendChild(thumb(h,70));const lbl=document.createElement('span');lbl.className='lbl';lbl.textContent=h.l;b.append(pic,lbl);
   b.onclick=()=>{curK=h.k;visit(h,true);close();act[h.k](h);paintTasks()};desk.appendChild(b)});{const i=ICONS.length,a=document.createElement('a');a.className='ico sc';a.href='https://maker.tavus.io/auth/sign-up';a.target='_blank';a.rel='noopener';const col=i<5?0:1,row=i<5?i:i-5;a.style.left=(16+col*110)+'px';a.style.top=(12+row*125)+'px';a.setAttribute('aria-label','Make your own Santa (opens Tavus PAL Maker)');const pic=document.createElement('span');pic.className='pic';pic.appendChild((()=>{const c=document.createElement('canvas');c.width=c.height=70;const k=c.getContext('2d');k.drawImage(thumb(ICONS[0],70),0,0);k.fillStyle=PINK;k.beginPath();k.arc(57,57,9,0,7);k.fill();k.strokeStyle=INK;k.lineWidth=1;k.stroke();k.fillStyle=INK;k.fillRect(53,56,9,2);k.fillRect(56.5,52.5,2,9);return c})());const lbl=document.createElement('span');lbl.className='lbl';lbl.textContent='Make your own Santa';a.append(pic,lbl);desk.appendChild(a)}};
 const setMode=m=>{if(win_.classList.contains('open'))close();if(radio.classList.contains('open'))closeRadio();if(game)stopGame();mode=m;window.__mode=m;document.body.classList.toggle('pc',m==='pc');if(m==='pc')stopCrackle();else if(soundOn&&fireOn)startCrackle();try{localStorage.setItem('sr-mode',m)}catch(e){}
  if(m==='pc'){if(game)stopGame();buildDesk();syncClock();paintTasks()}else{fit();render()}};
 const sndSync=()=>{$('#tsnd .w').style.display=soundOn?'':'none'};sndSync();new MutationObserver(sndSync).observe(sndBtn,{attributes:true});
 tlogo.onclick=e=>{e.stopPropagation();$('#logo').click()};
 /* the fireplace game and the ornament drag need the painted room */
 const roomFire=act.fire,roomTree=act.tree;
 /* TREE.EXE: a pixel tree you decorate by clicking */
 const pxTree=c=>{const k=c.getContext('2d'),W=c.width,H=c.height;k.imageSmoothingEnabled=false;const S=22,TW=TREE.width*S,TH=TREE.height*S,TX=(W-TW)/2-60,TY=H-TH-28;const COL=['#e0343f','#ffd84a','#fffaf0',PINK,'#5bd1ff'];let sel=0,raf,t=0;
  let orn=[];try{orn=JSON.parse(localStorage.getItem('sr-pxtree')||'[]')}catch(e){}const save=()=>{try{localStorage.setItem('sr-pxtree',JSON.stringify(orn))}catch(e){}};
  const tk=TREE.getContext('2d');const onTree=(x,y)=>{const px=Math.floor((x-TX)/S),py=Math.floor((y-TY)/S);if(px<0||py<0||px>=TREE.width||py>=TREE.height)return false;return tk.getImageData(px,py,1,1).data[3]>0&&py<TREE.height-2};
  const flakes=Array.from({length:40},()=>({x:Math.random()*W,y:Math.random()*H,v:.4+Math.random()*.8}));
  const PAL_Y=H-18;
  c.onpointerdown=e=>{const r=c.getBoundingClientRect(),x=(e.clientX-r.left)/r.width*W,y=(e.clientY-r.top)/r.height*H;
   const pi=COL.findIndex((_,i)=>Math.abs(x-(W-150+i*26))<11&&Math.abs(y-PAL_Y)<11);if(pi>=0){sel=pi;return}
   const hit=orn.findIndex(o=>Math.hypot(o.x-x,o.y-y)<12);if(hit>=0){orn.splice(hit,1);save();return}
   if(onTree(x,y)){orn.push({x:Math.round(x),y:Math.round(y),c:sel});save()}};
  const frame=()=>{t+=.016;k.fillStyle=CREAM;k.fillRect(0,0,W,H);
   k.fillStyle='#fffaf0';flakes.forEach(f=>{f.y+=f.v;if(f.y>H)f.y=-4,f.x=Math.random()*W;k.fillRect(f.x|0,f.y|0,3,3)});
   k.fillStyle='#fffaf0';k.fillRect(0,H-26,W,26);k.fillStyle=INK;k.fillRect(0,H-26,W,2);
   k.drawImage(TREE,TX,TY,TW,TH);
   k.fillStyle='#ffd84a';const sx=TX+TW/2,sy=TY-6;[[0,-10],[-10,0],[10,0],[0,10],[0,0],[-5,-5],[5,-5],[-5,5],[5,5]].forEach(([dx,dy])=>k.fillRect(sx+dx-3,sy+dy-3,6,6));
   orn.forEach((o,i)=>{const on=((t*2+i)|0)%2===0;k.fillStyle=INK;k.fillRect(o.x-8,o.y-8,16,16);k.fillStyle=COL[o.c];k.fillRect(o.x-6,o.y-6,12,12);if(on){k.fillStyle='#fff';k.fillRect(o.x-4,o.y-4,4,4)}});
   k.fillStyle=INK;k.font='12px '+AF;k.textAlign='left';k.fillText('ORNAMENTS: '+orn.length,12,22);k.fillText(orn.length?'CLICK AN ORNAMENT TO TAKE IT OFF':'CLICK THE TREE TO HANG ONE',12,40);
   k.textAlign='right';k.fillText('COLOUR',W-150-22,PAL_Y+4);COL.forEach((col,i)=>{const x=W-150+i*26;k.fillStyle=INK;k.fillRect(x-10,PAL_Y-10,20,20);k.fillStyle=col;k.fillRect(x-8,PAL_Y-8,16,16);if(i===sel){k.fillStyle=PINK;k.fillRect(x-12,PAL_Y+13,24,3)}});
   raf=requestAnimationFrame(frame)};frame();return()=>cancelAnimationFrame(raf)};
 /* FIRE.EXE: pixel fire, click fast to put it out, a pixel sack comes down the chimney */
 const pxFire=c=>{const k=c.getContext('2d'),W=c.width,H=c.height;k.imageSmoothingEnabled=false;const CS=8,FW=34,FH=22,FX=(W-FW*CS)/2,FY=84;const PALF=[null,'#3a0a0f','#7a1418','#b8262e','#e8562f','#ff8a3d','#ffb347','#ffd84a','#fff1b8','#fffaf0'];
  const buf=new Uint8Array(FW*FH);let st='idle',heat=1,left=12,t0=0,raf,sack=null,msg='',puffs=[];
  const seed=()=>{const lvl=Math.round(heat*9);for(let x=0;x<FW;x++)buf[(FH-1)*FW+x]=heat>0?Math.max(0,lvl-(Math.random()<.25?1:0)):0};
  const spread=()=>{for(let y=1;y<FH;y++)for(let x=0;x<FW;x++){const src=y*FW+x,v=buf[src];const d=(Math.random()*3)|0;const dst=src-FW-d+1;if(dst>=0&&dst<FW*FH)buf[dst]=Math.max(0,v-(Math.random()<.55?1:0))}};
  const start=()=>{st='run';heat=1;left=12;t0=performance.now();sack=null;msg=''};
  c.onpointerdown=e=>{if(st==='idle'||st==='lost'){start();return}if(st!=='run')return;const r=c.getBoundingClientRect(),x=(e.clientX-r.left)/r.width*W,y=(e.clientY-r.top)/r.height*H;heat=Math.max(0,heat-.11);puffs.push({x,y,t:8});if(heat<=0){st='won';sack={y:FY-SACK.height*4};msg='FIRE OUT!'}};
  const brick=(x,y,w,h)=>{for(let yy=0;yy<h;yy+=CS*2){for(let xx=0;xx<w;xx+=CS*4){const off=((yy/(CS*2))&1)?CS*2:0;k.fillStyle='#b8262e';k.fillRect(x+xx+off,y+yy,CS*4-2,CS*2-2)}}};
  const frame=()=>{const now=performance.now();if(st==='run'){left=Math.max(0,12-(now-t0)/1000);heat=Math.min(1,heat+.004);if(left<=0){st='lost';msg='THE FIRE WON'}}
   if(st==='won'&&sack){sack.y+=.9;if(sack.y>FY+FH*CS-SACK.height*4-6){sack.y=FY+FH*CS-SACK.height*4-6;if(!sack.at)sack.at=now;if(now-sack.at>3200){st='idle';heat=1;sack=null;msg=''}}}
   if(st!=='won')seed();else{for(let x=0;x<FW;x++)buf[(FH-1)*FW+x]=0}spread();
   k.fillStyle=CREAM;k.fillRect(0,0,W,H);
   k.fillStyle='#e8d9c2';k.fillRect(FX-CS*6,FY-CS*6,FW*CS+CS*12,FH*CS+CS*7);brick(FX-CS*6,FY-CS*6,FW*CS+CS*12,FH*CS+CS*7);
   k.fillStyle=INK;k.fillRect(FX-CS*7,FY-CS*7,FW*CS+CS*14,CS);k.fillRect(FX-CS,FY-CS,FW*CS+CS*2,FH*CS+CS);
   k.fillStyle='#2a0a0e';k.fillRect(FX,FY,FW*CS,FH*CS);
   for(let y=0;y<FH;y++)for(let x=0;x<FW;x++){const v=buf[y*FW+x];if(v){k.fillStyle=PALF[v];k.fillRect(FX+x*CS,FY+y*CS,CS,CS)}}
   k.fillStyle='#5a3a22';k.fillRect(FX+CS*6,FY+FH*CS-CS*2,CS*22,CS*2);k.fillStyle='#3a2414';k.fillRect(FX+CS*8,FY+FH*CS-CS*3,CS*18,CS);
   if(sack){k.save();k.beginPath();k.rect(FX,FY,FW*CS,FH*CS);k.clip();const sw=SACK.width*4,sh=SACK.height*4;k.drawImage(SACK,FX+FW*CS/2-sw/2,sack.y,sw,sh);k.restore()}
   puffs.forEach(p=>{k.fillStyle='rgba(255,250,240,'+(p.t/8)+')';k.fillRect(p.x-12,p.y-12,24,24);p.t--});puffs=puffs.filter(p=>p.t>0);
   k.fillStyle=INK;k.textAlign='left';k.font='12px '+AF;k.fillText('HEAT',12,22);k.fillStyle='#fff';k.fillRect(50,12,120,10);k.fillStyle=INK;k.strokeRect(50.5,12.5,120,10);k.fillStyle=heat>.5?'#e8562f':PINK;k.fillRect(52,14,Math.round(116*heat),6);
   ghud(k,W,st==='run'?left.toFixed(1)+' S':st==='won'?msg:'');
   if(st==='idle')sceneOverlay(k,W,H,'Santa is on the roof!','He can\u2019t come down a lit chimney. Click the fire fast: 12 seconds.');if(st==='won'&&sack&&sack.at){k.fillStyle=INK;k.font='400 26px "Instrument Serif",Georgia,serif';k.textAlign='center';k.fillText('Ho ho ho! Santa made it down',W/2,FY-26)}if(st==='lost')sceneOverlay(k,W,H,'The fire won','Click to try again.');
   raf=requestAnimationFrame(frame)};frame();return()=>cancelAnimationFrame(raf)};
 act.fire=h=>{if(mode!=='pc')return roomFire(h);arcade('Fireplace','',pxFire,360);win_.classList.add('app')};
 act.tree=h=>{if(mode!=='pc')return roomTree(h);arcade('Tree','',pxTree,360);win_.classList.add('app')};
 /* minimise buttons and the volume popup */
 $('#wmin').onclick=()=>{win_.classList.add('min');paintTasks()};$('#rmin').onclick=()=>{radio.classList.add('min');paintTasks()};
 const pop=$('#volpop'),v3=$('#vol3'),mute=$('#mute');const vsync=()=>{v3.value=$('#vol').value;v3.style.setProperty('--p',v3.value+'%');mute.checked=!soundOn};
 const openVol=(e,btn)=>{e.stopPropagation();const on=!pop.classList.contains('open');pop.classList.toggle('open',on);if(on){vsync();const r=btn.getBoundingClientRect(),sr=stage.getBoundingClientRect();pop.style.right='auto';pop.style.left=Math.min(sr.width-pop.offsetWidth-4,Math.max(4,r.left+r.width/2-sr.left-pop.offsetWidth/2))+'px';pop.style.bottom='6px';v3.focus()}};window.__openVol=openVol;$('#tsnd').onclick=e=>openVol(e,$('#tsnd'));
 v3.oninput=()=>{$('#vol').value=v3.value;$('#vol').dispatchEvent(new Event('input',{bubbles:true}));if(master)master.gain.value=v3.value/100;v3.style.setProperty('--p',v3.value+'%');$('#vol2').value=v3.value;volFill&&volFill()};
 mute.onchange=()=>{try{ctx();setSound(!mute.checked)}catch(e){toast('Sound is not available here')}};
 document.addEventListener('pointerdown',e=>{if(pop.classList.contains('open')&&!pop.contains(e.target)&&!$('#tsnd').contains(e.target)&&!sndBtn.contains(e.target))pop.classList.remove('open')});addEventListener('keydown',e=>{if(e.key==='Escape'&&pop.classList.contains('open')){pop.classList.remove('open');sndBtn.focus()}});
 /* Santa.doc on the computer: North Pole Word */
 const roomDoc=act.doc;
 act.doc=h=>{if(mode!=='pc')return roomDoc(h);let saved='';try{saved=localStorage.getItem('sr-doc')||''}catch(e){}
  const d=new Date();const dateStr=d.toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric',year:'numeric'});
  win_.classList.add('wide');open('Santa.doc',`<div class="web"><div class="wtop"><span>Location:</span><span class="url">http://www.northpolegazette.np/index.html</span><span>Netscape</span></div>
   <table cellspacing="0"><tr><td colspan="2" class="mast"><div class="m1">The North Pole Gazette</div><div class="m2">ON THE WEB</div><div class="m3">All the News That&rsquo;s Fit to Sleigh &nbsp;&middot;&nbsp; <b>${dateStr}</b> &nbsp;&middot;&nbsp; Updated 11:58 PM North Pole Time</div></td></tr>
   <tr><td class="nav"><a>Front Page</a><a>Sleigh News</a><a>Weather</a><a>Wish Lists</a><a>Reindeer Sports</a><a>Letters</a><a>CyberElves</a><a>Classifieds</a><hr><small><a>Subscribe</a> to the daily e-mail edition. <span class="uc">NEW!</span></small></td>
   <td><div class="wire"><b>BREAKING:</b> Santa is taking live video calls from his desk until the sleigh leaves. <a id="wcall">Call now</a> &nbsp;&middot;&nbsp; Reindeer flight check: <b>GO</b></div>
    <span class="ph" data-c="1140,150,220,220"></span><h3><a id="wcall2">Santa is taking calls again</a></h3><div class="by">By Jingle Peppermint, Staff Elf</div><p>NORTH POLE &mdash; For the third year running, Santa Claus has opened his desk to video callers. &ldquo;He sees you, he hears you, and he will absolutely ask about your homework,&rdquo; said a workshop spokeself. Lines are shortest before 7 p.m. <a id="wcall3">Full story</a></p>
    <hr><h3><a>Sleigh passes safety inspection; Rudolph &ldquo;ready&rdquo;</a></h3><p>The Department of Sleigh Transport cleared the 2026 sleigh after a two-hour review. One runner was waxed, two bells replaced. <a>Full story</a> &nbsp;|&nbsp; <a>Photos (3)</a></p>
    <h3><a>Elves report cookie shortage in Sector 7</a></h3><p>Officials urge households to leave at least two cookies and a carrot. Milk preferred over cocoa &ldquo;for logistical reasons.&rdquo; <a>Full story</a></p>
    <hr><h3 style="font-size:22px">Santa through the years</h3><p>AI Santa is a Tavus tradition. In 2024 we released the very first AI Santa the world had ever seen, and he&rsquo;s been back every December since.</p>
    <table class="yrs" cellspacing="0"><tr><td class="yr"><b>2024</b><br><small>AI SANTA</small></td><td><p>The world&rsquo;s first AI Santa went live at santa.tavus.io on December 10, 2024.</p><p>You told him what you wanted for Christmas. He told you if you&rsquo;d been naughty or nice.</p><p><a href="https://www.tavus.io/post/introducing-ai-santa-the-magic-of-christmas-powered-by-tavus" target="_blank" rel="noopener">Tavus blog</a></p></td><td class="pic"><div class="im ad"><div class="ph" data-c="980,150,400,300" data-fx="bw"></div><div class="adtx"><span class="brand">tavus</span><span class="big">Chat with AI Santa<br>anytime, anywhere</span><span class="cta">&#9654; Talk to AI Santa</span></div></div></td></tr>
    <tr><td class="yr"><b>2025</b><br><small>AI SANTA 2.0</small></td><td><p>Santa came back as a Tavus PAL, and this time he remembered you.</p><p><a href="https://techcrunch.com/2025/12/10/ai-startup-tavus-founder-says-users-talk-to-its-ai-santa-for-hours-per-day" target="_blank" rel="noopener">TechCrunch</a> &nbsp;|&nbsp; <a href="https://www.tavus.io/post/new-ai-santa" target="_blank" rel="noopener">Tavus blog</a></p></td><td class="pic"><div class="im pc"><div class="cardtx"><i>Greetings <small>from the</small></i><b>North Pole</b><span class="pw">Powered by ${$('#bar .logo svg').outerHTML}</span></div><div class="ph" data-c="1180,160,160,200"></div>
     <svg class="stampi" viewBox="0 0 64 44" aria-hidden="true"><g fill="none" stroke="#140206" stroke-width="1.2" stroke-linecap="round"><path d="M2 14c6-2 12 2 18 0M2 20c6-2 12 2 18 0M2 26c6-2 12 2 18 0M2 32c6-2 12 2 18 0"/></g><rect x="26" y="4" width="34" height="36" fill="#f6efe2"/><rect x="26" y="4" width="34" height="36" fill="none" stroke="#f6efe2" stroke-width="3" stroke-dasharray="2 2"/><rect x="29" y="7" width="28" height="30" fill="#5d7a66"/><g stroke="#e9e2d0" stroke-width="1" fill="none" opacity=".85"><path d="M43 11v22M32 22h22M35 14l16 16M51 14L35 30M43 15l-3-3M43 15l3-3M43 29l-3 3M43 29l3 3M36 22l-3-3M36 22l-3 3M50 22l3-3M50 22l3 3"/></g></svg></div></div></td></tr>
    <tr><td class="yr"><b>2026</b><br><small>AI SANTA</small></td><td><p>He&rsquo;s back on a live video call. He sees you, hears you and talks back.</p><p>He scores your answers as you talk. If you&rsquo;re nice enough, you unlock an interview to work with Santa.</p></td><td class="pic"><div class="im"><div class="ph" data-c="1030,92,360,180"></div></div></td></tr></table>
    <form id="wcallf"><input type="submit" class="callb" value="CALL SANTA &#9742;"></form>
    <p style="font-size:11px;color:#333">By clicking start conversation, you confirm you&rsquo;re 18 or older and agree to the Tavus <a href="https://www.tavus.io/terms-of-service" target="_blank" rel="noopener">Terms of Service</a>, <a href="https://www.tavus.io/acceptable-use-policy" target="_blank" rel="noopener">Acceptable Use Policy</a>, <a href="https://www.tavus.io/privacy-policy" target="_blank" rel="noopener">Privacy Policy</a>, and consent to audio and video recording of this call.</p>
    <hr><h3>Write to Santa</h3><p style="font-size:13px">Type your letter below. Number your wishes so Santa can read them.</p>
    <form id="wform"><textarea id="wtxt" spellcheck="false" aria-label="Your letter to Santa"></textarea><br><input type="submit" value="Send letter"><input type="reset" value="Clear"> <span id="wsv" style="font-size:12px"></span></form>
    <hr><div class="foot">You are visitor number <span class="ctr" id="wctr">0004231</span> since Dec. 1996 &nbsp;&middot;&nbsp; Best viewed with Netscape Navigator 3.0 at 800&times;600 &nbsp;&middot;&nbsp; <span class="blink">This page is under construction</span><br>&copy; 1997 The North Pole Gazette Company &nbsp;&middot;&nbsp; <a>Help</a> &nbsp;&middot;&nbsp; <a>Feedback</a> &nbsp;&middot;&nbsp; Powered by Tavus</div>
   </td></tr></table></div>`,()=>{
   paintPh(body);$('#wcallf').onsubmit=e=>{e.preventDefault();close();curK='santa';act.santa()};
   const ta=$('#wtxt');ta.value=saved||'Dear Santa,\n\nThis year I would like:\n1. \n2. \n3. \n\nLove,';
   let n=4231;try{n=+(localStorage.getItem('sr-ctr')||4231)+1;localStorage.setItem('sr-ctr',n)}catch(e){}$('#wctr').textContent=String(n).padStart(7,'0');
   $('#wform').onsubmit=e=>{e.preventDefault();const lines=ta.value.split('\n');let wish=lines.map(l=>(l.match(/^\s*\d+[.)]\s*(.+)/)||[])[1]).filter(Boolean);if(!wish.length)wish=lines.map(l=>l.trim()).filter(l=>l&&!/^dear|^love/i.test(l)).slice(0,4);try{localStorage.setItem('sr-doc',ta.value);localStorage.setItem('sr-wish',wish.join('\n'))}catch(e){}mailAnim(()=>{const f=$('#wform');if(!f)return;f.outerHTML='<table class="wsent" cellspacing="0" cellpadding="10"><tr><td><b>&#10004; Your letter was e-mailed to santa@northpole.xmas</b><br><span style="font-size:13px">'+wish.length+' wish'+(wish.length===1?'':'es')+' included &middot; Message ID NP-'+String(Date.now()).slice(-6)+' &middot; Santa reads every letter himself.</span><br><br><a id="wagain">Write another letter</a></td></tr></table>';toast('Letter e-mailed to the North Pole');const ws=document.querySelector('.wsent');ws&&ws.scrollIntoView({block:'center',behavior:RM?'auto':'smooth'});$('#wagain').onclick=()=>{act.doc()}})};
   ['wcall','wcall2','wcall3','wcall4'].forEach(id=>{const a=$('#'+id);if(a)a.onclick=()=>{close();curK='santa';act.santa()}})})};
 /* Games on the computer: SELECT GAME */
 const roomGames=act.games;
 act.games=h=>{if(mode!=='pc')return roomGames(h);const SP=[DEER,SLEIGH,GIFT,SNOWMAN,outlined(FLAKE)];let cur=0,rows=[];
  win_.classList.add('sg');open('Games',`<div class="sg"><h2>Select game <span>&uarr;&darr; &middot; Enter</span></h2><div id="grows"></div><div class="ft"><span class="bl">&#9646; Insert cookie</span><span>${GAMES.length} games &middot; ${played.size} played</span></div></div>`,()=>{
   const g=$('#grows');GAMES.forEach((gm,i)=>{const b=document.createElement('button');b.className='grow';const hi=best(gm.k);b.innerHTML=`<span class="n">0${i+1}</span><span class="spw"></span><span class="t">${gm.t}</span><span class="hi">${hi?'best '+hi:'new'}<br>${played.has(gm.k)?'played':'&nbsp;'}</span>`;b.querySelector('.spw').appendChild(SP[i]);b.onclick=()=>{markPlayed(gm.k);gm.open()};b.onmouseenter=()=>set(i);b.onfocus=()=>set(i);g.appendChild(b);rows.push(b)});
   const set=i=>{cur=(i+rows.length)%rows.length;rows.forEach((r,j)=>r.classList.toggle('on',j===cur))};set(0);rows[0].focus();
   const key=e=>{if(!win_.classList.contains('open')||!$('#grows'))return removeEventListener('keydown',key);if(e.code==='ArrowDown'){e.preventDefault();set(cur+1)}else if(e.code==='ArrowUp'){e.preventDefault();set(cur-1)}else if(e.code==='Enter'){e.preventDefault();rows[cur].click()}};addEventListener('keydown',key);onClose=()=>removeEventListener('keydown',key)})};
 {const msm=$('#msm');const SPG=[DEER,SLEIGH,GIFT,SNOWMAN,outlined(FLAKE)];GAMES.forEach((gm,i)=>{const b=document.createElement('button');b.className='mrow';const c=document.createElement('canvas');c.width=c.height=16;const x=c.getContext('2d');x.imageSmoothingEnabled=false;const sp=SPG[i],f=Math.min(16/sp.width,16/sp.height);x.drawImage(sp,(16-sp.width*f)/2,(16-sp.height*f)/2,sp.width*f,sp.height*f);c.className='gi';b.append(c,document.createTextNode(gm.t));b.onclick=()=>{$('#logo').click();close();markPlayed(gm.k);gm.open()};msm.appendChild(b)});
  $('#menu').querySelectorAll('.ml .mrow[data-k]').forEach(b=>{if(!PICO[b.dataset.k])return;const c=pico(b.dataset.k,16);c.className='mi';b.prepend(c)});
  const mh=$('#mhroom');const origSet=setMode;}
 const mhSync=()=>{const mh=$('#mhroom');if(mh)mh.textContent=mode==='pc'?'Programs':'In Santa\u2019s room';const ms=$('#mswitch');if(ms)ms.textContent=mode==='pc'?'Back to Santa\u2019s room':'Open Santa\u2019s computer'};new MutationObserver(mhSync).observe(document.body,{attributes:true,attributeFilter:['class']});
 let m0='pc';try{m0=localStorage.getItem('sr-mode')||'pc'}catch(e){}
 const boot=()=>{if(m0==='pc')setMode('pc')};img.complete&&img.naturalWidth?boot():img.addEventListener('load',boot);
 window.__setMode=setMode;}

/* All launches: Tavus's 22 launches since August 2025 (text pulled from santa.tavus.io) */
{const LAUNCHES=[{"c": "FACE", "d": "FEB 18, 2026", "t": "Phoenix-4", "s": "Real-time human rendering with emotional states, active listening and continuous facial motion in one system.", "l": "https://www.tavus.io/blog/phoenix-4-real-time-human-rendering-with-emotional-intelligence", "v": "FDxfK2xisoE"}, {"c": "FACE", "d": "SEP 10, 2026", "t": "Phoenix-4.5", "s": "Full-frame PALs that move with every word, 134 ms from audio to video.", "l": "https://www.tavus.io/phoenix", "v": ""}, {"c": "FACE", "d": "OCT 2026", "t": "Face Studio", "s": "Make a custom face for your PAL.", "l": "", "v": ""}, {"c": "EYES", "d": "FEB 10, 2026", "t": "Raven-1", "s": "A perception system that captures what people say, how they say it, and how they look when they say it.", "l": "https://www.tavus.io/blog/raven-1-bringing-emotional-intelligence-to-artificial-intelligence", "v": "GH9-EmgtABw"}, {"c": "EYES", "d": "NOV 2026", "t": "Raven-2", "s": "Perception that keeps up and keeps track. It sees, hears and understands people in real time.", "l": "https://www.tavus.io/raven", "v": ""}, {"c": "EARS", "d": "JAN 13, 2026", "t": "Sparrow-1", "s": "A multilingual audio model for conversational timing. It predicts when to listen, wait or speak.", "l": "https://www.tavus.io/blog/sparrow-1-human-level-conversational-timing-in-real-time-voice", "v": "LUlsaNeT3C8"}, {"c": "EARS", "d": "AUG 27, 2026", "t": "Sparrow-2", "s": "Turn-taking, interruptions, backchannels and the full acoustic scene, decided every 10 ms.", "l": "https://www.tavus.io/sparrow", "v": ""}, {"c": "PERSONALITY AND MEMORY", "d": "AUG 25, 2025", "t": "Objectives & Guardrails", "s": "Objectives and guardrails keep a PAL on track.", "l": "https://www.tavus.io/blog/introducing-objectives-guardrails", "v": ""}, {"c": "PERSONALITY AND MEMORY", "d": "AUG 26, 2025", "t": "Knowledge Base", "s": "Give a PAL the documents it needs to know its stuff.", "l": "https://www.tavus.io/blog/introducing-knowledge-base", "v": ""}, {"c": "PERSONALITY AND MEMORY", "d": "SEP 16, 2026", "t": "Memories", "s": "Long-term memory for PALs, so every conversation builds on the last.", "l": "https://www.tavus.io/blog/memories", "v": "Zhn-PGjZXg4"}, {"c": "SKILLS AND CAPABILITIES", "d": "JUL 8, 2026", "t": "PALs in Google Meet", "s": "Invite a PAL to Google Meet the way you’d invite any teammate.", "l": "https://www.tavus.io/blog/pals-can-now-enter-and-interact-in-google-meet", "v": ""}, {"c": "SKILLS AND CAPABILITIES", "d": "JUL 15, 2026", "t": "Magic Canvas", "s": "A shared, interactive canvas inside the conversation.", "l": "https://www.tavus.io/blog/magic-canvas-lets-a-conversation-finish-what-it-starts", "v": ""}, {"c": "SKILLS AND CAPABILITIES", "d": "JUL 20, 2026", "t": "Presentation Mode", "s": "Hand a PAL your deck and it presents it live.", "l": "https://www.tavus.io/blog/presentation-mode-gives-every-deck-a-pal-to-explain-it", "v": ""}, {"c": "SKILLS AND CAPABILITIES", "d": "NOV 2026", "t": "Connectors", "s": "Connect Gmail, Google Calendar, Notion, Linear, Stripe and more in one click, and add them to a PAL.", "l": "https://www.tavus.io/connectors", "v": ""}, {"c": "SKILLS AND CAPABILITIES", "d": "NOV 2026", "t": "Browser Use", "s": "PALs open your product in a browser, share their screen and click through it.", "l": "", "v": ""}, {"c": "BUILD", "d": "JUL 29, 2026", "t": "PAL Maker", "s": "Talk Charlie through the job and he builds an AI video agent with its own face and voice. No code.", "l": "https://www.tavus.io/pal-maker", "v": ""}, {"c": "BUILD", "d": "AUG 13, 2026", "t": "Deployments", "s": "Send your PAL into the world.", "l": "https://www.tavus.io/blog/introducing-deployments-send-your-pal-into-the-world", "v": ""}, {"c": "BUILD", "d": "OCT 2026", "t": "Starter Kits", "s": "Ready-to-go PALs for candidate screens, onboarding, coaching, tutoring, patient intake and more.", "l": "https://www.tavus.io/starter-kits", "v": ""}, {"c": "OUT IN THE WORLD", "d": "NOV 2025", "t": "PALs", "s": "Real-time, lifelike AI agents that can see, hear, respond, and even look like us. We call them PALs.", "l": "https://www.tavus.io/", "v": ""}, {"c": "OUT IN THE WORLD", "d": "NOV 25, 2025", "t": "AI Santa", "s": "Santa is real. And he’s back as a PAL.", "l": "https://www.tavus.io/blog/new-ai-santa", "v": ""}, {"c": "OUT IN THE WORLD", "d": "OCT 2026", "t": "The PAL’s Office", "s": "Eighteen desks, all taken, and every one of them is a PAL. The Corvette is inside.", "l": "", "v": "", "cta": "WALK IN"}, {"c": "OUT IN THE WORLD", "d": "DEC 2026", "t": "PAL Portal", "s": "A new kind of kiosk. A PAL appears on a transparent touchscreen, greets your customers and speaks 42+ languages.", "l": "https://www.tavus.io/kiosk", "v": ""}];
 const CATS=[['FACE','#b9b0ff','Expresses emotion and moves naturally, reacting in real time just like a person would.',[1150,110,210,210]],
  ['EYES','#ff9b5c','Reads your expressions, your focus, and the world around you to understand the full context.',[700,0,420,320]],
  ['EARS','#ff6b8a','Hears tone, hesitation, and the difference between a pause and a finished thought.',[40,60,280,220]],
  ['PERSONALITY AND MEMORY','#d08cff','Takes on the role, personality, and rules you give it.',[1030,330,340,170]],
  ['SKILLS AND CAPABILITIES','#5be35b','Presents decks, creates visuals on the fly, shares its screen, and joins your Zoom or Google Meet calls, all out of the box.',[556,500,275,250]],
  ['BUILD','#6ea8ff','Where a PAL gets made, set up and sent out.',[352,440,200,160]],
  ['OUT IN THE WORLD','#ffb347','Places you can meet a PAL.',[1150,110,210,210]]];
 const cat=n=>CATS.find(c=>c[0]===n);
 const mono=t=>t.toUpperCase();
 const shortDate=d=>d.replace(/ \d{1,2},/,'');
 const menu=$('#menu');
 /* panel */
 const panel=document.createElement('div');panel.id='mlaunch';panel.hidden=true;
 const cols=[['FACE','EYES'],['EARS','PERSONALITY AND MEMORY'],['SKILLS AND CAPABILITIES'],['BUILD','OUT IN THE WORLD']];
 panel.innerHTML='<div class="mlcols">'+cols.map(g=>'<div class="mlc">'+g.map(cn=>{const c=cat(cn);return '<div class="mlh mono"><i style="background:'+c[1]+'"></i>'+cn+'</div>'+LAUNCHES.filter(l=>l.c===cn).map(l=>'<button class="mli" data-t="'+l.t.replace(/"/g,'&quot;')+'">'+l.t+'</button>').join('')}).join('')+'</div>').join('')+'</div><div class="mlf"><span class="mono">'+LAUNCHES.length+' launches since August 2025</span><button class="mlfold" id="mlfold">Open the Launches folder</button></div>';
 menu.appendChild(panel);
 const row=document.createElement('button');row.className='mrow mall';row.id='mlrow';row.innerHTML='<svg class="mi" viewBox="0 0 16 16" aria-hidden="true" shape-rendering="crispEdges"><path fill="#ff6b8a" d="M7 1h2v2h1v2h1v5H5V5h1V3h1z"/><path fill="#140206" d="M7 5h2v2H7zM5 10h6v1H5zM4 11h1v2H4zM11 11h1v2h-1zM6 13h1v2H6zM9 13h1v2H9z"/></svg>All launches <span class="chev">&rsaquo;</span>';
 const sw=menu.querySelector('[data-k="switch"]');sw.parentElement.insertBefore(row,sw);
 const showPanel=v=>{panel.hidden=!v;row.classList.toggle('on',v)};
 row.onclick=e=>{e.stopPropagation();showPanel(panel.hidden)};
 row.onpointerenter=()=>showPanel(true);
 menu.querySelectorAll('.mrow:not(#mlrow),.mpal,.mh').forEach(el=>el.addEventListener('pointerenter',()=>{if(!panel.contains(el))showPanel(false)}));
 new MutationObserver(()=>{if(menu.hidden)showPanel(false)}).observe(menu,{attributes:true,attributeFilter:['hidden']});
 const closeMenu=()=>{$('#logo').click()};
 /* card window */
 const thumb=l=>{const c=cat(l.c);if(l.v)return '<div class="lthumb vid"><img src="https://i.ytimg.com/vi/'+l.v+'/hqdefault.jpg" alt="" onerror="this.parentElement.classList.add(\'noimg\');this.remove()"><a class="lplay mono" href="https://www.youtube.com/watch?v='+l.v+'" target="_blank" rel="noopener">&#9655; Play the launch video</a></div>';
  return '<div class="lthumb art" style="--c:'+c[1]+'"><span class="serif">'+l.t+'</span><span class="lart" data-c="'+c[3].join(',')+'"></span></div>'};
 const openLaunch=t=>{const i=LAUNCHES.findIndex(l=>l.t===t);if(i<0)return;const l=LAUNCHES[i],c=cat(l.c);const sib=LAUNCHES.filter(x=>x.c===l.c);const j=sib.indexOf(l);const prev=sib[(j-1+sib.length)%sib.length],next=sib[(j+1)%sib.length];
  close();win_.classList.add('launch');
  open(mono(l.t),'<div class="lc"><div class="lband mono" style="--c:'+c[1]+'"><span><i></i>'+l.c+'</span><span>'+l.d+'</span></div>'+thumb(l)+'<h3 class="serif">'+l.t+'</h3><p>'+l.s+'</p><div class="lrow">'+(l.l?'<a class="lopen mono" href="'+l.l+'" target="_blank" rel="noopener">'+(l.cta||'Open on tavus.io')+'</a>':(l.cta?'<span class="lopen mono dim">'+l.cta+'</span>':'<span></span>'))+'<span class="lnav mono"><button class="lprev" aria-label="Previous: '+prev.t+'" title="'+prev.t+'">&lsaquo;</button><button class="lnext" aria-label="Next: '+next.t+'">'+mono(next.t)+' <b>&rsaquo;</b></button></span></div></div>',()=>{
   const a=body.querySelector('.lart');if(a){const [x,y,w,h]=a.dataset.c.split(',').map(Number);a.appendChild(crop(x,y,w,h,.72))}
   body.querySelector('.lprev').onclick=()=>openLaunch(prev.t);body.querySelector('.lnext').onclick=()=>openLaunch(next.t)})};
 const openFolder=()=>{close();win_.classList.add('wide','lfold');open('Launches','<div class="lf"><div class="lfhead"><h2 class="serif">Launches</h2><span>'+LAUNCHES.length+' since August 2025.</span></div>'+CATS.map(c=>'<section class="lsec"><div class="mlh mono"><i style="background:'+c[1]+'"></i>'+c[0]+'</div><p class="lblurb">'+c[2]+'</p><div class="lgrid">'+LAUNCHES.filter(l=>l.c===c[0]).map(l=>'<button class="lfi" data-t="'+l.t.replace(/"/g,'&quot;')+'"><span class="serif">'+l.t+'</span><span class="mono">'+shortDate(l.d)+'</span></button>').join('')+'</div></section>').join('')+'</div>',()=>{body.querySelectorAll('.lfi').forEach(b=>b.onclick=()=>openLaunch(b.dataset.t))})};
 panel.querySelectorAll('.mli').forEach(b=>b.onclick=()=>{closeMenu();openLaunch(b.dataset.t)});
 $('#mlfold').onclick=()=>{closeMenu();openFolder()};
 act.launches=openFolder;window.__openLaunch=openLaunch;}

/* Santa hat on the call window, screensaver and the opening postcard */
{const HAT='<svg class="whhat" viewBox="0 0 16 12" aria-hidden="true" shape-rendering="crispEdges"><path fill="#e0343f" d="M3 2h7v1h1v1h1v1h1v1h1v2H5V7H4V5H3z"/><path fill="#f7f4ef" d="M2 8h12v2H2zM12 1h2v2h-2z"/></svg>';
 const hat=document.createElement('span');hat.className='whatw';hat.innerHTML=HAT;win_.appendChild(hat);
 /* screensaver */
 const sv=document.createElement('div');sv.id='saver';sv.hidden=true;sv.innerHTML='<canvas id="svc"></canvas><div class="svlogo" id="svlogo">'+HAT.replace('whhat','svhat')+($('#bar .logo svg')||{outerHTML:''}).outerHTML+'</div><p class="mono">Move the mouse or press a key</p>';stage.appendChild(sv);
 let idleT=0,svOn=false,svRaf=0,last=0;const IDLE=75000;
 const busy=()=>game||win_.classList.contains('callw')||sv.hidden===false;
 const startSaver=()=>{if(busy()||!document.hasFocus())return;svOn=true;sv.hidden=false;const c=$('#svc'),k=c.getContext('2d');c.width=stage.clientWidth;c.height=stage.clientHeight;const stars=Array.from({length:140},()=>({x:Math.random()*c.width,y:Math.random()*c.height,p:Math.random()*6.28,s:Math.random()<.2?2:1}));const lg=$('#svlogo');let x=c.width*.4,y=c.height*.4,vx=RM?0:1.1,vy=RM?0:.9;const step=t=>{if(!svOn)return;k.fillStyle='#0a0406';k.fillRect(0,0,c.width,c.height);k.fillStyle='#f7f4ef';for(const st of stars){const a=.35+.65*Math.abs(Math.sin(t/900+st.p));k.globalAlpha=a;k.fillRect(st.x|0,st.y|0,st.s,st.s)}k.globalAlpha=1;const w=lg.offsetWidth,h=lg.offsetHeight;x+=vx;y+=vy;if(x<0||x+w>c.width)vx=-vx;if(y<0||y+h>c.height)vy=-vy;lg.style.transform='translate('+(x|0)+'px,'+(y|0)+'px)';svRaf=requestAnimationFrame(step)};svRaf=requestAnimationFrame(step)};
 const stopSaver=()=>{if(!svOn)return;svOn=false;cancelAnimationFrame(svRaf);sv.hidden=true};
 const poke=()=>{stopSaver();clearTimeout(idleT);idleT=setTimeout(startSaver,IDLE)};
 ['pointermove','pointerdown','keydown','wheel','touchstart'].forEach(ev=>addEventListener(ev,poke,{passive:true}));poke();
 window.__saver=startSaver;
 /* opening postcard */
 const intro=document.createElement('div');intro.id='intro';intro.innerHTML='<canvas class="ibg" id="ibg" aria-hidden="true"></canvas><div class="pc"><div class="pcl"><span class="oval" id="pcface"></span></div><div class="pcr"><span class="stamp" aria-hidden="true"><span class="sin" id="simg"><span class="stop">North Pole</span><span class="sbot"><span>Christmas 2026</span><b>25</b></span></span><svg class="pmark" viewBox="0 0 220 110"><g fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="52" cy="55" r="44"/><circle cx="52" cy="55" r="37"/><path d="M104 36c9-6 18 6 27 0s18 6 27 0 18 6 27 0 18 6 27 0M104 48c9-6 18 6 27 0s18 6 27 0 18 6 27 0 18 6 27 0M104 60c9-6 18 6 27 0s18 6 27 0 18 6 27 0 18 6 27 0M104 72c9-6 18 6 27 0s18 6 27 0 18 6 27 0 18 6 27 0"/></g><defs><path id="pmc" d="M52 55m-31 0a31 31 0 1 1 62 0a31 31 0 1 1-62 0"/></defs><text font-family="Archivo Narrow,Inter,sans-serif" font-size="8.5" letter-spacing="1.4" fill="currentColor"><textPath href="#pmc" startOffset="2%">NORTH POLE \u00b7 DEC 24 \u00b7 2026 \u00b7 AIR MAIL</textPath></text><text x="52" y="52" text-anchor="middle" font-family="Archivo Narrow,Inter,sans-serif" font-size="9" letter-spacing="1" fill="currentColor">DEC 24</text><text x="52" y="63" text-anchor="middle" font-family="Archivo Narrow,Inter,sans-serif" font-size="7.5" letter-spacing="1" fill="currentColor">11:58 PM</text></svg></span><h1 class="serif">AI Santa</h1><span class="mono pw">Powered by</span>'+($('#bar .logo svg')||{outerHTML:''}).outerHTML+'<span class="mono room">Santa\u2019s room edition \u00b7 just for fun</span></div></div><button class="mono go" id="introgo"><i></i>Click for sound</button><button class="mono quiet" id="introq">Enter quietly</button><span class="mono find" id="find">Finding Santa</span>';
 let seenIntro=false;try{seenIntro=sessionStorage.getItem('sr-intro')==='1'}catch(e){}
 intro.setAttribute('role','dialog');intro.setAttribute('aria-modal','true');intro.setAttribute('aria-label','AI Santa, Santa\u2019s room edition');
 if(!seenIntro){document.body.appendChild(intro);document.body.classList.add('introon');
  /* animated tile background like Tavus's: dark shifting squares + drifting snow dots */
  {const c=$('#ibg'),k=c.getContext('2d');const PAL=['#2b1f2b','#2a2630','#352428','#2e2a24','#1f1a22','#3a2c33','#262a30','#332a2a','#24202a','#302226'];const CS=4;let cols=0,rows=0,cells=[];
   const dots=Array.from({length:60},()=>({x:Math.random(),y:Math.random(),v:.0025+Math.random()*.004}));
   const paint=()=>{for(let i=0;i<cells.length;i++){k.fillStyle=cells[i];k.fillRect((i%cols)*CS,(i/cols|0)*CS,CS,CS)}k.fillStyle='#f6efe2';dots.forEach(d=>k.fillRect(d.x*c.width|0,d.y*c.height|0,1,1))};
   const size=()=>{cols=Math.ceil(innerWidth/26);rows=Math.ceil(innerHeight/26);c.width=cols*CS;c.height=rows*CS;cells=Array.from({length:cols*rows},()=>PAL[Math.random()*PAL.length|0]);paint()};size();addEventListener('resize',size);
   let last=0;const loop=now=>{if(!intro.isConnected)return;if(now-last>120){last=now;if(!RM){const n=Math.max(8,cells.length*.015|0);for(let j=0;j<n;j++)cells[Math.random()*cells.length|0]=PAL[Math.random()*PAL.length|0];dots.forEach(d=>{d.y+=d.v;if(d.y>1){d.y=0;d.x=Math.random()}})}paint()}requestAnimationFrame(loop)};requestAnimationFrame(loop)}
  /* loading screen, Tavus style: pixel-grid sky, star streaks, segmented bar, status lines */
  const boot=document.createElement('div');boot.id='boot';boot.innerHTML='<canvas id="bootc"></canvas><div class="bc">'+($('#bar .logo svg')||{outerHTML:''}).outerHTML+'<div class="pb" aria-hidden="true">'+'<i></i>'.repeat(10)+'</div><div class="bt mono" id="bootmsg" role="status">Lighting the fire</div></div><button class="skip mono" id="bootskip">Press any key to skip</button>';
  document.body.appendChild(boot);document.body.classList.add('booton');
  const bc=$('#bootc'),bk=bc.getContext('2d');const T=8;let bw=0,bh=0;const tiles=[],stars=[];
  const size=()=>{bw=bc.width=Math.ceil(innerWidth/T);bh=bc.height=Math.ceil(innerHeight/T);tiles.length=0;const cs=Math.max(14,Math.round(bw/10));for(let y=0;y<bh;y+=cs)for(let x=0;x<bw;x+=cs){const hue=[[46,30,46],[34,38,46],[52,36,34],[40,40,36],[34,30,40],[46,38,42]][Math.random()*6|0];tiles.push([x,y,cs,hue])}};size();addEventListener('resize',size);
  for(let i=0;i<70;i++)stars.push({x:Math.random()*bw,y:Math.random()*bh,v:.35+Math.random()*.9,l:2+Math.random()*4,c:Math.random()<.14?'#5be35b':Math.random()<.14?'#ff6b8a':'#f6efe2'});
  const MSGS=['Lighting the fire','Tuning the radio','Waking the reindeer','Finding Santa'];const t0=performance.now();let done=false,braf=0;
  const draw=now=>{if(done)return;const k=Math.min(1,(now-t0)/2600);bk.clearRect(0,0,bw,bh);tiles.forEach(([x,y,c,h])=>{bk.fillStyle=`rgb(${h[0]},${h[1]},${h[2]})`;bk.fillRect(x,y,c,c)});
   stars.forEach(s=>{s.x-=s.v*.7;s.y+=s.v;if(s.y>bh||s.x<0){s.y=-4;s.x=Math.random()*bw}bk.fillStyle=s.c;for(let j=0;j<s.l;j++)bk.fillRect(s.x+j*.6|0,s.y-j|0,1,1)});
   const segs=[...boot.querySelectorAll('.pb i')];const n=Math.round(k*segs.length);segs.forEach((e,i)=>e.classList.toggle('on',i<n));const m=$('#bootmsg');const mi=Math.min(MSGS.length-1,Math.floor(k*MSGS.length));if(m&&m.textContent!==MSGS[mi])m.textContent=MSGS[mi];
   if(k>=1&&img.complete)endBoot();else braf=requestAnimationFrame(draw)};
  const endBoot=()=>{if(done)return;done=true;cancelAnimationFrame(braf);boot.classList.add('out');document.body.classList.remove('booton');setTimeout(()=>boot.remove(),500);removeEventListener('keydown',skipK,true);const g=$('#introgo');g&&g.focus()};
  const skipK=e=>{if(e.key==='Tab')return;e.stopPropagation();endBoot()};addEventListener('keydown',skipK,true);$('#bootskip').onclick=endBoot;boot.onclick=e=>{if(e.target===boot||e.target.closest('.bc'))endBoot()};
  braf=requestAnimationFrame(draw);setTimeout(endBoot,7000);window.__boot=endBoot}
 const engrave=window.__engrave=(x,y,w,h,W,H)=>{const c=document.createElement('canvas');c.width=W;c.height=H;const k=c.getContext('2d');k.drawImage(img,x,y,w,h,0,0,W,H);const d=k.getImageData(0,0,W,H),p=d.data;const A=[47,74,58],B=[239,230,210];const M=[[0,8,2,10],[12,4,14,6],[3,11,1,9],[15,7,13,5]];for(let j=0;j<H;j++)for(let i=0;i<W;i++){const o=(j*W+i)*4;let l=(p[o]*.299+p[o+1]*.587+p[o+2]*.114)/255;l=Math.min(1,Math.max(0,(l-.1)*1.3));const th=(M[j&3][i&3]+.5)/16;const m=l*.5+(l>th?.5:0);p[o]=A[0]+(B[0]-A[0])*m;p[o+1]=A[1]+(B[1]-A[1])*m;p[o+2]=A[2]+(B[2]-A[2])*m}k.putImageData(d,0,0);return c};
 const face=()=>{const f=$('#pcface');if(f&&!f.dataset.ok&&img.naturalWidth){const c=crop(1135,95,240,260,.9);f.appendChild(c);f.dataset.ok=1;$('#find').textContent='Santa found';const si=$('#simg');if(si)si.prepend(engrave(1125,85,240,260,240,260))}};img.complete&&img.naturalWidth?face():img.addEventListener('load',face);
 const enter=snd=>{try{sessionStorage.setItem('sr-intro','1')}catch(e){}if(!intro.isConnected)return;if(snd)setSound(true);intro.classList.add('out');document.body.classList.remove('introon');setTimeout(()=>intro.remove(),500);poke();setTimeout(()=>{if(!win_.classList.contains('open')&&!game){const h=HOT[0];visit(h,true);act.santa(h)}},650)};
 intro.querySelector('#introgo').onclick=()=>enter(true);intro.querySelector('#introq').onclick=e=>{e.stopPropagation();enter(false)};intro.onclick=e=>{if(e.target===intro||e.target.id==='ibg'||e.target.closest('.pc'))enter(true)};
 addEventListener('keydown',e=>{if(document.body.classList.contains('introon')&&(e.key==='Enter'||e.key===' '))enter(true)});
 window.__enter=enter;}

/* start menu on the logo */
{const menu=$('#menu'),logo=$('#logo');if(menu&&logo){const toggleMenu=v=>{const on=v===undefined?menu.hidden:v;menu.hidden=!on;logo.classList.toggle('on',on);logo.setAttribute('aria-expanded',on);if(!on&&menu.contains(document.activeElement)){(document.body.classList.contains('pc')&&$('#tlogo')||logo).focus()}if(on){setTimeout(()=>{const b=menu.querySelector('button');b&&b.focus()},0);const f=$('#mface');if(f&&!f.dataset.ok&&img.naturalWidth){portrait(f);f.dataset.ok=1}$('#msnd').textContent=soundOn?'Sound on':'Sound off'}};
 logo.onclick=e=>{e.stopPropagation();toggleMenu()};
 menu.querySelectorAll('[data-k]').forEach(b=>b.onclick=()=>{const k=b.dataset.k;toggleMenu(false);if(k==='switch'){window.__setMode&&window.__setMode(document.body.classList.contains('pc')?'room':'pc');return}const h=HOT.find(x=>x.k===k&&!x.drop)||HOT.find(x=>x.k===k);if(h&&act[k]){close();visit(h);act[k](h)}});
 $('#msnd').onclick=()=>{setSound(!soundOn);$('#msnd').textContent=soundOn?'Sound on':'Sound off'};
 $('#mrestart').onclick=()=>{try{Object.keys(localStorage).filter(k=>k.startsWith('sr-')).forEach(k=>localStorage.removeItem(k));sessionStorage.removeItem('sr-intro')}catch(e){}location.reload()};
 document.addEventListener('pointerdown',e=>{if(!menu.hidden&&!menu.contains(e.target)&&!logo.contains(e.target))toggleMenu(false)});
 addEventListener('keydown',e=>{if(e.key==='Escape'&&!menu.hidden)toggleMenu(false)})}}
}
