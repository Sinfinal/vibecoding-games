'use strict';

const $=id=>document.getElementById(id);
const audio=new Soundtrack();
const ctx=$('hud').getContext('2d');
let state='menu', battle, stage, best=0, activePointer=false, lockedBefore=false;
const prefs={sensitivity:1,fov:74,volume:.62,quality:1,shake:.78,music:true};
try{
  Object.assign(prefs,JSON.parse(localStorage.getItem('redshift-settings')||'{}'));
  best=Number(localStorage.getItem('redshift-score'))||0;
}catch{}
function save(){
  try{
    localStorage.setItem('redshift-settings',JSON.stringify(prefs));
    localStorage.setItem('redshift-score',String(best));
  }catch{}
  $('best').textContent=String(best).padStart(6,'0');
  $('sound').classList.toggle('off',prefs.volume===0);
  $('sound').setAttribute('aria-pressed',String(prefs.volume!==0));
}
save();
const assets=[skyURL,platesURL,hangarURL,deckURL,droneURL,effectsURL,'assets/carbine.png','assets/sight.png'].map(url=>{
  const img=new Image();
  img.src=url;
  return img;
});
const motes=Array.from({length:64},()=>[Math.random(),Math.random(),random(.18,1),random(.3,1.9)]);
function embers(time){
  const c=$('embers').getContext('2d');
  c.clearRect(0,0,innerWidth,innerHeight);
  c.fillStyle='#ff5027';
  for(const [u,v,k,size] of motes){
    const x=((u+time*.008*k)%1)*innerWidth;
    const y=((v+1-(time*.035*k)%1)%1)*innerHeight;
    c.globalAlpha=.72*k*(.67+.33*Math.sin(time*2+v*50));
    c.fillRect(x,y,size,size*1.8);
  }
}
function resize(){
  $('embers').width=innerWidth;
  $('embers').height=innerHeight;
  const d=Math.min(devicePixelRatio,2);
  $('hud').width=innerWidth*d;
  $('hud').height=innerHeight*d;
  ctx.setTransform(d,0,0,d,0,0);
  if(stage)stage.resize(prefs.quality);
}
window.addEventListener('resize',resize);
resize();
const white='#fffaf1', red='#ff5137', cyan='#7df0fb', gold='#ffcf79';
// The effects atlas stores light over opaque black. Convert one tile once so
// the transparent HUD never occludes the WebGL scene with the atlas background.
function prepareMuzzleFlash(tile){
  const canvas=document.createElement('canvas');
  canvas.width=tile.width;
  canvas.height=tile.height;
  const paint=canvas.getContext('2d');
  paint.drawImage(tile,0,0);
  const frame=paint.getImageData(0,0,canvas.width,canvas.height);
  const rgba=frame.data;
  for(let i=0;i<rgba.length;i+=4){
    const peak=Math.max(rgba[i],rgba[i+1],rgba[i+2]);
    if(peak<=8){
      rgba[i+3]=0;
      continue;
    }
    // Preserve the color of dim embers as their coverage decreases.
    const scale=255/peak;
    rgba[i]*=scale;
    rgba[i+1]*=scale;
    rgba[i+2]*=scale;
    rgba[i+3]=255*(peak-8)/247;
  }
  paint.putImageData(frame,0,0);
  const radius=canvas.width/2;
  const edge=paint.createRadialGradient(radius,radius,radius*.74,radius,radius,radius);
  edge.addColorStop(0,'white');
  edge.addColorStop(1,'transparent');
  paint.globalCompositeOperation='destination-in';
  paint.fillStyle=edge;
  paint.fillRect(0,0,canvas.width,canvas.height);
  return canvas;
}

