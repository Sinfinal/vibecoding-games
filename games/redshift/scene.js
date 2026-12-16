'use strict';

const T = THREE;
const V = (x=0,y=0,z=0) => new T.Vector3(x,y,z);
const clamp = T.MathUtils.clamp;
const mix = T.MathUtils.lerp;
const TAU = Math.PI * 2;
const random = (a,b) => mix(a,b,Math.random());
const up = V(0,1,0);
const cube = new T.BoxGeometry();
const tube = new T.CylinderGeometry(.5,.5,1,16);
const orb = new T.IcosahedronGeometry(.5,1);
const quad = new T.PlaneGeometry();
const basic = (color,options={}) => new T.MeshBasicMaterial({color,...options});
const metal = (color,options={}) => new T.MeshStandardMaterial({color,roughness:.71,metalness:.27,...options});

function mesh(parent,geometry,mat,x,y,z,w=1,h=1,d=1) {
  const item = new T.Mesh(geometry,mat);
  item.position.set(x,y,z);
  item.scale.set(w,h,d);
  parent.add(item);
  return item;
}
function group(parent,x=0,y=0,z=0) {
  const g = new T.Group();
  g.position.set(x,y,z);
  parent.add(g);
  return g;
}
function box(parent,...args) {
  return mesh(parent,cube,...args);
}
function canvasMap(w,h,paint) {
  const canvas = document.createElement('canvas');
  canvas.width=w;
  canvas.height=h;
  paint(canvas.getContext('2d'),w,h);
  const tex = new T.CanvasTexture(canvas);
  tex.encoding = T.sRGBEncoding;
  tex.anisotropy=4;
  return tex;
}
function glowMap() {
  return canvasMap(128,128,c=>{
    const g=c.createRadialGradient(64,64,0,64,64,64);
    for(const [offset,alpha] of [[0,1],[.13,.6],[.35,.23],[.67,.06],[1,0]])
      g.addColorStop(offset,'rgba(255,255,255,'+alpha+')');
    c.fillStyle=g;
    c.fillRect(0,0,128,128);
  });
}
function glow(parent,map,color,size,x,y,z,opacity=.8) {
  const sprite=new T.Sprite(new T.SpriteMaterial({map,color,opacity,transparent:true,depthWrite:false,blending:T.AdditiveBlending}));
  sprite.position.set(x,y,z);
  sprite.scale.setScalar(size);
  parent.add(sprite);
  return sprite;
}

// Collapse repeated hardware into one draw call per geometry/material pair.
function batch(root) {
  root.updateMatrixWorld(true);
  const batches=new Map();
  const inverse=root.matrixWorld.clone().invert();
  root.traverse(item=>{
    if(!item.isMesh) return;
    const key=item.geometry.uuid+item.material.uuid;
    if(!batches.has(key)) batches.set(key,[]);
    batches.get(key).push(item);
  });
  root.clear();
  for(const objects of batches.values()) {
    const {geometry,material}=objects[0];
    const instances=new T.InstancedMesh(geometry,material,objects.length);
    objects.forEach((item,i)=>instances.setMatrixAt(i,new T.Matrix4().multiplyMatrices(inverse,item.matrixWorld)));
    instances.castShadow = instances.receiveShadow = !material.isMeshBasicMaterial;
    root.add(instances);
  }
}

