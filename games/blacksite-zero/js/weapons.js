/**
 * BLACKSITE: ZERO HOUR — AAA Tactical Weapon System, 3D Viewmodels & Ballistic VFX
 * 4 multi-part 3D firearms (MK-18 Carbine, M870 Breacher, M110 DMR w/ 3.5x Scope, P226 Suppressed),
 * Frag Grenades, Combat Knife melee, recoil physics, ADS sight alignment, reload animations,
 * ejecting brass shells, bullet tracers, scorch decals, and explosive shockwaves.
 */
(function () {
  window.BSZ = window.BSZ || {};

  const WEAPON_DEFS = [
    {
      id: 'mk18',
      slot: 1,
      name: 'MK-18 MOD 1',
      cnName: '战术突击步枪',
      fireMode: 'AUTO',
      auto: true,
      damage: 29,
      headMult: 2.2,
      rpm: 680,
      pellets: 1,
      magSize: 30,
      maxReserve: 180,
      reloadTime: 1.65,
      hipSpread: 0.017,
      adsSpread: 0.0022,
      recoilPitch: 0.017,
      recoilYaw: 0.006,
      kickZ: 0.055,
      adsFov: 56,
      hipPos: new THREE.Vector3(0.24, -0.22, -0.44),
      adsPos: new THREE.Vector3(0.0, -0.145, -0.34),
      useScopeOverlay: false,
      range: 120,
    },
    {
      id: 'm870',
      slot: 2,
      name: 'M870 BREACHER',
      cnName: '12号战术霰弹枪',
      fireMode: 'PUMP',
      auto: false,
      damage: 19,
      headMult: 1.75,
      rpm: 82,
      pellets: 8,
      magSize: 8,
      maxReserve: 40,
      reloadTime: 1.75,
      hipSpread: 0.068,
      adsSpread: 0.044,
      recoilPitch: 0.058,
      recoilYaw: 0.016,
      kickZ: 0.11,
      adsFov: 64,
      hipPos: new THREE.Vector3(0.25, -0.23, -0.46),
      adsPos: new THREE.Vector3(0.0, -0.155, -0.36),
      useScopeOverlay: false,
      range: 42,
    },
    {
      id: 'm110',
      slot: 3,
      name: 'M110 SASS DMR',
      cnName: '精准射手步枪',
      fireMode: 'SEMI · 3.5×',
      auto: false,
      damage: 78,
      headMult: 2.6,
      rpm: 155,
      pellets: 1,
      magSize: 10,
      maxReserve: 60,
      reloadTime: 1.9,
      hipSpread: 0.028,
      adsSpread: 0.0005,
      recoilPitch: 0.044,
      recoilYaw: 0.007,
      kickZ: 0.095,
      adsFov: 24,
      hipPos: new THREE.Vector3(0.25, -0.23, -0.48),
      adsPos: new THREE.Vector3(0.0, -0.148, -0.28),
      useScopeOverlay: true,
      range: 165,
    },
    {
      id: 'p226',
      slot: 4,
      name: 'P226 TACTICAL',
      cnName: '消音战术手枪',
      fireMode: 'SEMI · SUPP',
      auto: false,
      damage: 32,
      headMult: 2.3,
      rpm: 380,
      pellets: 1,
      magSize: 15,
      maxReserve: 90,
      reloadTime: 1.35,
      hipSpread: 0.014,
      adsSpread: 0.0025,
      recoilPitch: 0.021,
      recoilYaw: 0.006,
      kickZ: 0.045,
      adsFov: 64,
      hipPos: new THREE.Vector3(0.20, -0.21, -0.38),
      adsPos: new THREE.Vector3(0.0, -0.125, -0.30),
      useScopeOverlay: false,
      range: 85,
    },
  ];

  // Shared Ballistics & Explosion VFX Manager
  class VFXManager {
    constructor(scene, mats) {
      this.scene = scene;
      this.mats = mats;
      this.tracers = [];
      this.particles = [];
      this.shells = [];
      this.decals = [];
      this.maxDecals = 48;
      this.flashLights = [];

      this.tracerGeo = new THREE.CylinderGeometry(0.012, 0.012, 1, 5);
      this.tracerGeo.rotateX(Math.PI / 2);
      this.tracerMatPlayer = new THREE.MeshBasicMaterial({ color: 0xffde88, transparent: true, opacity: 0.9 });
      this.tracerMatEnemy = new THREE.MeshBasicMaterial({ color: 0xff5a36, transparent: true, opacity: 0.9 });

      this.shellGeo = new THREE.CylinderGeometry(0.007, 0.007, 0.028, 6);
      this.shellMat = new THREE.MeshStandardMaterial({ color: 0xd9a841, roughness: 0.28, metalness: 0.9 });

      this.decalGeo = new THREE.PlaneGeometry(0.14, 0.14);
      this.decalMat = new THREE.MeshBasicMaterial({
        map: mats.textures.bulletHole,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      });

      this.sparkGeo = new THREE.BoxGeometry(0.04, 0.04, 0.04);
      this.sparkMat = new THREE.MeshBasicMaterial({ color: 0xffbe55 });
    }

    spawnTracer(start, end, isEnemy = false) {
      const dir = new THREE.Vector3().subVectors(end, start);
      const len = dir.length();
      if (len < 0.4) return;
      const segLen = Math.min(len, 4.2);
      const mesh = new THREE.Mesh(this.tracerGeo, isEnemy ? this.tracerMatEnemy : this.tracerMatPlayer);
      mesh.scale.set(1, 1, segLen);
      mesh.position.copy(start).addScaledVector(dir.normalize(), segLen * 0.5);
      mesh.lookAt(end);
      this.scene.add(mesh);

      this.tracers.push({
        mesh,
        dir: dir.clone(),
        speed: isEnemy ? 105 : 175,
        distLeft: len - segLen * 0.5,
        life: 0.18,
      });
    }

    spawnShellCasing(worldPos, rightDir, upDir, forwardDir) {
      if (this.shells.length > 26) {
        const old = this.shells.shift();
        this.scene.remove(old.mesh);
      }
      const mesh = new THREE.Mesh(this.shellGeo, this.shellMat);
      mesh.position.copy(worldPos);
      this.scene.add(mesh);

      const vel = new THREE.Vector3()
        .addScaledVector(rightDir, 2.2 + Math.random() * 1.1)
        .addScaledVector(upDir, 1.3 + Math.random() * 0.8)
        .addScaledVector(forwardDir, -0.4 + Math.random() * 0.5);

      this.shells.push({
        mesh,
        vel,
        rotVel: new THREE.Vector3(14 + Math.random() * 10, 12 + Math.random() * 10, 8),
        life: 1.4,
      });
    }

    spawnBulletDecal(point, normal) {
      if (!normal) return;
      if (this.decals.length >= this.maxDecals) {
        const old = this.decals.shift();
        this.scene.remove(old);
      }
      const decal = new THREE.Mesh(this.decalGeo, this.decalMat);
      decal.position.copy(point).addScaledVector(normal, 0.014);
      const target = point.clone().add(normal);
      decal.lookAt(target);
      decal.rotation.z = Math.random() * Math.PI * 2;
      this.scene.add(decal);
      this.decals.push(decal);
    }

    spawnImpact(point, normal, type = 'concrete') {
      const n = normal ? normal.clone().normalize() : new THREE.Vector3(0, 1, 0);

      if (type === 'enemy') {
        // Tactical armor/impact burst
        for (let i = 0; i < 6; i++) {
          const sp = new THREE.Sprite(
            new THREE.SpriteMaterial({
              map: this.mats.textures.smoke,
              color: 0xd9362b,
              transparent: true,
              opacity: 0.85,
              depthWrite: false,
            })
          );
          sp.position.copy(point);
          sp.scale.set(0.28, 0.28, 1);
          this.scene.add(sp);
          const v = n.clone().multiplyScalar(1.8 + Math.random() * 2.5);
          v.x += (Math.random() - 0.5) * 3.0;
          v.y += (Math.random() - 0.2) * 2.5;
          v.z += (Math.random() - 0.5) * 3.0;
          this.particles.push({ obj: sp, vel: v, gravity: 7, life: 0.28, maxLife: 0.28, grow: 1.6 });
        }
        return;
      }

      this.spawnBulletDecal(point, n);

      if (type === 'metal' || type === 'barrel') {
        // Hot welding sparks flying off steel
        for (let i = 0; i < 9; i++) {
          const spark = new THREE.Mesh(this.sparkGeo, this.sparkMat);
          spark.position.copy(point);
          this.scene.add(spark);
          const v = n.clone().multiplyScalar(3.5 + Math.random() * 4.5);
          v.x += (Math.random() - 0.5) * 5.0;
          v.y += Math.random() * 3.8;
          v.z += (Math.random() - 0.5) * 5.0;
          this.particles.push({ obj: spark, vel: v, gravity: 14, life: 0.32 + Math.random() * 0.16, maxLife: 0.45, grow: 0 });
        }
      } else {
        // Concrete dust cloud puff
        for (let i = 0; i < 5; i++) {
          const sp = new THREE.Sprite(
            new THREE.SpriteMaterial({
              map: this.mats.textures.smoke,
              color: 0xb9bec4,
              transparent: true,
              opacity: 0.65,
              depthWrite: false,
            })
          );
          sp.position.copy(point).addScaledVector(n, 0.08);
          sp.scale.set(0.32, 0.32, 1);
          this.scene.add(sp);
          const v = n.clone().multiplyScalar(1.4 + Math.random() * 1.8);
          v.x += (Math.random() - 0.5) * 1.6;
          v.y += 0.4 + Math.random() * 1.4;
          v.z += (Math.random() - 0.5) * 1.6;
          this.particles.push({ obj: sp, vel: v, gravity: 1.5, life: 0.48, maxLife: 0.48, grow: 2.2 });
        }
      }
    }

    spawnExplosion(pos) {
      // Dynamic intense orange flash light
      const light = new THREE.PointLight(0xff8424, 9.5, 28, 1.5);
      light.position.copy(pos).add(new THREE.Vector3(0, 1.0, 0));
      this.scene.add(light);
      this.flashLights.push({ light, life: 0.38, maxLife: 0.38, peak: 9.5 });

      // Core fiery blast clouds
      for (let i = 0; i < 16; i++) {
        const isFire = i < 9;
        const sp = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: isFire ? this.mats.textures.fire : this.mats.textures.smoke,
            color: isFire ? 0xffb347 : 0x26292e,
            transparent: true,
            opacity: isFire ? 0.95 : 0.78,
            depthWrite: false,
            blending: isFire ? THREE.AdditiveBlending : THREE.NormalBlending,
          })
        );
        sp.position.copy(pos);
        const s0 = isFire ? 1.4 : 1.8;
        sp.scale.set(s0, s0, 1);
        this.scene.add(sp);
        const ang = Math.random() * Math.PI * 2;
        const spd = (isFire ? 3.0 : 2.2) + Math.random() * 4.5;
        const v = new THREE.Vector3(
          Math.cos(ang) * spd,
          2.2 + Math.random() * (isFire ? 5.2 : 6.8),
          Math.sin(ang) * spd
        );
        const life = isFire ? 0.48 + Math.random() * 0.22 : 1.15 + Math.random() * 0.6;
        this.particles.push({ obj: sp, vel: v, gravity: isFire ? 2.5 : -1.4, life, maxLife: life, grow: isFire ? 4.8 : 4.2 });
      }

      // Shrapnel sparks
      for (let i = 0; i < 18; i++) {
        const spark = new THREE.Mesh(this.sparkGeo, this.sparkMat);
        spark.position.copy(pos);
        this.scene.add(spark);
        const ang = Math.random() * Math.PI * 2;
        const spd = 6 + Math.random() * 10;
        const v = new THREE.Vector3(Math.cos(ang) * spd, 4 + Math.random() * 8, Math.sin(ang) * spd);
        this.particles.push({ obj: spark, vel: v, gravity: 17, life: 0.65, maxLife: 0.65, grow: 0 });
      }
    }

    update(dt) {
      // Tracers
      for (let i = this.tracers.length - 1; i >= 0; i--) {
        const tr = this.tracers[i];
        const step = tr.speed * dt;
        tr.mesh.position.addScaledVector(tr.dir, step);
        tr.distLeft -= step;
        tr.life -= dt;
        if (tr.distLeft <= 0 || tr.life <= 0) {
          this.scene.remove(tr.mesh);
          this.tracers.splice(i, 1);
        }
      }

      // Shell casings
      for (let i = this.shells.length - 1; i >= 0; i--) {
        const sh = this.shells[i];
        sh.life -= dt;
        sh.vel.y -= 13 * dt;
        sh.mesh.position.addScaledVector(sh.vel, dt);
        sh.mesh.rotation.x += sh.rotVel.x * dt;
        sh.mesh.rotation.y += sh.rotVel.y * dt;
        if (sh.mesh.position.y < 0.03) {
          sh.mesh.position.y = 0.03;
          sh.vel.y *= -0.38;
          sh.vel.x *= 0.65;
          sh.vel.z *= 0.65;
        }
        if (sh.life <= 0) {
          this.scene.remove(sh.mesh);
          this.shells.splice(i, 1);
        }
      }

      // Particles & smoke
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life -= dt;
        p.vel.y -= p.gravity * dt;
        p.obj.position.addScaledVector(p.vel, dt);
        const ratio = Math.max(0, p.life / p.maxLife);
        if (p.grow > 0) {
          p.obj.scale.x += p.grow * dt;
          p.obj.scale.y += p.grow * dt;
          p.obj.material.opacity = ratio * 0.82;
        } else {
          p.obj.scale.setScalar(Math.max(0.15, ratio));
        }
        if (p.life <= 0) {
          this.scene.remove(p.obj);
          if (p.obj.material && p.obj.material !== this.sparkMat) p.obj.material.dispose();
          this.particles.splice(i, 1);
        }
      }

      // Explosion flash lights
      for (let i = this.flashLights.length - 1; i >= 0; i--) {
        const fl = this.flashLights[i];
        fl.life -= dt;
        fl.light.intensity = Math.max(0, (fl.life / fl.maxLife) * fl.peak);
        if (fl.life <= 0) {
          this.scene.remove(fl.light);
          this.flashLights.splice(i, 1);
        }
      }
    }
  }

  // First-Person Weapon Viewmodel & Combat Controller
  class WeaponSystem {
    constructor(camera, scene, mats, sound, vfx) {
      this.camera = camera;
      this.scene = scene;
      this.mats = mats;
      this.sound = sound;
      this.vfx = vfx;

      this.rig = new THREE.Group();
      this.camera.add(this.rig);

      this.weapons = [];
      this.currentIndex = 0;
      this.fireCooldown = 0;
      this.isReloading = false;
      this.reloadTimer = 0;
      this.switchTimer = 0;
      this.knifeTimer = 0;
      this.adsAlpha = 0;
      this.isADS = false;
      this.isHoldingBreath = false;

      // Recoil & procedural motion states
      this.recoilZ = 0;
      this.recoilPitch = 0;
      this.recoilRoll = 0;
      this.camKickPitch = 0;
      this.camKickYaw = 0;
      this.swayX = 0;
      this.swayY = 0;
      this.bobPhase = 0;
      this.muzzleFlashTimer = 0;
      this.pumpAnimTimer = 0;
      this.slideKickTimer = 0;
      this.grenades = 3;
      this.activeGrenades = [];

      // Tactical glove materials
      this.sleeveMat = new THREE.MeshStandardMaterial({ color: 0x191e1c, roughness: 0.92, metalness: 0.04 });
      this.gloveMat = new THREE.MeshStandardMaterial({ color: 0x121417, roughness: 0.82, metalness: 0.08 });
      this.holoRedMat = new THREE.MeshBasicMaterial({ color: 0xff2e2e });
      this.tritiumMat = new THREE.MeshBasicMaterial({ color: 0x38ff7a });
      this.lensMat = new THREE.MeshBasicMaterial({ color: 0x4da8da, transparent: true, opacity: 0.16, side: THREE.DoubleSide });
      this.muzzleMat = new THREE.MeshBasicMaterial({
        color: 0xffd26a,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });

      this.muzzleLight = new THREE.PointLight(0xffaa44, 0, 11, 2);
      this.muzzleLight.position.set(0.1, -0.05, -1.0);
      this.camera.add(this.muzzleLight);

      this._buildAllWeapons();
      this._buildKnifeMesh();
      this.selectWeapon(0, true);
    }

    _addHands(group, rearPos, frontPos) {
      // Tactical gloved hands + forearm cuffs for authentic FPS grounding
      const rightHand = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.09, 0.085), this.gloveMat);
      rightHand.position.copy(rearPos);
      group.add(rightHand);

      const rightArm = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.052, 0.34, 8), this.sleeveMat);
      rightArm.position.set(rearPos.x + 0.06, rearPos.y - 0.11, rearPos.z + 0.18);
      rightArm.rotation.set(1.05, 0, -0.22);
      group.add(rightArm);

      const leftHand = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.062, 0.088), this.gloveMat);
      leftHand.position.copy(frontPos);
      group.add(leftHand);

      const leftArm = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.048, 0.38, 8), this.sleeveMat);
      leftArm.position.set(frontPos.x - 0.13, frontPos.y - 0.15, frontPos.z + 0.24);
      leftArm.rotation.set(1.22, 0, 0.52);
      group.add(leftArm);
    }

    _createMuzzleFlashMesh() {
      const g = new THREE.Group();
      const p1 = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.24), this.muzzleMat);
      const p2 = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.24), this.muzzleMat);
      p2.rotation.z = Math.PI / 4;
      const p3 = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.36), this.muzzleMat);
      p3.rotation.y = Math.PI / 2;
      g.add(p1, p2, p3);
      g.visible = false;
      return g;
    }

    _buildMK18() {
      const g = new THREE.Group();
      const gm = this.mats.gunmetal;
      const poly = this.mats.gunPolymer;
      const tan = this.mats.gunTan;

      // Upper & lower receiver
      const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.092, 0.30), gm);
      receiver.position.set(0, 0.01, -0.02);
      g.add(receiver);

      // Tan quad-rail handguard
      const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.068, 0.28), tan);
      handguard.position.set(0, 0.022, -0.31);
      g.add(handguard);

      // Picatinny rail spine ribs
      for (let rz = -0.43; rz <= 0.08; rz += 0.032) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.012, 0.016), poly);
        rib.position.set(0, 0.060, rz);
        g.add(rib);
      }

      // Barrel + Tactical Suppressor
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.016, 0.14, 10), gm);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.026, -0.49);
      g.add(barrel);

      const suppressor = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.19, 12), poly);
      suppressor.rotation.x = Math.PI / 2;
      suppressor.position.set(0, 0.026, -0.63);
      g.add(suppressor);

      // PEQ-15 Laser module on right side of rail
      const peq = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.026, 0.095), tan);
      peq.position.set(0.042, 0.026, -0.36);
      g.add(peq);
      const peqLed = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.008, 0.005), this.tritiumMat);
      peqLed.position.set(0.044, 0.030, -0.31);
      g.add(peqLed);

      // Buttstock & Pistol Grip & Foregrip
      const stock = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.11, 0.22), poly);
      stock.position.set(0, -0.008, 0.22);
      g.add(stock);

      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.12, 0.056), poly);
      grip.position.set(0, -0.075, 0.055);
      grip.rotation.x = 0.24;
      g.add(grip);

      const foregrip = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.020, 0.095, 8), poly);
      foregrip.position.set(0, -0.045, -0.32);
      g.add(foregrip);

      // Removable 30rd Curved Magazine
      const mag = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.165, 0.072), tan);
      mag.position.set(0, -0.105, -0.095);
      mag.rotation.x = -0.14;
      g.add(mag);

      // EOTech Holographic Sight (window frame + tinted glass + glowing red reticle dot!)
      const holoGroup = new THREE.Group();
      holoGroup.position.set(0, 0.102, -0.03);
      const holoBase = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.022, 0.10), poly);
      holoBase.position.y = -0.028;
      const holoTop = new THREE.Mesh(new THREE.BoxGeometry(0.060, 0.010, 0.088), poly);
      holoTop.position.y = 0.036;
      const holoL = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.064, 0.088), poly);
      holoL.position.x = -0.026;
      const holoR = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.064, 0.088), poly);
      holoR.position.x = 0.026;
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.044, 0.052), this.lensMat);
      const dot = new THREE.Mesh(new THREE.CircleGeometry(0.0024, 10), this.holoRedMat);
      dot.position.z = 0.002;
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.0095, 0.0115, 20), this.holoRedMat);
      ring.position.z = 0.002;
      holoGroup.add(holoBase, holoTop, holoL, holoR, glass, dot, ring);
      g.add(holoGroup);

      const muzzle = this._createMuzzleFlashMesh();
      muzzle.position.set(0, 0.026, -0.76);
      g.add(muzzle);

      this._addHands(g, new THREE.Vector3(0.004, -0.08, 0.05), new THREE.Vector3(-0.015, -0.05, -0.32));

      return { group: g, muzzle, mag, magRestY: -0.105, ejectOffset: new THREE.Vector3(0.04, 0.03, -0.04) };
    }

    _buildM870() {
      const g = new THREE.Group();
      const gm = this.mats.gunmetal;
      const poly = this.mats.gunPolymer;

      // Receiver
      const rec = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.095, 0.28), gm);
      rec.position.set(0, 0.01, -0.02);
      g.add(rec);

      // Heavy 12G Barrel + Underbarrel Tube
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.56, 12), gm);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.036, -0.43);
      g.add(barrel);

      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.48, 10), poly);
      tube.rotation.x = Math.PI / 2;
      tube.position.set(0, -0.004, -0.39);
      g.add(tube);

      // Sliding Tactical Forend Pump (animated!)
      const pump = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.058, 0.22), poly);
      pump.position.set(0, -0.01, -0.36);
      g.add(pump);

      // Tactical stock & pistol grip
      const stock = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.11, 0.24), poly);
      stock.position.set(0, -0.015, 0.22);
      g.add(stock);
      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.11, 0.06), poly);
      grip.position.set(0, -0.07, 0.07);
      grip.rotation.x = 0.28;
      g.add(grip);

      // Ghost-ring rear sight & luminous front bead
      const rearRing = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.004, 8, 16), gm);
      rearRing.position.set(0, 0.082, 0.04);
      const frontPost = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.024, 0.012), gm);
      frontPost.position.set(0, 0.072, -0.68);
      const frontBead = new THREE.Mesh(new THREE.SphereGeometry(0.0045, 8, 8), this.holoRedMat);
      frontBead.position.set(0, 0.086, -0.68);
      g.add(rearRing, frontPost, frontBead);

      const muzzle = this._createMuzzleFlashMesh();
      muzzle.position.set(0, 0.036, -0.74);
      muzzle.scale.setScalar(1.45);
      g.add(muzzle);

      this._addHands(g, new THREE.Vector3(0.004, -0.075, 0.065), new THREE.Vector3(-0.015, -0.045, -0.36));

      return { group: g, muzzle, pump, pumpRestZ: -0.36, ejectOffset: new THREE.Vector3(0.04, 0.02, -0.03) };
    }

    _buildM110() {
      const g = new THREE.Group();
      const gm = this.mats.gunmetal;
      const tan = this.mats.gunTan;
      const poly = this.mats.gunPolymer;

      const rec = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.095, 0.34), tan);
      rec.position.set(0, 0.008, -0.02);
      g.add(rec);

      const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.066, 0.38), tan);
      handguard.position.set(0, 0.020, -0.37);
      g.add(handguard);

      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.34, 12), gm);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.024, -0.68);
      g.add(barrel);

      // Muzzle brake
      const brake = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.032, 0.07), gm);
      brake.position.set(0, 0.024, -0.86);
      g.add(brake);

      // Precision Sniper Scope (tube + objective bell + ocular bell + rings)
      const scopeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.32, 14), poly);
      scopeTube.rotation.x = Math.PI / 2;
      scopeTube.position.set(0, 0.115, -0.09);
      const scopeFront = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.024, 0.09, 14), poly);
      scopeFront.rotation.x = Math.PI / 2;
      scopeFront.position.set(0, 0.115, -0.27);
      const scopeRear = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.022, 0.07, 14), poly);
      scopeRear.rotation.x = Math.PI / 2;
      scopeRear.position.set(0, 0.115, 0.08);
      const scopeGlass = new THREE.Mesh(new THREE.CircleGeometry(0.023, 14), this.lensMat);
      scopeGlass.position.set(0, 0.115, 0.116);
      g.add(scopeTube, scopeFront, scopeRear, scopeGlass);

      // Scope mounts
      for (const mz of [-0.16, -0.01]) {
        const mount = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.055, 0.028), gm);
        mount.position.set(0, 0.075, mz);
        g.add(mount);
      }

      // 7.62 Box Magazine
      const mag = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.135, 0.088), poly);
      mag.position.set(0, -0.095, -0.10);
      g.add(mag);

      // Stock + Grip
      const stock = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.115, 0.25), tan);
      stock.position.set(0, -0.01, 0.24);
      g.add(stock);
      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.12, 0.056), poly);
      grip.position.set(0, -0.075, 0.06);
      grip.rotation.x = 0.24;
      g.add(grip);

      const muzzle = this._createMuzzleFlashMesh();
      muzzle.position.set(0, 0.024, -0.92);
      muzzle.scale.setScalar(1.25);
      g.add(muzzle);

      this._addHands(g, new THREE.Vector3(0.004, -0.08, 0.055), new THREE.Vector3(-0.018, -0.03, -0.35));

      return { group: g, muzzle, mag, magRestY: -0.095, ejectOffset: new THREE.Vector3(0.04, 0.03, -0.05) };
    }

    _buildP226() {
      const g = new THREE.Group();
      const gm = this.mats.gunmetal;
      const poly = this.mats.gunPolymer;

      // Frame & grip
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.040, 0.034, 0.21), poly);
      frame.position.set(0, 0.0, -0.04);
      g.add(frame);

      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.115, 0.054), poly);
      grip.position.set(0, -0.068, 0.035);
      grip.rotation.x = 0.22;
      g.add(grip);

      // Blowback Slide (animated!)
      const slide = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.042, 0.225), gm);
      slide.position.set(0, 0.032, -0.04);
      g.add(slide);

      // Tactical Silencer
      const supp = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.18, 12), poly);
      supp.rotation.x = Math.PI / 2;
      supp.position.set(0, 0.032, -0.24);
      g.add(supp);

      // Tritium Green 3-Dot Night Sights
      const dotL = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.006, 0.004), this.tritiumMat);
      dotL.position.set(-0.011, 0.058, 0.065);
      const dotR = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.006, 0.004), this.tritiumMat);
      dotR.position.set(0.011, 0.058, 0.065);
      const dotF = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.008, 0.006), this.tritiumMat);
      dotF.position.set(0, 0.058, -0.145);
      g.add(dotL, dotR, dotF);

      const mag = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.11, 0.042), gm);
      mag.position.set(0, -0.072, 0.036);
      mag.rotation.x = 0.22;
      g.add(mag);

      const muzzle = this._createMuzzleFlashMesh();
      muzzle.position.set(0, 0.032, -0.35);
      muzzle.scale.setScalar(0.55);
      g.add(muzzle);

      this._addHands(g, new THREE.Vector3(0.004, -0.072, 0.035), new THREE.Vector3(-0.015, -0.075, 0.025));

      return { group: g, muzzle, slide, slideRestZ: -0.04, mag, magRestY: -0.072, ejectOffset: new THREE.Vector3(0.03, 0.04, -0.03) };
    }

    _buildKnifeMesh() {
      const k = new THREE.Group();
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.036, 0.14), this.mats.gunPolymer);
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.015, 0.018), this.mats.gunmetal);
      guard.position.z = -0.07;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.042, 0.22), this.mats.gunmetal);
      blade.position.z = -0.18;
      k.add(handle, guard, blade);
      k.position.set(0.32, -0.25, -0.45);
      k.visible = false;
      this.camera.add(k);
      this.knifeMesh = k;
    }

    _buildAllWeapons() {
      const builders = [
        () => this._buildMK18(),
        () => this._buildM870(),
        () => this._buildM110(),
        () => this._buildP226(),
      ];

      this.weapons = WEAPON_DEFS.map((def, idx) => {
        const model = builders[idx]();
        model.group.visible = false;
        this.rig.add(model.group);
        return {
          def,
          model,
          ammo: def.magSize,
          reserve: def.maxReserve,
        };
      });
    }

    resetAll() {
      for (const w of this.weapons) {
        w.ammo = w.def.magSize;
        w.reserve = w.def.maxReserve;
      }
      this.grenades = 3;
      this.isReloading = false;
      this.reloadTimer = 0;
      this.adsAlpha = 0;
      this.isADS = false;
      // Clear live grenades
      for (const gr of this.activeGrenades) {
        this.scene.remove(gr.mesh);
      }
      this.activeGrenades.length = 0;
      this.selectWeapon(0, true);
    }

    refillAmmo() {
      for (const w of this.weapons) {
        w.reserve = w.def.maxReserve;
        if (w.ammo === 0) w.ammo = w.def.magSize;
      }
      this.grenades = Math.min(4, this.grenades + 2);
    }

    get current() {
      return this.weapons[this.currentIndex];
    }

    selectWeapon(idx, instant = false) {
      if (idx < 0 || idx >= this.weapons.length) return;
      if (idx === this.currentIndex && !instant) return;
      this.isReloading = false;
      this.reloadTimer = 0;
      this.weapons.forEach((w, i) => {
        w.model.group.visible = i === idx;
      });
      this.currentIndex = idx;
      this.switchTimer = instant ? 0 : 0.28;
      if (!instant) this.sound.playWeaponSwitch();
    }

    startReload() {
      const w = this.current;
      if (this.isReloading || this.switchTimer > 0) return;
      if (w.ammo >= w.def.magSize || w.reserve <= 0) return;
      this.isReloading = true;
      this.reloadTimer = w.def.reloadTime;
      this.sound.playReload(w.def.id);
    }

    addMouseSway(dx, dy) {
      const scale = this.isADS ? 0.00018 : 0.00055;
      this.swayX = Math.max(-0.04, Math.min(0.04, this.swayX - dx * scale));
      this.swayY = Math.max(-0.035, Math.min(0.035, this.swayY + dy * scale));
    }

    triggerKnife(onHitCheck) {
      if (this.knifeTimer > 0) return;
      this.knifeTimer = 0.38;
      this.isReloading = false;
      this.sound.playKnifeSwing();
      if (onHitCheck) onHitCheck();
    }

    throwGrenade(origin, forwardDir) {
      if (this.grenades <= 0) return false;
      this.grenades--;
      this.sound.playWeaponSwitch();

      const gMesh = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 10, 8),
        this.mats.crateGreen
      );
      const led = new THREE.Mesh(
        new THREE.SphereGeometry(0.032, 6, 6),
        new THREE.MeshBasicMaterial({ color: 0xff2a2a })
      );
      led.position.y = 0.11;
      gMesh.add(body, led);
      gMesh.position.copy(origin).addScaledVector(forwardDir, 0.7);
      this.scene.add(gMesh);

      const vel = forwardDir.clone().multiplyScalar(19.5);
      vel.y += 4.5;

      this.activeGrenades.push({
        mesh: gMesh,
        vel,
        fuse: 2.25,
      });
      return true;
    }

    /**
     * Fires current weapon if ready. Returns array of shot rays or null.
     */
    tryFire(isMoving, isCrouching, isSprinting) {
      if (this.fireCooldown > 0 || this.isReloading || this.switchTimer > 0 || this.knifeTimer > 0) return null;
      const w = this.current;
      const def = w.def;

      if (w.ammo <= 0) {
        this.sound.playDryFire();
        this.fireCooldown = 0.22;
        if (w.reserve > 0) this.startReload();
        return null;
      }

      w.ammo--;
      this.fireCooldown = 60 / def.rpm;
      this.sound.playGunshot(def.id, 0);

      // Muzzle flash + illumination
      this.muzzleFlashTimer = 0.048;
      w.model.muzzle.visible = true;
      w.model.muzzle.rotation.z = Math.random() * Math.PI * 2;
      this.muzzleLight.intensity = def.id === 'p226' ? 1.5 : 4.2;

      if (def.id === 'm870') this.pumpAnimTimer = 0.45;
      if (def.id === 'p226') this.slideKickTimer = 0.09;

      // Weapon & Camera recoil kick
      const adsFactor = 1 - this.adsAlpha * 0.42;
      const crouchFactor = isCrouching ? 0.72 : 1.0;
      this.recoilZ = Math.min(0.18, this.recoilZ + def.kickZ);
      this.recoilPitch = Math.min(0.28, this.recoilPitch + def.recoilPitch * 1.9);
      this.recoilRoll += (Math.random() - 0.5) * 0.07;

      const pitchKick = def.recoilPitch * adsFactor * crouchFactor;
      const yawKick = (Math.random() - 0.5) * 2 * def.recoilYaw * adsFactor * crouchFactor;
      this.camKickPitch += pitchKick;
      this.camKickYaw += yawKick;

      // Eject spinning brass shell
      const ejectLocal = w.model.ejectOffset.clone();
      const worldEject = w.model.group.localToWorld(ejectLocal);
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
      this.vfx.spawnShellCasing(worldEject, right, up, fwd);

      // Muzzle world origin for visual tracers
      const muzzleWorld = new THREE.Vector3();
      w.model.muzzle.getWorldPosition(muzzleWorld);

      // Compute pellet ray directions with dynamic spread
      let spread = THREE.MathUtils.lerp(def.hipSpread, def.adsSpread, this.adsAlpha);
      if (isMoving && this.adsAlpha < 0.5) spread *= isSprinting ? 2.1 : 1.45;
      if (isCrouching) spread *= 0.75;

      const camOrigin = new THREE.Vector3();
      this.camera.getWorldPosition(camOrigin);
      const baseDir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);

      const rays = [];
      for (let i = 0; i < def.pellets; i++) {
        const d = baseDir.clone();
        const r = Math.sqrt(Math.random()) * spread;
        const theta = Math.random() * Math.PI * 2;
        d.addScaledVector(right, Math.cos(theta) * r);
        d.addScaledVector(up, Math.sin(theta) * r);
        d.normalize();
        rays.push({ origin: camOrigin, dir: d, muzzleWorld });
      }

      if (w.ammo === 0 && w.reserve > 0) {
        setTimeout(() => {
          if (this.current === w && !this.isReloading) this.startReload();
        }, 260);
      }

      return { rays, def };
    }

    getCurrentSpreadRatio(isMoving, isCrouching) {
      const def = this.current.def;
      let s = THREE.MathUtils.lerp(def.hipSpread, def.adsSpread, this.adsAlpha);
      if (isMoving) s *= 1.45;
      if (isCrouching) s *= 0.75;
      s += this.recoilZ * 0.14;
      return s;
    }

    update(dt, time, state, level, onGrenadeExplode) {
      const w = this.current;
      const def = w.def;

      // Cooldowns
      if (this.fireCooldown > 0) this.fireCooldown = Math.max(0, this.fireCooldown - dt);
      if (this.switchTimer > 0) this.switchTimer = Math.max(0, this.switchTimer - dt);

      // Muzzle flash fade
      if (this.muzzleFlashTimer > 0) {
        this.muzzleFlashTimer -= dt;
        if (this.muzzleFlashTimer <= 0) {
          w.model.muzzle.visible = false;
          this.muzzleLight.intensity = 0;
        }
      }

      // Reload completion
      if (this.isReloading) {
        this.reloadTimer -= dt;
        if (this.reloadTimer <= 0) {
          const need = def.magSize - w.ammo;
          const take = Math.min(need, w.reserve);
          w.ammo += take;
          w.reserve -= take;
          this.isReloading = false;
        }
      }

      // ADS smooth interpolation
      const wantADS = this.isADS && !this.isReloading && !state.isSprinting && this.switchTimer <= 0 && this.knifeTimer <= 0;
      const targetADS = wantADS ? 1 : 0;
      this.adsAlpha += (targetADS - this.adsAlpha) * Math.min(1, dt * 13);

      // Scope overlay visibility (M110 DMR)
      const inScope = def.useScopeOverlay && this.adsAlpha > 0.72;
      w.model.group.visible = !inScope && this.knifeTimer <= 0;

      // Recoil spring recovery
      this.recoilZ = THREE.MathUtils.lerp(this.recoilZ, 0, Math.min(1, dt * 16));
      this.recoilPitch = THREE.MathUtils.lerp(this.recoilPitch, 0, Math.min(1, dt * 14));
      this.recoilRoll = THREE.MathUtils.lerp(this.recoilRoll, 0, Math.min(1, dt * 12));
      this.swayX = THREE.MathUtils.lerp(this.swayX, 0, Math.min(1, dt * 10));
      this.swayY = THREE.MathUtils.lerp(this.swayY, 0, Math.min(1, dt * 10));

      // Walk / Sprint figure-8 bob
      const speedRatio = Math.min(1, state.horizSpeed / 6.5);
      const bobFreq = state.isSprinting ? 12.5 : (state.isCrouching ? 5.5 : 8.5);
      if (state.isGrounded && speedRatio > 0.08) {
        this.bobPhase += dt * bobFreq;
      }
      const bobAmp = (1 - this.adsAlpha * 0.85) * speedRatio * (state.isSprinting ? 0.022 : 0.011);
      const bobX = Math.cos(this.bobPhase) * bobAmp;
      const bobY = Math.abs(Math.sin(this.bobPhase)) * bobAmp * 1.15;

      // Idle breathing sway
      const breathAmp = this.isHoldingBreath ? 0.0005 : (this.adsAlpha > 0.5 ? 0.0018 : 0.0038);
      const breathY = Math.sin(time * 2.1) * breathAmp;
      const breathX = Math.cos(time * 1.35) * breathAmp * 0.6;

      // Blend Hip -> ADS base position
      const basePos = new THREE.Vector3().lerpVectors(def.hipPos, def.adsPos, this.adsAlpha);
      basePos.x += bobX + this.swayX + breathX;
      basePos.y += -bobY + this.swayY + breathY;
      basePos.z += this.recoilZ;

      let rotX = this.recoilPitch;
      let rotY = 0;
      let rotZ = this.recoilRoll - this.swayX * 1.4;

      // Sprint canting (tactical low-ready tilt)
      if (state.isSprinting && this.adsAlpha < 0.1 && !this.isReloading) {
        basePos.x -= 0.06;
        basePos.y -= 0.04;
        rotY += 0.42;
        rotX -= 0.18;
        rotZ += 0.16;
      }

      // Weapon draw / switch dip
      if (this.switchTimer > 0) {
        const t = this.switchTimer / 0.28;
        basePos.y -= t * 0.28;
        rotX -= t * 0.65;
      }

      // Reload tactical tilt + magazine drop/reinsert animation
      if (this.isReloading) {
        const p = 1 - this.reloadTimer / def.reloadTime; // 0 -> 1
        const tilt = Math.sin(Math.min(1, p) * Math.PI);
        rotZ += tilt * 0.42;
        rotX += tilt * 0.24;
        basePos.y -= tilt * 0.07;

        if (w.model.mag) {
          let magDrop = 0;
          if (p > 0.12 && p < 0.62) {
            magDrop = Math.sin(((p - 0.12) / 0.50) * Math.PI) * 0.26;
          }
          w.model.mag.position.y = w.model.magRestY - magDrop;
        }
      } else if (w.model.mag) {
        w.model.mag.position.y = w.model.magRestY;
      }

      // M870 Pump slide animation
      if (w.model.pump) {
        if (this.pumpAnimTimer > 0) {
          this.pumpAnimTimer -= dt;
          const t = 1 - Math.max(0, this.pumpAnimTimer) / 0.45;
          const pull = Math.sin(t * Math.PI) * 0.085;
          w.model.pump.position.z = w.model.pumpRestZ + pull;
        } else {
          w.model.pump.position.z = w.model.pumpRestZ;
        }
      }

      // P226 Slide blowback animation
      if (w.model.slide) {
        if (this.slideKickTimer > 0) {
          this.slideKickTimer -= dt;
          const k = Math.max(0, this.slideKickTimer) / 0.09;
          w.model.slide.position.z = w.model.slideRestZ + k * 0.042;
        } else {
          w.model.slide.position.z = w.model.slideRestZ;
        }
      }

      this.rig.position.lerp(basePos, Math.min(1, dt * 24));
      this.rig.rotation.set(rotX, rotY, rotZ);

      // Combat Knife slash animation
      if (this.knifeTimer > 0) {
        this.knifeTimer -= dt;
        const p = 1 - Math.max(0, this.knifeTimer) / 0.38;
        this.knifeMesh.visible = this.knifeTimer > 0;
        this.knifeMesh.position.set(0.45 - p * 0.95, -0.18 - Math.sin(p * Math.PI) * 0.14, -0.35 - Math.sin(p * Math.PI) * 0.35);
        this.knifeMesh.rotation.set(-0.3, 0.9 - p * 1.9, -0.7);
      } else {
        this.knifeMesh.visible = false;
      }

      // Active thrown frag grenades physics
      for (let i = this.activeGrenades.length - 1; i >= 0; i--) {
        const gr = this.activeGrenades[i];
        gr.fuse -= dt;
        gr.vel.y -= 17.5 * dt;

        const nextPos = gr.mesh.position.clone().addScaledVector(gr.vel, dt);
        // Simple ground & collider bounce
        if (nextPos.y < 0.14) {
          nextPos.y = 0.14;
          gr.vel.y = Math.abs(gr.vel.y) * 0.42;
          gr.vel.x *= 0.72;
          gr.vel.z *= 0.72;
        }
        // Check horizontal wall bounce
        for (let c = 0; c < level.colliders.length; c++) {
          const box = level.colliders[c];
          if (nextPos.y > box.minY && nextPos.y < box.maxY &&
              nextPos.x > box.minX - 0.15 && nextPos.x < box.maxX + 0.15 &&
              nextPos.z > box.minZ - 0.15 && nextPos.z < box.maxZ + 0.15) {
            gr.vel.x *= -0.45;
            gr.vel.z *= -0.45;
            nextPos.copy(gr.mesh.position);
            break;
          }
        }
        gr.mesh.position.copy(nextPos);
        gr.mesh.rotation.x += dt * 7;
        gr.mesh.rotation.z += dt * 5;

        if (gr.fuse <= 0) {
          const blastPos = gr.mesh.position.clone();
          this.scene.remove(gr.mesh);
          this.activeGrenades.splice(i, 1);
          if (onGrenadeExplode) onGrenadeExplode(blastPos);
        }
      }

      return { inScope };
    }
  }

  window.BSZ.WEAPON_DEFS = WEAPON_DEFS;
  window.BSZ.VFXManager = VFXManager;
  window.BSZ.WeaponSystem = WeaponSystem;
})();