function drawViewmodel(g,c,w,h){
  const p=g.p;
  const hip=assets[6],ads=assets[7];
  const zoom=p.aim;
  const shift=p.reload?Math.sin(Math.PI*p.reload/p.reloadTime):0;
  const stride=p.stride;
  const swing=p.speed/7;
  const transition=Math.sin(Math.PI*zoom);
  const lift=p.kick*.019+Math.sin(g.elapsed*2)*.0015;
  const drift=Math.sin(stride)*swing*.011+p.swayX;
  const bounce=Math.cos(stride*2)*swing*.008+p.swayY;
  const handWidth=Math.max(w*.68,h*1.02);
  const handHeight=handWidth*hip.height/hip.width;
  const cx=w*.5,cy=h*.5;
  const light=(x,y,r,alpha)=>{
    const grad=c.createRadialGradient(x,y,0,x,y,r);
    grad.addColorStop(0,'rgba(255,255,210,'+alpha+')');
    grad.addColorStop(.22,'rgba(255,147,45,'+(alpha*.77)+')');
    grad.addColorStop(1,'rgba(255,67,10,0)');
    c.fillStyle=grad;c.fillRect(x-r,y-r,r*2,r*2);
  };
  c.save();
  if(zoom<.6){
    const travel=Math.min(1,zoom/.6);
    const left=cx-handWidth*(.107+travel*.093)+drift*h;
    const top=h*(.524+bounce+shift*.36+p.dash*.79-lift+transition*.076);
    c.translate(left+handWidth*.6,top+handHeight*.6);
    c.rotate(-.044*transition-shift*.32+drift*.36+p.kick*.019);
    c.translate(-handWidth*.6,-handHeight*.6);
    const size=handWidth*(1+p.kick*.024+shift*.17);
    const mx=size*.221,my=size*hip.height/hip.width*.171;
    const intensity=clamp(p.flash/.052,0,1);
    if(intensity>0){
      const flashSize=h*(.27-.05*intensity);
      c.save();
      c.translate(mx,my);
      c.rotate(g.shots*2.1);
      c.globalAlpha=Math.sqrt(intensity);
      c.drawImage(g.stage.muzzleFlash,-flashSize/2,-flashSize/2,flashSize,flashSize);
      c.restore();
    }
    c.drawImage(hip,0,0,size,size*hip.height/hip.width);
    if(intensity>0){
      c.save();
      c.globalCompositeOperation='lighter';
      light(mx,my,h*.155,intensity*.56);
      light(mx,my,h*.042,intensity*.97);
      c.restore();
    }
  }else{
    const size=h*(.864+p.kick*.019);
    c.translate(cx+drift*h*.18,cy+h*(.19*(1-zoom)-lift*.35));
    c.rotate(-.05*transition+drift*.18);
    c.drawImage(ads,-size*.5,-size*.232,size,size);
    c.globalCompositeOperation='lighter';
    const glass=c.createLinearGradient(0,-size*.11,0,size*.14);
    glass.addColorStop(0,'rgba(104,220,255,.14)');
    glass.addColorStop(1,'rgba(43,104,120,.035)');
    c.fillStyle=glass;
    c.beginPath();
    c.moveTo(-size*.128,-size*.093);c.lineTo(size*.128,-size*.093);
    c.lineTo(size*.167,size*.095);c.lineTo(-size*.167,size*.095);
    c.fill();
    if(p.flash>0)light(0,size*.102,h*.157,p.flash*7.5);
  }
  c.restore();
}
function hud(g){
  const w=innerWidth,h=innerHeight,c=ctx,p=g.p;
  const x=w/2,y=h/2;
  const scale=clamp(Math.min(w/1300,h/780),.73,1.42);
  c.clearRect(0,0,w,h);
  drawViewmodel(g,c,w,h);
  const damage=clamp(1-p.sinceHit*1.9,0,1);
  const vig=c.createRadialGradient(x,y,h*.25,x,y,Math.max(w*.6,h*.8));
  vig.addColorStop(0,'transparent');
  vig.addColorStop(1,damage||p.health<35?'rgba(193,17,0,'+(.3+damage*.7)+')':'rgba(0,0,0,.72)');
  c.fillStyle=vig;
  c.fillRect(0,0,w,h);
  function line(x1,y1,x2,y2,col,width=1){
    c.strokeStyle=col;c.lineWidth=width;
    c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.stroke();
  }
  function rect(left,top,width,height,col){
    c.fillStyle=col;c.fillRect(left,top,width,height);
  }
  function text(str,left,top,size,col=white,align='left',weight=600){
    c.font=weight+' '+size+'px Bahnschrift, "Microsoft YaHei", sans-serif';
    c.fillStyle=col;c.textAlign=align;c.textBaseline='middle';
    c.shadowBlur=5;c.shadowColor='#000c';c.fillText(str,left,top);c.shadowBlur=0;
  }
  const edge=Math.round(Math.min(w*.035,50));
  c.save();c.translate(edge,edge);c.scale(scale,scale);
  rect(0,0,220,60,'#090f17ba');rect(0,0,4,60,red);
  text('据点防御   /   0'+g.wave+' — 03',17,17,14);
  text('剩余目标   '+(waves[g.wave-1].length-g.spawned+g.enemies.length),17,42,17,gold);
  text(String(g.score).padStart(6,'0'),0,85,26);
  if(g.chain>0&&g.combo>=2)text('连续击毁  ×'+g.combo,107,85,15,gold);
  c.restore();
  // Heading-relative radar lets the player track threats outside the viewing cone.
  c.save();c.translate(w-edge-63*scale,edge+63*scale);c.scale(scale,scale);
  c.fillStyle='#091217b8';c.beginPath();c.arc(0,0,63,0,TAU);c.fill();
  for(const r of [31,62]){
    c.beginPath();c.arc(0,0,r,0,TAU);c.strokeStyle='#dbede968';c.lineWidth=1;c.stroke();
  }
  line(-42,-46,0,0,'#ffffff68');line(42,-46,0,0,'#ffffff68');
  c.beginPath();c.moveTo(-5,5);c.lineTo(0,-7);c.lineTo(5,5);c.closePath();c.fillStyle=cyan;c.fill();
  for(const e of g.enemies){
    const r=e.obj.position.clone().sub(p.pos).applyAxisAngle(up,-p.yaw);
    const s=Math.min(2.3,56/Math.hypot(r.x,r.z));
    const dot=e.boss?5:3;
    rect(r.x*s-dot,r.z*s-dot,dot*2,dot*2,e.windup>0?gold:red);
  }
  c.restore();
  const boss=g.enemies.find(e=>e.boss);
  if(boss){
    text('日蚀母舰',x,edge+8,17,white,'center');
    const width=w*.29;
    rect(x-width/2,edge+26,width,6,'#181619af');
    rect(x-width/2,edge+26,width*boss.hp/boss.max,6,red);
  }
  // World-space brackets appear during an incoming burst or on a damaged target.
  for(const e of g.enemies){
    const at=e.obj.position.clone();
    const dist=at.distanceTo(p.pos);
    if(g.distanceToWall(p.pos,at.clone().sub(p.pos).normalize())<dist-e.sc*.45)continue;
    at.project(g.camera);
    if(at.z>1||at.z<0)continue;
    const a=x+at.x*x,b=y-at.y*y;
    const radius=h*.54*e.sc/dist;
    if(e.windup>0){
      c.beginPath();c.arc(a,b,radius+6,-Math.PI/2,TAU*(1-e.windup/(e.boss?.84:.69))-Math.PI/2);
      c.lineWidth=2.4;c.strokeStyle=gold;c.stroke();
    }
    if(e.hp<e.max&&!e.boss){
      rect(a-23,b-radius-13,46,4,'#100d0fcf');
      rect(a-23,b-radius-13,46*e.hp/e.max,4,e.stun?cyan:red);
    }
  }
  if(g.strikeTime>0){
    const danger=Math.hypot(p.pos.x-g.zone.position.x,p.pos.z-g.zone.position.z)<4;
    rect(x-132,y+97,264,32,'#11090cd6');
    text(danger?'轨道打击  /  移出红圈   '+g.strikeTime.toFixed(1):'已脱离打击区',x,y+113,16,danger?'#ff795d':cyan,'center');
  }
  if(damage>0){
    c.save();c.translate(x,y);c.rotate(p.damageAngle);
    c.strokeStyle='rgba(255,55,20,'+damage+')';c.lineWidth=6;
    c.beginPath();c.arc(0,0,h*.195,-1.97,-1.17);c.stroke();c.restore();
  }
  const spread=7+p.speed*.67+p.kick*9;
  c.save();c.translate(x,y);
  if(p.aim<.8&&!p.reload){
    for(let k=0;k<4;k++){
      c.rotate(Math.PI/2);
      line(spread,0,spread+8,0,'#181823aa',3.6);
      line(spread,0,spread+8,0,white,1.7);
    }
  }
  if(p.aim>.6){
    c.beginPath();c.arc(0,0,5.3,0,TAU);
    c.strokeStyle='#28150ec9';c.lineWidth=1.5;c.stroke();
    c.shadowColor='#ff3300';c.shadowBlur=9;
  }
  c.beginPath();c.arc(0,0,p.aim>.5?3.5:1.7,0,TAU);
  c.fillStyle=p.aim>.5?'#ff4022':white;c.fill();c.strokeStyle='#2308078c';c.lineWidth=1;c.stroke();c.shadowBlur=0;
  if(p.hit>0){
    c.rotate(Math.PI/4);
    c.globalAlpha=Math.min(1,p.hit*14);
    for(let k=0;k<4;k++){
      c.rotate(Math.PI/2);
      line(6,0,p.kill?22:14,0,p.kill?red:p.core?gold:white,p.kill?3:2);
    }
  }
  c.restore();
  g.messages.slice(0,4).forEach((msg,i)=>{
    c.globalAlpha=clamp(msg.life*3,0,1);
    text(msg.text,x+44,y-35-i*22-(1.37-msg.life)*17,16*scale,gold);
  });
  c.globalAlpha=1;
  if(p.reload){
    text('更换电芯',x,y+72,14,white,'center');
    rect(x-50,y+89,100,3,'#0909099c');rect(x-50,y+89,100*(1-p.reload/p.reloadTime),3,cyan);
  }else if(p.ammo<8) text('[ R ]  换弹',x,y+68,15,gold,'center');
  if(g.phaseTime<2.65){
    c.globalAlpha=Math.min(1,(2.65-g.phaseTime)*2);
    const banner=c.createLinearGradient(x-205*scale,0,x+205*scale,0);
    for(const [stop,alpha] of [[0,0],[.26,.68],[.74,.68],[1,0]])banner.addColorStop(stop,'rgba(12,9,12,'+alpha+')');
    rect(x-205*scale,h*.22-24*scale,410*scale,(g.wave===1?75:47)*scale,banner);
    text(['第一波   /   侦察机群','第二波   /   装甲增援','最终波   /   日蚀降临'][g.wave-1],x,h*.22,24*scale,white,'center');
    if(g.wave===1)text('瞄准发光核心  ·  按 Q 释放脉冲',x,h*.22+29*scale,15*scale,white,'center');
    c.globalAlpha=1;
  }
  c.save();c.translate(edge,h-edge);c.scale(scale,scale);
  text('+',0,-37,34,p.health<35?red:cyan);
  text(Math.ceil(p.health),27,-36,38);
  text('/  '+p.maxHealth,99,-32,17,'#dbdee5');
  rect(0,-11,205,8,'#160e10bb');
  rect(0,-11,205*p.health/p.maxHealth,8,p.health<35?red:cyan);
  for(let k=1;k<10;k++)rect(k*20.5,-11,2,8,'#0b1014a6');
  c.restore();
  c.save();c.translate(w-edge,h-edge);c.scale(scale,scale);
  text('PC-77    /    脉冲卡宾枪',0,-62,15,white,'right');
  text(String(p.ammo).padStart(2,'0'),-62,-24,50,p.ammo<8?gold:white,'right');
  text('/  ∞',0,-19,28,white,'right');
  c.restore();
  const barY=w<730?h-edge-94*scale:h-edge-23*scale;
  c.save();c.translate(x,barY);c.scale(scale,scale);
  for(const [label,left,remaining,total] of [['C   冲刺',-116,p.dashWait,p.cooldown],['Q   脉冲',6,p.blastWait,10]]){
    rect(left,-19,110,36,'#0b1015ba');
    text(remaining>0?remaining.toFixed(1)+' s':label,left+55,-2,15,remaining>0?'#e7c596':white,'center');
    rect(left,15,110*(1-remaining/total),2,cyan);
  }
  c.restore();
  if(!activePointer&&g.phaseTime<6)text('移动鼠标瞄准，或用方向键转向',x,h*.76,14,white,'center');
}
function panel(title,kicker,content,actions){
  $('heading').textContent=title;
  $('kicker').textContent=kicker;
  $('content').replaceChildren();
  $('buttons').replaceChildren();
  $('overlay').hidden=false;
  if(typeof content==='string')$('content').innerHTML=content;
  else content($('content'));
  for(const [name,fn] of actions){
    const btn=document.createElement('button');
    btn.textContent=name;btn.onclick=fn;
    $('buttons').append(btn);
  }
}
function leaveBattle(next){
  state=next;
  battle?.release();
  if(document.pointerLockElement)document.exitPointerLock();
}
function play(){
  $('menu').hidden=true;
  $('overlay').hidden=true;
  state='playing';
  clock=performance.now();
  audio.init(prefs.volume);
  lockedBefore=false;
  try{
    const req=$('world').requestPointerLock();
    req?.catch(()=>{});
  }catch{}
}
async function start(){
  if(state==='loading')return;
  state='loading';
  $('start').querySelector('span').textContent='正在部署…';
  $('error').textContent='';
  try{
    audio.init(prefs.volume);
    if(!battle){
      await Promise.all(assets.map(img=>img.decode()));
      stage=new Outpost($('world'),...assets);
      stage.muzzleFlash=prepareMuzzleFlash(stage.frames[0].image);
      battle=new Battle(stage,audio,prefs);
      resize();
    }
    battle.reset();
    play();
  }catch(e){
    console.error(e);
    $('error').textContent='启动失败，请用开启硬件加速的 Chrome 或 Edge 重试。';
    home();
  }finally{
    $('start').querySelector('span').innerHTML='<i class="play"></i>开始行动';
  }
}
function home(){
  leaveBattle('menu');
  $('menu').hidden=false;
  $('overlay').hidden=true;
  battle?.clear();
  ctx.clearRect(0,0,innerWidth,innerHeight);
}
function pause(){
  leaveBattle('paused');
  panel('行动暂停','PAUSED','<p>第 '+battle.wave+' 波　 / 　得分 '+battle.score+'</p>',
    [['继续',play],['设置',settings],['操作',guide],['退出',home]]);
}
function closeSub(){
  if($('menu').hidden)pause();
  else home();
}
function guide(){
  state='guide';
  const rows=[['移动 / 加速 / 跳跃','W A S D / Shift / Space'],['瞄准 / 射击','鼠标右键 / 左键'],['更换电芯','R'],['定向冲刺 · 短暂无敌','C'],['电磁脉冲 · 清除来弹','Q'],['暂停','Esc / P']];
  panel('操作指南','FIELD MANUAL',rows.map(([a,b])=>'<div class="row">'+a+'<b>'+b+'</b></div>').join('')+
  '<p>击破三波机群。瞄准中心发光部位造成双倍伤害。敌机黄环蓄满时会发射光弹，横移或冲刺躲开。脱战 5 秒后自动修复。</p>',[['返回',closeSub]]);
}
function settings(){
  state='settings';
  panel('游戏设置','SETTINGS',content=>{
    const opts=[['鼠标灵敏度','sensitivity',.2,2.5,.05],['视野角度','fov',60,96,1],['音量','volume',0,1,.05],['画面精度','quality',.5,1.25,.05],['镜头震动','shake',0,1,.05]];
    for(const [name,key,min,max,step] of opts){
      const row=document.createElement('label');
      const input=document.createElement('input');
      Object.assign(input,{type:'range',min,max,step,value:prefs[key]});
      const val=document.createElement('output');
      const display=()=>val.textContent=key==='fov'?prefs[key]+'°':Math.round(prefs[key]*100)+'%';
      display();
      input.oninput=()=>{
        prefs[key]=Number(input.value);
        display();
        if(key==='volume')audio.volume(prefs.volume);
        save();
      };
      if(key==='quality')input.onchange=resize;
      row.append(name,input,val);
      content.append(row);
    }
    const music=document.createElement('label');
    const toggle=document.createElement('input');
    toggle.type='checkbox';toggle.checked=prefs.music;
    toggle.onchange=()=>{prefs.music=toggle.checked;save();};
    music.append('战斗音乐',toggle);content.append(music);
  },[['完成',closeSub]]);
}
function results(result){
  leaveBattle(result);
  best=Math.max(best,battle.score);
  save();
  audio.cue(result!=='lost');
  if(result==='upgrade'){
    panel('选择强化','WAVE 0'+battle.wave+'   /   CLEAR',el=>{
      const available=mods.filter(m=>!battle.mods.includes(m));
      for(let i=0;i<3;i++){
        const mod=available.splice(Math.floor(Math.random()*available.length),1)[0];
        const btn=document.createElement('button');
        btn.className='mod';
        btn.innerHTML=mod[0]+'<span>'+mod[1]+'</span>';
        btn.onclick=()=>{
          battle.mods.push(mod);
          mod[2](battle.p);
          battle.beginWave();
          play();
        };
        el.append(btn);
      }
    },[['结束本局',home]]);
    return;
  }
  const stats=[['得分',battle.score],['击毁',battle.kills],['命中率',Math.round(100*battle.hits/Math.max(1,battle.shots))+'%'],['战斗用时',Math.floor(battle.elapsed)+' 秒']];
  panel(result==='won'?'据点守住了':'信号中断',result==='won'?'MISSION COMPLETE':'MISSION FAILED',
    stats.map(([k,v])=>'<div class="stat">'+k+'<b>'+v+'</b></div>').join(''),[['再次行动',start],['主菜单',home]]);
}
$('start').onclick=start;
$('settings').onclick=settings;
$('controls').onclick=guide;
$('full').onclick=async()=>{
  try{
    if(document.fullscreenElement)await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  }catch{ $('error').textContent='请按 F11 切换全屏。'; }
};
let lastVolume=prefs.volume||.62;
$('sound').onclick=()=>{
  if(prefs.volume)lastVolume=prefs.volume;
  prefs.volume=prefs.volume?0:lastVolume;
  audio.init(prefs.volume);
  audio.layer('sine',410,670,.15,.23);
  save();
};
document.addEventListener('pointerlockchange',()=>{
  activePointer=document.pointerLockElement===$('world');
  if(activePointer)lockedBefore=true;
  else if(state==='playing'&&lockedBefore)pause();
});
document.addEventListener('mousemove',e=>{
  if(state==='playing')battle.move(e.movementX,e.movementY);
});
$('world').addEventListener('mousedown',e=>{
  if(state!=='playing')return;
  if(!activePointer){
    try{ $('world').requestPointerLock()?.catch(()=>{}); }catch{}
  }
  if(e.button===0)battle.firing=true;
  if(e.button===2)battle.zoom=true;
});
document.addEventListener('mouseup',e=>{
  if(!battle)return;
  if(e.button===0)battle.firing=false;
  if(e.button===2)battle.zoom=false;
});
$('world').oncontextmenu=e=>e.preventDefault();
window.addEventListener('blur',()=>{if(state==='playing')pause();});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&state==='playing')pause();});
document.addEventListener('keydown',e=>{
  if(e.repeat)return;
  if(e.code==='Escape'||e.code==='KeyP'){
    if(state==='playing')pause();
    else if(state==='paused'&&e.code==='KeyP')play();
    else if(state==='guide'||state==='settings')closeSub();
    return;
  }
  if(e.code==='Enter'&&state==='menu'&&e.target.tagName!=='BUTTON')start();
  if(state!=='playing')return;
  keys.add(e.code);
  if(e.code==='KeyR')battle.reload();
  if(e.code==='KeyC')battle.dash();
  if(e.code==='KeyQ')battle.pulse();
  if(e.code==='Space'&&battle.p.pos.y<=1.73)battle.p.upSpeed=6;
  if(e.code==='Space'||e.code.startsWith('Arrow'))e.preventDefault();
});
document.addEventListener('keyup',e=>keys.delete(e.code));
let clock=performance.now();
function frame(now){
  const dt=clamp((now-clock)*.001,0,.075);
  clock=now;
  if(state==='menu')embers(now*.001);
  if(state==='playing'){
    let result='';
    const ticks=Math.max(1,Math.ceil(dt*90));
    for(let i=0;i<ticks&&!result;i++)result=battle.update(dt/ticks);
    stage.draw(battle.elapsed,battle.wave,battle.phaseTime);
    hud(battle);
    if(result)results(result);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
