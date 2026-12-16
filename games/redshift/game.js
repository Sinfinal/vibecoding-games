'use strict';

const waves=[
  ['scout','scout','scout','scout','guard','scout'],
  ['guard','scout','scout','guard','scout','guard','scout','scout','guard'],
  ['boss','scout','scout','guard','scout','guard','scout']
];
const mods=[
  ['超频线圈','火力提升 35%，核心暴击同步增强。',p=>p.power*=1.35],
  ['汲能装甲','击毁敌机时修复 22 点生命。',p=>p.leech+=22],
  ['扩容电芯','弹匣容量增加 18，换弹速度加快。',p=>{p.capacity+=18;p.reloadTime*=.74;}],
  ['反应推进器','冲刺冷却减半，最大生命增加 30。',p=>{p.cooldown*=.5;p.maxHealth+=30;}],
  ['过载脉冲','脉冲范围增加 50%，伤害翻倍。',p=>{p.blastRadius*=1.5;p.blastPower*=2;}]
];
const spawnSites=[[0,0],[-5,-6],[7,-6],[17,5],[-17,-5],[0,-19],[14,-16],[-14,17],[18,14],[-18,-15],[4,19]];
const keys=new Set();
const ray=new T.Ray();
const contact=V();

class Battle {
  constructor(stage,sound,settings) {
    this.stage=stage;
    this.scene=stage.scene;
    this.camera=stage.camera;
    this.sound=sound;
    this.settings=settings;
    this.entities=group(this.scene);

    this.enemies=[];
    this.bolts=[];
    this.traces=[];
    this.effects=Array.from({length:200},()=> {
      const spark=mesh(this.scene,cube,stage.m.light,0,0,0);
      spark.visible=false;
      return spark;
    });
    this.cursor=0;
    this.ring=mesh(this.scene,new T.RingGeometry(.94,1,80),basic(0x6dfcff,{side:T.DoubleSide,transparent:true,depthWrite:false}),0,.09,0);
    this.ring.rotation.x=-Math.PI/2;
    this.zone=group(this.scene);
    this.zone.visible=false;
    const hazard=basic(0xff3310,{transparent:true,depthWrite:false,opacity:.82,side:T.DoubleSide});
    const rim=mesh(this.zone,new T.RingGeometry(3.8,4,80),hazard,0,.081,0);
    rim.rotation.x=-Math.PI/2;
    this.disk=mesh(this.zone,new T.CircleGeometry(4,80),hazard.clone(),0,.074,0);
    this.disk.rotation.x=-Math.PI/2;
    this.beam=mesh(this.zone,tube,hazard.clone(),0,13,0,.085,26,.085);
    this.shadowMat=basic(0x08070a,{map:stage.halo,transparent:true,opacity:.94,depthWrite:false});
    this.traceMat=basic(0xffd697,{transparent:true,opacity:.6,depthWrite:false});
    this.boltLight=new T.SpriteMaterial({map:stage.halo,color:0xff4920,transparent:true,depthWrite:false,blending:T.AdditiveBlending});
  }
  reset(){
    this.clear();
    this.p={
      pos:V(0,1.72,18),vel:V(),speed:0,stride:0,yaw:0,pitch:.018,upSpeed:0,
      health:100,maxHealth:100,capacity:32,ammo:32,reload:0,reloadTime:1.14,
      aim:0,kick:0,recoil:0,swayX:0,swayY:0,flash:0,shake:0,fireDelay:0,
      dash:0,dashDir:V(),dashWait:0,cooldown:2.6,blastWait:0,blastPower:78,blastRadius:12,
      power:1,leech:0,sinceHit:10,damageAngle:0,hit:0,kill:false,core:false
    };
    this.elapsed=this.kills=this.shots=this.hits=this.combo=this.chain=this.score=this.wave=0;
    this.beatAt=0;
    this.beatIndex=0;
    this.messages=[];
    this.mods=[];
    this.beginWave();
  }
  clear(){
    for(const e of this.enemies) e.glow.material.dispose();
    this.entities.clear();
    for(const a of [this.enemies,this.bolts,this.traces])a.length=0;
    for(const obj of this.effects)obj.visible=false;
    this.freeze=0;
    this.ring.visible=false;
    this.zone.visible=false;
    this.stage.eventLight.intensity=0;
    for(const flame of this.stage.flames)flame.visible=false;
    this.release();
  }
  release(){
    keys.clear();
    this.firing=this.zoom=false;
  }
  beginWave(){
    this.release();
    const p=this.p;
    p.health=p.maxHealth;
    p.ammo=p.capacity;
    p.blastWait=p.dashWait=p.reload=p.fireDelay=p.aim=0;
    p.sinceHit=10;
    this.wave++;
    this.spawned=0;
    this.phaseTime=0;
    this.strikeWait=4.2;
    this.strikeTime=0;
    this.zone.visible=false;
    this.spawnWait=.7;
    this.endDelay=0;
    this.chain=this.combo=0;
    this.messages=[];
    for(const b of this.bolts)this.entities.remove(b.obj);
    this.bolts.length=0;
    this.moveCamera(0);
    this.sound.cue();
  }
  distanceToWall(start,dir){
    ray.set(start,dir);
    let dist=dir.y<0?-start.y/dir.y:150;
    for(const box of this.stage.blocks){
      if(ray.intersectBox(box,contact))dist=Math.min(dist,start.distanceTo(contact));
    }
    for(const axis of ['x','z']){
      if(!dir[axis])continue;
      const d=(Math.sign(dir[axis])*23.99-start[axis])/dir[axis];
      if(start.y+dir.y*d<=2.15)dist=Math.min(dist,d);
    }
    return dist;
  }
  move(dx,dy){
    const p=this.p;
    const scale=this.settings.sensitivity*.0021*(1-.42*p.aim);
    p.yaw-=dx*scale;
    p.pitch=clamp(p.pitch-dy*scale,-1.45,1.45);
    p.swayX=clamp(p.swayX-dx*.00035,-.026,.026);
    p.swayY=clamp(p.swayY+dy*.00027,-.023,.023);
  }
  walk(dt){
    const p=this.p;
    const input=V(+keys.has('KeyD')-keys.has('KeyA'),0,+keys.has('KeyS')-keys.has('KeyW'));
    input.normalize().applyAxisAngle(up,p.yaw);
    const fast=keys.has('ShiftLeft')||keys.has('ShiftRight');
    const speed=p.aim>.4?3.45:fast?8.7:5.95;
    p.vel.lerp(input.multiplyScalar(speed),1-Math.exp(-19*dt));
    p.speed=p.vel.length();
    const vel=p.dash>0?p.dashDir:p.vel;
    const last=Math.floor(p.stride/Math.PI);
    p.stride+=p.speed*dt*1.67;
    if(last!==Math.floor(p.stride/Math.PI)&&p.pos.y<=1.73)this.sound.layer('noise',490,88,.15,.21);
    p.upSpeed-=20*dt;
    p.pos.y=Math.max(1.72,p.pos.y+p.upSpeed*dt);
    if(p.pos.y<=1.72)p.upSpeed=0;
    for(const axis of ['x','z']){
      const other=axis==='x'?'z':'x';
      p.pos[axis]=clamp(p.pos[axis]+vel[axis]*dt,-23.4,23.4);
      for(const b of this.stage.blocks){
        if(p.pos[other]<=b.min[other]-.37||p.pos[other]>=b.max[other]+.37)continue;
        if(p.pos[axis]>b.min[axis]-.37&&p.pos[axis]<b.max[axis]+.37)
          p.pos[axis]=vel[axis]>0?b.min[axis]-.37:b.max[axis]+.37;
      }
    }
  }
  moveCamera(dt){
    const p=this.p,c=this.camera;
    const shake=p.shake*this.settings.shake;
    c.position.copy(p.pos);
    c.position.y+=Math.sin(p.stride*2)*.003*p.speed*(1-p.aim);
    c.rotation.set(p.pitch+p.recoil+random(-shake,shake),p.yaw+random(-shake,shake),
      -p.swayX*.55+random(-shake,shake)*.6,'YXZ');
    c.fov=this.settings.fov-p.aim*22+p.dash*48+p.kick*1.6+(p.speed>7?1.2:0);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
  }
  dash(){
    const p=this.p;
    if(p.dashWait>0)return;
    p.dashWait=p.cooldown;
    p.dash=.19;
    p.dashDir.set(+keys.has('KeyD')-keys.has('KeyA'),0,+keys.has('KeyS')-keys.has('KeyW'));
    if(!p.dashDir.lengthSq())p.dashDir.z=-1;
    p.dashDir.normalize().applyAxisAngle(up,p.yaw).multiplyScalar(26);
    this.sound.layer('noise',800,5100,.36,.47);
  }
  pulse(){
    const p=this.p;
    if(p.blastWait>0)return;
    p.blastWait=10;
    this.ring.position.set(p.pos.x,.075,p.pos.z);
    this.ring.visible=true;
    p.shake=.016;
    this.sound.layer('sine',271,26,.72,.92,0,0,true);
    this.sound.layer('noise',7100,90,.75,.62);
    for(const b of this.bolts)this.entities.remove(b.obj);
    this.bolts.length=0;
    for(const e of [...this.enemies]){
      if(p.pos.distanceTo(e.obj.position)>p.blastRadius)continue;
      e.stun=1.6;
      e.windup=0;
      e.timer=1;
      this.damage(e,p.blastPower,false,e.obj.position);
    }
  }
  reload(){
    const p=this.p;
    if(p.reload||p.ammo===p.capacity)return;
    p.reload=p.reloadTime;
    this.sound.reload();
  }
  spawn(type) {
    const boss=type==='boss';
    const p=this.p;
    const options=spawnSites.filter(([x,z])=>Math.hypot(x-p.pos.x,z-p.pos.z)>12 &&
      !this.enemies.some(e=>Math.hypot(x-e.obj.position.x,z-e.obj.position.z)<4));
    const site=options.length?options[Math.floor(Math.random()*options.length)]:[0,-20];
    const [x,z]=this.wave===1&&this.spawned<3?spawnSites[this.spawned]:site;
    const sc=boss?3.5:type==='guard'?1.61:1.19;
    const obj=this.stage.templates[type].clone();
    obj.scale.setScalar(sc);
    obj.position.set(x,boss?5.2:2.4,z);
    this.entities.add(obj);
    const lamp=glow(obj,this.stage.halo,0xff3111,1.49,0,0,.68);
    const shadow=mesh(this.entities,quad,this.shadowMat,x,.05,z,3*sc,3*sc,1);
    shadow.rotation.x=-Math.PI/2;
    const hp=boss?1750:type==='guard'?195:95;
    this.enemies.push({obj,shadow,glow:lamp,sc,type,boss,hp,max:hp,stun:0,flash:0,
      timer:random(1.5,2.6),windup:0,phase:random(0,TAU),dir:Math.random()<.5?-1:1});
    this.spawned++;
  }
  fire(){
    const p=this.p;
    if(p.reload>0||p.dash>0||p.fireDelay>0||!p.ammo)return;
    this.shots++;
    p.ammo--;
    p.fireDelay=.092;
    p.flash=.052;
    p.kick=1;
    p.recoil=Math.min(.055,p.recoil+(.009-.004*p.aim));
    p.shake=Math.max(p.shake,.004-.002*p.aim);
    this.sound.shot();
    const origin=this.camera.position;
    const dir=this.camera.getWorldDirection(V());
    let distance=this.distanceToWall(origin,dir);
    let target=null,core=false;
    for(const e of this.enemies){
      const relative=e.obj.position.clone().sub(origin);
      const along=relative.dot(dir);
      if(along<0)continue;
      const offset=Math.sqrt(Math.max(0,relative.lengthSq()-along*along))/e.sc;
      const front=Math.max(.01,along-.49*e.sc);
      if(offset<1.01&&front<distance){
        distance=front;
        target=e;
        core=offset<.32;
      }
    }
    const hit=origin.clone().addScaledVector(dir,distance);
    const start=V(.137*(1-p.aim),-.14,-.76).applyQuaternion(this.camera.quaternion).add(origin);
    const mid=start.clone().lerp(hit,.5);
    const obj=mesh(this.entities,cube,this.traceMat,mid.x,mid.y,mid.z,.016,start.distanceTo(hit),.016);
    obj.quaternion.setFromUnitVectors(up,hit.clone().sub(start).normalize());
    this.traces.push({obj,ttl:.043});
    if(target){
      this.hits++;
      this.damage(target,(core?64:32)*p.power,core,hit);
    }else if(distance<80){
      this.burst(hit,6,false);
      this.stage.explode(hit.clone().addScaledVector(dir,-.06),.57);
    }
    if(!p.ammo)this.reload();
  }
  burst(pos,n,large){
    for(let i=0;i<n;i++){
      const obj=this.effects[this.cursor++%this.effects.length];
      obj.visible=true;
      obj.position.copy(pos);
      const size=large?random(.04,.2):random(.017,.049);
      obj.scale.set(size,size,random(.05,.27));
      obj.material=i%5===0&&large?this.stage.m.iron:i%2?this.stage.m.light:this.stage.m.hot;
      const vel=V(random(-1,1),random(-.5,1.5),random(-1,1)).multiplyScalar(large?7:4);
      obj.quaternion.setFromUnitVectors(V(0,0,1),vel.clone().normalize());
      obj.userData.velocity=vel;
      obj.userData.life=random(.12,large?.82:.33);
    }
  }
  damage(e,amount,core,at){
    const p=this.p;
    e.hp-=amount;
    e.flash=.103;
    p.kill=e.hp<=0;
    p.core=core;
    p.hit=p.kill?.27:.15;
    this.sound.impact(core,p.kill);
    this.burst(at,p.kill?42:9,p.kill);
    this.stage.explode(at,p.kill?e.sc*3.6:.84);
    if(!p.kill)return;
    this.entities.remove(e.obj,e.shadow);
    e.glow.material.dispose();
    this.enemies.splice(this.enemies.indexOf(e),1);
    this.kills++;
    this.combo=this.chain>0?this.combo+1:1;
    this.chain=3.8;
    const gain=(e.boss?1000:e.type==='guard'?220:100)+(core?50:0)+25*(this.combo-1);
    this.score+=gain;
    this.messages.unshift({life:1.37,text:'+'+gain+'   '+(e.boss?'母舰坠毁':core?'核心击破':'击毁')+(this.combo>1?'   ×'+this.combo:'')});
    p.health=Math.min(p.maxHealth,p.health+p.leech);
    p.shake=.009;
    this.freeze=.035;
  }
  attack(e,dir){
    const origin=e.obj.position;
    const count=e.boss?(e.hp<e.max*.5?7:5):e.type==='guard'?3:1;
    for(let i=0;i<count;i++){
      const d=dir.clone().applyAxisAngle(up,(i-(count-1)/2)*.104);
      const obj=mesh(this.entities,orb,this.stage.m.light,origin.x,origin.y,origin.z,.33,.33,.33);
      const light=new T.Sprite(this.boltLight);
      light.scale.setScalar(6.8);
      obj.add(light);
      this.bolts.push({obj,d,ttl:this.distanceToWall(origin,d),speed:e.boss?15:12,power:e.boss?20:14});
    }
    this.sound.layer('triangle',510,60,.28,.33,0,Math.sin(e.phase));
  }
  orbitalStrike(dt){
    if(!this.enemies.some(e=>e.boss)){
      this.zone.visible=false;
      this.strikeTime=0;
      return;
    }
    const p=this.p;
    this.strikeWait-=dt;
    if(this.strikeWait<=0){
      this.strikeWait=6.4;
      this.strikeTime=1.82;
      this.zone.position.set(p.pos.x,0,p.pos.z);
      this.zone.visible=true;
      this.sound.alert(0);
      this.sound.layer('sawtooth',90,380,1.8,.12);
    }
    if(this.strikeTime<=0)return;
    this.strikeTime-=dt;
    this.disk.material.opacity=.18+.09*Math.sin(this.elapsed*19);
    this.beam.scale.x=this.beam.scale.z=.06+.19*(1-this.strikeTime/1.82);
    if(this.strikeTime<=0){
      this.zone.visible=false;
      const origin=this.zone.position.clone();
      origin.y=1;
      this.stage.explode(origin,8);
      this.burst(origin,52,true);
      this.sound.impact(false,true);
      p.shake=.016;
      if(Math.hypot(origin.x-p.pos.x,origin.z-p.pos.z)<4&&!p.dash){
        p.health=Math.max(0,p.health-37);
        p.sinceHit=0;
        p.shake=.045;
        this.sound.hurt();
      }
    }
  }
  bots(dt){
    const p=this.p;
    for(const e of this.enemies){
      const pos=e.obj.position;
      const toward=p.pos.clone().sub(pos);
      const dist=toward.length();
      const dir=toward.normalize();
      const blocked=this.distanceToWall(pos,dir)<dist-.15;
      e.stun=Math.max(0,e.stun-dt);
      e.flash=Math.max(0,e.flash-dt);
      e.obj.lookAt(p.pos);
      e.obj.rotateZ(Math.sin(this.elapsed*2+e.phase)*.09+e.flash*1.25);
      e.shadow.position.set(pos.x,.05,pos.z);
      const warning=e.windup>0;
      e.glow.material.color.set(e.stun?0x44ffff:e.flash?0xfffdec:0xff2c0c);
      e.glow.scale.setScalar(e.flash?3.7:warning?2.4+Math.sin(this.elapsed*33)*.64:1.28);
      if(e.stun)continue;
      const desired=e.boss?16:e.type==='guard'?12:8;
      const speed=e.boss?2.6:e.type==='guard'?3.1:4.2;
      const stride=clamp((dist-desired)*.56,-speed,speed);
      const side=Math.sin(this.elapsed*.85+e.phase)*1.95*e.dir;
      if(!warning){
        const x=pos.x+dt*(dir.x*stride+dir.z*side);
        const z=pos.z+dt*(dir.z*stride-dir.x*side);
        let altitude=e.boss?5.2:2.54+.69*Math.sin(this.elapsed*1.66+e.phase);
        if(blocked)altitude=Math.max(altitude,6.3);
        let canMove=true;
        const margin=e.sc*.65;
        for(const b of this.stage.blocks){
          if(x<b.min.x-margin||x>b.max.x+margin||z<b.min.z-margin||z>b.max.z+margin) continue;
          altitude=Math.max(altitude,b.max.y+margin+.2);
          if(pos.y<b.max.y+margin)canMove=false;
        }
        pos.y=mix(pos.y,altitude,1-Math.exp(-dt*3));
        if(canMove){pos.x=clamp(x,-19.7,19.7);pos.z=clamp(z,-20.7,20.7);}
        e.timer-=dt;
        if(e.timer<=0&&!blocked&&dist<34){
          e.windup=e.boss?.84:.69;
          this.sound.alert((pos.x-p.pos.x)/18);
        }
      }else{
        e.windup-=dt;
        if(e.windup<=0){
          if(!blocked)this.attack(e,dir);
          e.timer=e.boss?(e.hp<e.max*.5?.48:1.1):random(1.75,3.65);
        }
      }
    }
    for(let i=this.bolts.length-1;i>=0;i--){
      const b=this.bolts[i],pos=b.obj.position;
      const step=Math.min(dt*b.speed,b.ttl);
      pos.addScaledVector(b.d,step);
      b.ttl-=step;
      const hit=pos.distanceToSquared(p.pos)<.52;
      if(hit||b.ttl<=0){
        if(hit&&p.dash<=0&&p.sinceHit>.21){
          p.health=Math.max(0,p.health-b.power);
          p.sinceHit=0;
          p.shake=.035;
          p.damageAngle=Math.atan2(-b.d.x,b.d.z)+p.yaw;
          this.sound.hurt();
          this.combo=this.chain=0;
        }
        this.burst(pos,6,false);
        this.entities.remove(b.obj);
        this.bolts.splice(i,1);
      }
    }
  }
  update(dt){
    const p=this.p;
    if(this.freeze>0){
      this.freeze-=dt;
      dt*=.2;
    }
    this.stage.animateEffects(dt);
    this.elapsed+=dt;
    this.phaseTime+=dt;
    this.spawnWait-=dt;
    this.chain-=dt;
    p.sinceHit+=dt;
    if(p.sinceHit>5)p.health=Math.min(p.maxHealth,p.health+dt*5);
    if(this.settings.music&&this.elapsed>=this.beatAt){
      this.sound.beat(this.beatIndex++,this.wave===3);
      this.beatAt=this.elapsed+.142;
    }
    for(const key of ['dash','dashWait','blastWait','flash','hit','fireDelay']){
      p[key]=Math.max(0,p[key]-dt);
    }
    if(p.reload>0){
      p.reload=Math.max(0,p.reload-dt);
      if(!p.reload)p.ammo=p.capacity;
    }
    for(const key of ['swayX','swayY','shake','kick','recoil'])p[key]*=Math.exp(-(key==='kick'?21:13)*dt);
    p.aim=mix(p.aim,this.zoom&&!p.reload&&!p.dash?1:0,1-Math.exp(-dt*19));
    if(keys.has('ArrowLeft'))p.yaw+=dt*2;
    if(keys.has('ArrowRight'))p.yaw-=dt*2;
    if(keys.has('ArrowUp'))p.pitch=Math.min(p.pitch+dt*1.65,1.45);
    if(keys.has('ArrowDown'))p.pitch=Math.max(p.pitch-dt*1.65,-1.45);
    this.walk(dt);
    this.moveCamera(dt);
    if(this.firing)this.fire();
    for(const a of this.effects){
      if(!a.visible)continue;
      const v=a.userData.velocity;
      a.position.addScaledVector(v,dt);
      v.y-=13*dt;
      a.visible=(a.userData.life-=dt)>0&&a.position.y>0;
    }
    for(let i=this.traces.length-1;i>=0;i--){
      const tr=this.traces[i];
      if((tr.ttl-=dt)<=0){this.entities.remove(tr.obj);this.traces.splice(i,1);}
    }
    const ratio=(10-p.blastWait)/.55;
    this.ring.visible=ratio<1;
    this.ring.scale.setScalar(p.blastRadius*Math.min(1,ratio));
    this.ring.material.opacity=1-ratio;
    this.messages=this.messages.filter(msg=>(msg.life-=dt)>0);
    const wave=waves[this.wave-1];
    if(this.spawnWait<=0&&this.spawned<wave.length&&this.enemies.length<this.wave+2){
      this.spawn(wave[this.spawned]);
      this.spawnWait=this.wave===3?3.2:1.8;
    }
    this.bots(dt);
    if(this.wave===3)this.orbitalStrike(dt);
    if(!p.health)return 'lost';
    if(this.spawned===wave.length&&!this.enemies.length){
      if(!this.endDelay){
        for(const bolt of this.bolts)this.entities.remove(bolt.obj);
        this.bolts.length=0;
      }
      this.endDelay+=dt;
      if(this.endDelay>.88)return this.wave===waves.length?'won':'upgrade';
    }
    return '';
  }
}