class Outpost {
  constructor(canvas,sky,atlas,hangar,deck,drone,vfx) {
    this.renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
    this.renderer.outputEncoding=T.sRGBEncoding;
    this.renderer.autoClear=false;
    this.renderer.shadowMap.enabled=true;
    this.renderer.shadowMap.type=T.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate=false;
    this.scene=new T.Scene();
    this.scene.fog=new T.FogExp2(0x9b5240,.013);
    this.camera=new T.PerspectiveCamera(72,1,.045,250);
    this.camera.rotation.order='YXZ';
    this.blocks=[];
    this.halo=glowMap();
    const panel=(x,y)=>canvasMap(640,640,c=>{
      const n=atlas.width/2;
      c.drawImage(atlas,n*x+2,n*y+2,n-4,n-4,0,0,640,640);
    });
    const tiles=[null,panel(1,0),panel(0,1),panel(1,1)];
    const paint=(i,tint=0xffffff)=>metal(tint,{map:tiles[i]});
    this.m={
      grey:paint(3,0xbac2c9),white:paint(3),black:paint(1,0x989da9),iron:paint(1),
      red:paint(2),dark:metal(0x191b20),steel:metal(0x54565b),
      orange:metal(0xe14a25),yellow:metal(0xe8af48),light:basic(0xffd9a1),hot:basic(0xff3317)
    };
    this.sky(sky);
    const sun=this.sun=new T.DirectionalLight(0xffaa70,3.1);
    sun.position.set(-9,20,-43);
    sun.castShadow=true;
    sun.shadow.mapSize.set(2048,2048);
    Object.assign(sun.shadow.camera,{left:-36,right:36,top:36,bottom:-36,near:.5,far:115});
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.bias=-.00022;
    sun.shadow.normalBias=.035;
    this.scene.add(sun,new T.HemisphereLight(0xbecbea,0xdf9b81,1.05));
    this.build(hangar,deck);
    this.makeDrones(drone);
    const n=vfx.width/2;
    this.frames=[0,1,2,3].map(k=>canvasMap(512,512,c=>{
      c.drawImage(vfx,(k%2)*n,Math.floor(k/2)*n,n,n,0,0,512,512);
    }));
    this.flames=Array.from({length:20},()=>{
      const sprite=new T.Sprite(new T.SpriteMaterial({
        map:this.frames[0],blending:T.AdditiveBlending,fog:false,transparent:true,depthWrite:false
      }));
      sprite.visible=false;
      this.scene.add(sprite);
      return sprite;
    });
    this.eventLight=new T.PointLight(0xff6024,0,12);
    this.scene.add(this.eventLight);
    this.wind=[];
    for(const [x,y,z] of [[-20,6,-21],[18,3,21],[-14,1,9],[16,1,-6],[7,1,-22]]){
      const haze=new T.Sprite(new T.SpriteMaterial({
        map:this.frames[3],color:0xe6a187,blending:T.AdditiveBlending,depthWrite:false,opacity:.31
      }));
      haze.scale.set(16,6,1);
      this.wind.push({haze,x,y,z});
      this.scene.add(haze);
    }
    this.renderer.shadowMap.needsUpdate=true;
  }
  sky(image) {
    // Match the horizon in both directions and fade the zenith into a storm ceiling.
    const tex=canvasMap(4096,1024,(c,w,h)=>{
      c.drawImage(image,0,0,w/2,h);
      c.translate(w,0);
      c.scale(-1,1);
      c.drawImage(image,0,0,w/2,h);
      // Use the cloud banks away from the sun for the far horizon.
      c.save();
      c.translate(w/2,0);c.scale(-1,1);
      c.drawImage(image,0,0,image.width*.36,image.height,0,0,w/4,h);
      c.translate(w/2,0);c.scale(-1,1);
      c.drawImage(image,0,0,image.width*.36,image.height,0,0,w/4,h);
      c.restore();
      const ceiling=c.createLinearGradient(0,0,0,160);
      ceiling.addColorStop(0,'#131825');
      ceiling.addColorStop(1,'#13182500');
      c.fillStyle=ceiling;
      c.fillRect(0,0,w,160);
    });
    const sky=new T.SphereGeometry(136,144,96);
    const uv=sky.attributes.uv;
    for(let i=0;i<uv.count;i++){
      const elevation=(uv.getY(i)-.5)*Math.PI;
      uv.setY(i,clamp(.332+elevation*.665,0,1));
    }
    this.dome=mesh(this.scene,sky,basic(0xffffff,{map:tex,side:T.BackSide,fog:false,depthWrite:false}),0,0,0);
    this.dome.rotation.y=Math.PI;
    this.dome.renderOrder=-10;
    this.eclipse={value:0};
    this.dome.material.onBeforeCompile=shader=>{
      shader.uniforms.phase=this.eclipse;
      shader.fragmentShader='uniform float phase;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
        #include <map_fragment>
        vec2 solar = (vUv-vec2(0.2496,0.510))*vec2(28.4,7.57);
        float disk = length(solar+vec2((1.0-phase)*1.83,0.0));
        float shadow = (1.0-smoothstep(0.92,0.943,disk))*smoothstep(0.0,0.38,phase);
        diffuseColor.rgb *= 1.0-phase*0.39;
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(0.012,0.007,0.015),shadow);
        diffuseColor.rgb += vec3(1.0,0.22,0.04)*exp(-abs(disk-0.944)*21.0)*phase;
      `);
    };
    this.scene.background=new T.Color(0x131825);
  }
  build(hangar,ground) {
    const wall=(y,h,width=1536)=>{
      const map=canvasMap(width,h,c=>c.drawImage(hangar,0,y,width,h,0,0,width,h));
      return metal(0xefebed,{map,bumpMap:map,bumpScale:.026,roughness:.69,metalness:.12,
        emissive:0x33272a,emissiveMap:map});
    };
    const door=wall(0,357);
    const cargo=[wall(363,317),wall(687,336)];
    const end=[wall(363,317,438),wall(687,336,424)];
    const asphalt=canvasMap(1024,1024,c=>c.drawImage(ground,0,0,1024,1024));
    asphalt.wrapS=asphalt.wrapT=T.RepeatWrapping;
    asphalt.repeat.set(5,5);
    asphalt.anisotropy=8;
    const floor=metal(0xb4b3bf,{map:asphalt,bumpMap:asphalt,bumpScale:.019,
      roughnessMap:asphalt,roughness:.95,metalness:.21});
    // Broken sunset reflection on the wet deck.
    floor.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <output_fragment>',`
        vec3 sight = inverseTransformDirection(normalize(vViewPosition),viewMatrix);
        vec3 nrm = inverseTransformDirection(normal,viewMatrix);
        float wet = smoothstep(0.1,0.36,1.0-texture2D(map,vUv).g*2.45);
        vec3 refl = reflect(-sight,nrm);
        float hot = pow(max(0.0,dot(refl,normalize(vec3(-0.015,0.275,-1.0)))),54.0);
        outgoingLight += vec3(1.0,0.26,0.06)*hot*(0.055+0.5*wet)*smoothstep(0.0,0.12,reflectedLight.directDiffuse.r);
        #include <output_fragment>
      `);
    };
    const m=this.m, root=group(this.scene);
    const block=(mat,x,y,z,w,h,d)=>box(root,mat,x,y,z,w,h,d);
    const pole=(mat,x,y,z,w,h)=>mesh(root,tube,mat,x,y,z,w,h,w);
    const collider=(x,z,w,h,d)=>this.blocks.push(new T.Box3(V(x-w/2,0,z-d/2),V(x+w/2,h,z+d/2)));
    const sign=(text,x,y,z,w,h,angle=0,color='#fff1da')=>{
      const map=canvasMap(512,192,(c,W,H)=>{
        c.textAlign='center';c.textBaseline='middle';
        c.fillStyle=color;c.font='bold 166px Impact, sans-serif';
        c.fillText(text,W/2,H*.53,W-14);
      });
      mesh(root,quad,basic(0xffffff,{map,alphaTest:.4}),x,y,z,w,h,1).rotation.y=angle;
    };
    const brace=(a,b,w,mat=m.steel)=>{
      const mid=a.clone().lerp(b,.5);
      const beam=block(mat,mid.x,mid.y,mid.z,w,a.distanceTo(b),w);
      beam.quaternion.setFromUnitVectors(up,b.clone().sub(a).normalize());
    };
    const cable=(a,b,sag)=>{
      let last=a;
      for(let i=1;i<=16;i++){
        const p=a.clone().lerp(b,i/16);
        p.y-=sag*Math.sin(i*Math.PI/16);
        brace(last,p,.055,m.dark);
        last=p;
      }
    };
    // Landing deck, recessed seams, amber route paint and edge markings.
    const runway=mesh(root,quad,floor,0,0,0,49,49,1);
    runway.rotation.x=-Math.PI/2;
    for(const s of [-1,1]){
      for(const x of [3.4,16.7,21.4]) block(m.yellow,x*s,.006,0,.1,.009,46);
      for(let k=-22;k<=22;k+=2){
        block(m.white,3*s,.009,k,.13,.012,1.2);
        block(m.dark,s*20,.008,k,.54,.01,1.93);
        for(let i=0;i<6;i++) block(m.steel,s*20,.02,k-.75+i*.29,.51,.015,.07);
      }
      block(m.yellow,0,.01,s*17,43,.01,.09);
      for(let k=-16;k<=16;k+=1.1)block(m.white,k,.012,s*17.4,.5,.012,.23);
    }
    const deck=canvasMap(1024,1024,(c)=>{
      c.translate(512,512); c.strokeStyle='#dac9a0';c.lineWidth=12;
      for(const r of [442,476]){
        c.setLineDash(r===442?[46,14]:[]); c.beginPath();c.arc(0,0,r,0,TAU);c.stroke();
      }
      c.fillStyle='#ded2b9';c.textAlign='center';c.font='bold 320px Impact, sans-serif';c.fillText('07',0,120);
    });
    mesh(root,quad,basic(0xffffff,{map:deck,alphaTest:.3}),0,.024,0,12,12,1).rotation.x=-Math.PI/2;
    for(let i=0;i<4;i++){
      const side=group(root);
      side.rotation.y=i*Math.PI/2;
      const part=(mat,x,y,z,w,h,d)=>box(side,mat,x,y,z,w,h,d);
      for(let k=-22;k<=22;k+=4){
        part(m.grey,k,1,-24.35,3.97,2,.7);
        part(m.iron,k,2,-24.35,4,.2,.8);
        part(m.dark,k,2.53,-24.4,.085,1,.085);
        part(m.steel,k,3,-24.4,4,.07,.08);
        part(m.hot,k,1.65,-23.98,1.3,.08,.05);
      }
      for(const x of [-15,15]){
        // Paired processing halls and rooftop ventilators.
        const h= i%2 ? 8.2 : 5.8;
        part(m.black,x,h/2,-27,12.5,h,5.9);
        mesh(side,quad,door,x,h/2,-23.48,12.5,h,1);
        for(const s of [-1,1]){
          part(m.iron,x+s*6.2,h/2,-23.8,.31,h+.35,1.16);
          part(m.red,x+s*6.2,h*.55,-23.76,.33,.57,1.18);
          part(m.light,x+s*3.17,h*.73,-23.4,.25,.093,.15);
          const world=V(x+s*3.17,h*.74,-23.16).applyAxisAngle(up,side.rotation.y);
          glow(this.scene,this.halo,0xff7122,2.3,world.x,world.y,world.z,.7);
        }
        part(m.light,x,h*.663,-23.34,1.23,.053,.14);
        part(m.dark,x,h,-26.8,12.7,.38,7.1);
        part(m.iron,x,h+.22,-26,11.2,.37,4.1);
        for(const dx of [-3,3]){
          part(m.iron,x+dx,h+1.4,-26,3,1.8,3);
          for(let l=-5;l<=5;l++)part(m.steel,x+dx+l*.22,h+1.4,-24.4,.075,1.35,.1);
        }
        for(let k=0;k<2;k++){
          const xx=x+2.4*k;
          part(m.dark,xx,h+2.5,-26,.12,5+k*3,.12);
          part(m.hot,xx,h+5+1.5*k,-26,.17,.34,.17);
        }
      }
      for(let k=0;k<14;k++){
        const h=random(6,21),x=random(-70,70);
        if(i===0 && Math.abs(x)<18) continue;
        const z=-random(45,79);
        const radius=random(2,5);
        mesh(side,tube,m.black,x,h/2-3,z,radius,h,radius);
        mesh(side,tube,m.dark,x,h-4,z,radius+.3,1.04,radius+.3);
        part(m.iron,x,h-3,z,.27,random(2,11),.27);
        part(m.orange,x,h-5,z+radius*.5,.49,.14,.05);
      }
    }
    // Silhouette of the orbital relay array.
    for(const [x,z,h] of [[-19,-30,21],[24,-34,15],[32,12,24],[-36,22,18],[4,37,15]]){
      pole(m.black,x,h*.35,z,3.5,h*.78);
      for(let i=0;i<12;i++){
        const theta=i*TAU/12;
        const dx=Math.sin(theta),dz=Math.cos(theta);
        const rib=block(m.steel,x+dx*1.78,h*.39,z+dz*1.78,.1,h*.7,.11);
        rib.rotation.y=theta;
        block(m.dark,x+dx*2.18,h*.837,z+dz*2.18,.059,.97,.059);
      }
      for(let i=0;i<2;i++){
        const hoop=new T.TorusGeometry(2.18,.038,5,22);
        mesh(root,hoop,m.dark,x,h*.84+i*.4,z).rotation.x=Math.PI/2;
      }
      for(let j=0;j<4;j++){
        pole(m.black,x,h*.84+j*.81,z,1.27-j*.24,.15);
        block(m.light,x-.5,h*.69+j*.26,z+1.79,.26,.11,.08);
      }
      for(let n=0;n<5;n++)pole(n===3?m.red:m.dark,x,2+n*h*.13,z,3.83,.47);
      for(const s of [-1,1]){
        block(m.steel,x+s*.75,h*.76,z,.22,h*.54,.22);
        for(let n=0;n<5;n++)brace(V(x-.75*s,h*.53+n*1.8,z),V(x+.75*s,h*.53+n*1.8+1.8,z),.12);
      }
      block(m.black,x,h*.8,z,5,.5,4);
      pole(m.steel,x,h,z,.19,7);
      pole(m.hot,x,h+3.6,z,.25,.5);
      glow(this.scene,this.halo,0xff3213,3,x,h+3.7,z);
      cable(V(x,h*.81,z),V(x*.48,8,z*1.35),3.5);
    }
    cable(V(-19,16,-30),V(24,12,-34),5.5);
    cable(V(-19,15.5,-30),V(24,11,-34),5.7);
    for(const s of [-1,1]){
      for(const x of [-7,7]){
        block(m.black,x,4,s*24.6,1.3,8,1.45);
        block(m.red,x,5,s*24.6,1.5,3,1.65);
        block(m.light,x,5,s*23.74,.2,2,.1);
      }
      for(const z of [-14,0,14]){
        const x=s*22.1;
        collider(x,z,2,4,6);
        block(m.iron,x,2,z,2,4,6);
        block(m.red,x,3.85,z,2.2,.7,6.1);
        sign(z===0?'07':'R / S',x-s*1.02,2.3,z,3.3,1.8,-s*Math.PI/2);
        for(const dx of [-2.3,2.3])block(m.light,x-s*1.06,2,z+dx,.08,2.75,.1);
      }
    }
    // Cargo stacks create separate safe pockets around a clear center lane.
    const stack=(x,z,w,h,d,red)=>{
      collider(x,z,w,h,d);
      const kind=red?0:1;
      block(m.iron,x,h/2,z,w,h,d);
      for(const s of [-1,1]){
        mesh(root,quad,w>=d?cargo[kind]:end[kind],x,h/2,z+s*(d/2+.009),w,h,1).rotation.y=s>0?0:Math.PI;
        mesh(root,quad,d>=w?cargo[kind]:end[kind],x+s*(w/2+.009),h/2,z,d,h,1).rotation.y=s*Math.PI/2;
        for(const t of [-1,1]){
          const cx=x+s*(w/2-.043), cz=z+t*(d/2-.043);
          block(m.iron,cx,h/2,cz,.125,h+.04,.125);
          for(const y of [.1,h-.1])block(m.black,cx,y,cz,.175,.21,.175);
        }
        block(m.black,x,h-.025,z+s*d/2,w,.071,.047);
        block(m.black,x+s*w/2,h-.025,z,.047,.071,d);
      }
    };
    for(const s of [-1,1]){
      stack(s*7.6,s*9.5,6,2.8,3.2,true);
      stack(-s*8,s*10.6,4.4,1.32,3,false);
      stack(s*13,0,3.2,3.8,6,true);
      stack(s*17.1,-s*7.4,2.6,2.5,2.6,false);
      stack(s*5.7,-s*2.5,2.15,1.5,2.15,false);
      stack(s*13.3,s*17,4,1.6,2.5,false);
    }
    const shade=canvasMap(256,256,c=>{
      c.fillStyle='#000';c.filter='blur(20px)';c.fillRect(34,34,188,188);
    });
    const occlusion=basic(0x160e10,{map:shade,transparent:true,opacity:.92,depthWrite:false});
    for(const b of this.blocks){
      const p=b.getCenter(V()),v=b.getSize(V());
      mesh(root,quad,occlusion,p.x,.034,p.z,v.x*1.45+1,v.z*1.45+1,1).rotation.x=-Math.PI/2;
    }
    for(const s of [-1,1]){
      for(const z of [-18,12]){
        const x=s*22.6;
        pole(m.black,x,5,z,.32,10);
        pole(m.iron,x,3,z,.52,6);
        block(m.dark,x,10,z,2.8,1.14,.28);
        for(let j=-1;j<=1;j++){
          for(const y of [9.81,10.22])block(m.light,x+j*.87,y,z,.77,.33,.37);
          glow(this.scene,this.halo,0xffbc80,5,x+j*.87,10,z+.29,.55);
        }
        cable(V(x,9.3,z),V(s*17,7,Math.sign(z)*25),1.4);
      }
      for(let i=0;i<3;i++)cable(V(s*22.6,8.9+i*.35,-18),V(s*22.6,8.9+i*.34,12),3+i*.54);
      for(const x of [-7,7]){
        for(let i=0;i<4;i++)block(m.steel,x,6.4+i*.41,23.7*s,1.56,.074,.26);
        block(m.iron,x,9.8,s*24.5,.16,4.1,.15);
        block(m.hot,x,11.8,s*24.5,.2,.19,.2);
        glow(this.scene,this.halo,0xff431b,1.45,x,11.8,s*24.5);
      }
    }
    batch(root);
    const sparks=new T.BufferGeometry();
    const points=[];
    for(let i=0;i<500;i++) points.push(random(-29,29),random(.1,11),random(-29,29));
    sparks.setAttribute('position',new T.Float32BufferAttribute(points,3));
    this.ash=new T.Points(sparks,new T.PointsMaterial({map:this.halo,color:0xff995a,size:.096,transparent:true,opacity:.8,depthWrite:false,blending:T.AdditiveBlending}));
    this.scene.add(this.ash);
  }
  makeDrones(atlas){
    this.templates={};
    const profiles=[['scout',0,485,218],['guard',485,908,705],['boss',908,1536,1229]];
    for(const [type,top,bottom,center] of profiles){
      const model=new T.Group();
      const height=bottom-top;
      const map=canvasMap(1024,height,c=>c.drawImage(atlas,0,top,1024,height,0,0,1024,height));
      const geometry=new T.PlaneGeometry(2.54,2.54*height/1024,42,22);
      const pos=geometry.attributes.position;
      // Contour the chassis, twin engines and curved wing tips independently of the luminous eye.
      for(let i=0;i<pos.count;i++){
        const x=pos.getX(i), y=pos.getY(i)+2.54*(center-top-height/2)/1024;
        const r=Math.hypot(x,y);
        const pod=Math.exp(-15*((Math.abs(x)-.78)**2+y*y));
        const depth=.36*Math.exp(-r*r*3.8)+.21*pod-.23*x*x;
        pos.setXYZ(i,x,y,depth);
      }
      geometry.computeVertexNormals();
      const skin=basic(0xffffff,{map,alphaTest:.36,side:T.DoubleSide});
      mesh(model,geometry,skin,0,0,0);
      mesh(model,orb,this.m.light,0,0,.361,.137,.137,.047);
      this.templates[type]=model;
    }
  }
  explode(pos,size){
    const blast=this.flames.find(a=>!a.visible)||this.flames[0];
    blast.visible=true;
    blast.position.copy(pos);
    blast.material.rotation=random(-.55,.55);
    blast.userData={size,age:0,duration:size>1?1.1:.17};
    this.eventLight.position.copy(pos);
    this.eventLight.position.y+=.5;
    this.eventLight.intensity=size>1?10:1.4;
  }
  animateEffects(dt){
    this.eventLight.intensity*=Math.exp(-dt*11);
    for(const sprite of this.flames){
      if(!sprite.visible)continue;
      const fx=sprite.userData;
      fx.age+=dt;
      const progress=fx.age/fx.duration;
      if(progress>=1){sprite.visible=false;continue;}
      sprite.position.y+=dt*fx.size*.33;
      sprite.scale.setScalar(fx.size*(.43+Math.sqrt(progress)));
      const frame=fx.size<1?0:progress<.08?0:progress<.28?1:progress<.58?2:3;
      sprite.material.map=this.frames[frame];
      sprite.material.opacity=Math.min(1,(1-progress)*1.8);
      sprite.material.rotation+=dt*.15;
    }
  }
  resize(scale) {
    this.camera.aspect=innerWidth/innerHeight;
    this.camera.updateProjectionMatrix();

    this.renderer.setPixelRatio(Math.min(devicePixelRatio,1.5)*scale);
    this.renderer.setSize(innerWidth,innerHeight,false);
    this.renderer.shadowMap.enabled=scale>.65;
    this.renderer.shadowMap.needsUpdate=true;
  }
  draw(t,wave,phaseTime) {
    const phase=clamp((wave-2+Math.min(1,phaseTime/4))*.5,0,1);
    this.eclipse.value=phase;
    this.sun.intensity=3.1-1.65*phase;
    this.dome.position.copy(this.camera.position);

    for(const {haze,x,y,z} of this.wind){
      haze.position.set(x+4*Math.sin(t*.3+z),y+Math.cos(t*.6+x)*.4,z);
    }
    this.ash.position.set(2*Math.sin(t*.46),Math.cos(t*.66),Math.sin(t*.25));

    const r=this.renderer;
    r.clear();
    r.render(this.scene,this.camera);

  }
}
