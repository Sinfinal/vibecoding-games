/**
 * BLACKSITE: ZERO HOUR — Tactical Compound Level Builder & Physics World
 * Multi-zone 96x96m military industrial blacksite:
 *  - South Cargo Courtyard (containers, armored vehicle wreck, watchtower)
 *  - Central Turbine Hangar (trusses, volumetric lamps, walkable mezzanine & ramps)
 *  - West Comms & Server Bunker (illuminated server racks, CQB lanes, mainframe)
 *  - North Extraction Helipad (pulsing beacons, radar tower, sandbag defenses)
 */
(function () {
  window.BSZ = window.BSZ || {};

  class CompoundLevel {
    constructor(scene, mats) {
      this.scene = scene;
      this.mats = mats;
      this.colliders = [];       // { minX, maxX, minY, maxY, minZ, maxZ, isMetal }
      this.ramps = [];           // { minX, maxX, minZ, maxZ, axis, startCoord, endCoord, yStart, yEnd }
      this.shootables = [];      // Meshes for bullet hit raycast
      this.barrels = [];         // Destructible explosive barrels
      this.terminals = {};       // Interactive mission terminals (A, B)
      this.supplyCrates = [];    // Interactive ammo/armor crates
      this.minimapShapes = [];   // 2D footprints for radar
      this.beacons = [];         // Animated warning lights
      this.smokePuffs = [];      // Rising vehicle/explosion smoke
      this.dustPoints = null;    // Atmospheric floating dust motes
      this.radarDish = null;     // Rotating radar antenna
      this.coverNodes = [];      // Tactical AI cover & patrol waypoints
      this.spawnZones = {};      // Named enemy spawn points by zone
      this.raycaster = new THREE.Raycaster();

      this._buildLighting();
      this._buildGroundAndPerimeter();
      this._buildCourtyard();
      this._buildCentralHangar();
      this._buildServerBunker();
      this._buildHelipadAndRadar();
      this._buildInteractablesAndBarrels();
      this._buildAtmosphere();
      this._defineAINodes();
    }

    _buildLighting() {
      // Cool/warm military dusk hemisphere bounce
      const hemi = new THREE.HemisphereLight(0x9ab8d9, 0x2c2824, 0.72);
      hemi.position.set(0, 50, 0);
      this.scene.add(hemi);

      // Low golden-hour directional sun casting crisp shadows
      this.sunLight = new THREE.DirectionalLight(0xffd2a0, 1.55);
      this.sunLight.position.set(48, 36, -52);
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.width = 2048;
      this.sunLight.shadow.mapSize.height = 2048;
      this.sunLight.shadow.camera.near = 5;
      this.sunLight.shadow.camera.far = 160;
      const d = 56;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.bias = -0.0005;
      this.scene.add(this.sunLight);

      // Subtle cool rim fill from opposite side so shadowed sides stay legible
      const rim = new THREE.DirectionalLight(0x6c90bd, 0.45);
      rim.position.set(-40, 22, 40);
      this.scene.add(rim);

      // Atmospheric industrial haze matching sky horizon
      this.scene.fog = new THREE.FogExp2(0x232c36, 0.0082);
    }

    _addBox(x, y, z, w, h, d, mat, opts = {}) {
      const geo = new THREE.BoxGeometry(w, h, d);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      mesh.castShadow = opts.castShadow !== false;
      mesh.receiveShadow = opts.receiveShadow !== false;
      mesh.userData.materialType = opts.materialType || 'concrete';
      this.scene.add(mesh);

      if (opts.shootable !== false) {
        this.shootables.push(mesh);
      }
      if (opts.collide !== false) {
        this.colliders.push({
          minX: x - w / 2,
          maxX: x + w / 2,
          minY: y - h / 2,
          maxY: y + h / 2,
          minZ: z - d / 2,
          maxZ: z + d / 2,
          isMetal: opts.materialType === 'metal',
        });
      }
      if (opts.minimap) {
        this.minimapShapes.push({
          x: x - w / 2,
          z: z - d / 2,
          w,
          d,
          color: opts.minimap,
        });
      }
      return mesh;
    }

    _addRamp(cx, cz, width, length, yStart, yEnd, dir) {
      // dir: '+z' (climbs toward +z), '-z' (climbs toward -z), '+x', '-x'
      const rise = yEnd - yStart;
      const hyp = Math.hypot(length, rise);
      const slope = Math.atan2(rise, length);
      const thickness = 0.24;

      const geo = (dir === '+z' || dir === '-z')
        ? new THREE.BoxGeometry(width, thickness, hyp)
        : new THREE.BoxGeometry(hyp, thickness, width);

      const mesh = new THREE.Mesh(geo, this.mats.catwalk);
      mesh.position.set(cx, (yStart + yEnd) / 2 - thickness * 0.4, cz);
      if (dir === '-z') mesh.rotation.x = slope;
      else if (dir === '+z') mesh.rotation.x = -slope;
      else if (dir === '+x') mesh.rotation.z = slope;
      else if (dir === '-x') mesh.rotation.z = -slope;

      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.materialType = 'metal';
      this.scene.add(mesh);
      this.shootables.push(mesh);

      const minX = cx - (dir === '+z' || dir === '-z' ? width / 2 : length / 2);
      const maxX = cx + (dir === '+z' || dir === '-z' ? width / 2 : length / 2);
      const minZ = cz - (dir === '+z' || dir === '-z' ? length / 2 : width / 2);
      const maxZ = cz + (dir === '+z' || dir === '-z' ? length / 2 : width / 2);

      let axis, startCoord, endCoord;
      if (dir === '-z') { axis = 'z'; startCoord = maxZ; endCoord = minZ; }
      else if (dir === '+z') { axis = 'z'; startCoord = minZ; endCoord = maxZ; }
      else if (dir === '+x') { axis = 'x'; startCoord = minX; endCoord = maxX; }
      else { axis = 'x'; startCoord = maxX; endCoord = minX; }

      this.ramps.push({ minX, maxX, minZ, maxZ, axis, startCoord, endCoord, yStart, yEnd });
      this.minimapShapes.push({
        x: minX,
        z: minZ,
        w: maxX - minX,
        d: maxZ - minZ,
        color: 'rgba(120, 155, 185, 0.45)',
      });
    }

    _addContainer(x, y, z, rotY, variantIndex) {
      const w = rotY ? 2.6 : 6.2;
      const h = 2.8;
      const d = rotY ? 6.2 : 2.6;
      const mat = this.mats.containers[variantIndex % this.mats.containers.length];
      const mesh = this._addBox(x, y + h / 2, z, w, h, d, mat, {
        materialType: 'metal',
        minimap: variantIndex === 2 ? 'rgba(155,78,62,0.75)' : 'rgba(84,104,118,0.72)',
      });
      return mesh;
    }

    _addJerseyBarrier(x, z, rotY = false) {
      const w = rotY ? 0.7 : 3.2;
      const d = rotY ? 3.2 : 0.7;
      // Lower wide base + narrower top lip
      this._addBox(x, 0.52, z, w, 1.04, d, this.mats.concreteDark, {
        materialType: 'concrete',
        minimap: 'rgba(130,138,146,0.55)',
      });
      // Hazard stripe cap
      const cw = rotY ? 0.48 : 3.16;
      const cd = rotY ? 3.16 : 0.48;
      this._addBox(x, 1.12, z, cw, 0.16, cd, this.mats.hazard, {
        collide: false,
        shootable: false,
      });
    }

    _addSandbagWall(x, z, rotY = false) {
      const w = rotY ? 0.9 : 3.4;
      const d = rotY ? 3.4 : 0.9;
      this._addBox(x, 0.55, z, w, 1.1, d, this.mats.sandbag, {
        materialType: 'concrete',
        minimap: 'rgba(148,136,112,0.55)',
      });
      // Stacked upper lip bags for visual richness
      const bags = 4;
      for (let i = 0; i < bags; i++) {
        const off = -1.2 + i * 0.8;
        const bx = rotY ? x : x + off;
        const bz = rotY ? z + off : z;
        const bag = new THREE.Mesh(
          new THREE.BoxGeometry(rotY ? 0.72 : 0.74, 0.28, rotY ? 0.74 : 0.72),
          this.mats.sandbag
        );
        bag.position.set(bx, 1.16, bz);
        bag.rotation.y = (i % 2 === 0 ? 0.06 : -0.05);
        bag.castShadow = true;
        bag.receiveShadow = true;
        this.scene.add(bag);
      }
    }

    _addOverheadLamp(x, y, z, colorHex = 0xffc67c, intensity = 1.4, dist = 24, addCone = true) {
      // Fixture housing
      const housing = new THREE.Mesh(
        new THREE.BoxGeometry(1.4, 0.22, 0.65),
        this.mats.steelDark
      );
      housing.position.set(x, y, z);
      this.scene.add(housing);

      // Glowing bulb strip
      const bulb = new THREE.Mesh(
        new THREE.PlaneGeometry(1.25, 0.45),
        new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide })
      );
      bulb.position.set(x, y - 0.12, z);
      bulb.rotation.x = Math.PI / 2;
      this.scene.add(bulb);

      const pt = new THREE.PointLight(colorHex, intensity, dist, 1.6);
      pt.position.set(x, y - 0.5, z);
      this.scene.add(pt);

      // Subtle volumetric light cone
      if (addCone) {
        const coneH = Math.min(8.5, y - 0.4);
        const coneGeo = new THREE.ConeGeometry(coneH * 0.48, coneH, 16, 1, true);
        const coneMat = new THREE.MeshBasicMaterial({
          color: colorHex,
          transparent: true,
          opacity: 0.055,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const cone = new THREE.Mesh(coneGeo, coneMat);
        cone.position.set(x, y - 0.15 - coneH / 2, z);
        this.scene.add(cone);
      }
    }

    _addBeacon(x, y, z, colorHex = 0xff3b30, phase = 0) {
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.24, 0.25, 10),
        this.mats.steelDark
      );
      base.position.set(x, y, z);
      this.scene.add(base);

      const bulbMat = new THREE.MeshBasicMaterial({ color: colorHex });
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), bulbMat);
      bulb.position.set(x, y + 0.2, z);
      this.scene.add(bulb);

      const light = new THREE.PointLight(colorHex, 1.4, 12, 2);
      light.position.set(x, y + 0.35, z);
      this.scene.add(light);

      this.beacons.push({ bulbMat, light, baseColor: new THREE.Color(colorHex), phase });
    }

    _buildGroundAndPerimeter() {
      // Main compound asphalt/concrete ground (110x110m)
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(116, 116), this.mats.ground);
      ground.rotation.x = -Math.PI / 2;
      ground.receiveShadow = true;
      ground.userData.materialType = 'concrete';
      this.scene.add(ground);
      this.shootables.push(ground);

      // Distant surrounding silhouette hills / skyline blocks outside perimeter for depth
      const skylineMat = new THREE.MeshStandardMaterial({
        color: 0x1a222b,
        roughness: 0.95,
        metalness: 0.05,
      });
      const outBuildings = [
        [-75, 11, -68, 22, 22, 16], [0, 14, -84, 34, 28, 18], [72, 12, -70, 26, 24, 20],
        [-84, 9, 10, 18, 18, 36], [82, 13, 8, 20, 26, 32], [-64, 8, 76, 28, 16, 18],
        [54, 10, 80, 26, 20, 18],
      ];
      for (const [bx, by, bz, bw, bh, bd] of outBuildings) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), skylineMat);
        m.position.set(bx, by, bz);
        this.scene.add(m);
      }

      // Perimeter fortified concrete walls (x = +-48, z = +-48)
      const H = 7.5;
      const T = 1.6;
      this._addBox(0, H / 2, -48, 97.6, H, T, this.mats.concreteWall, { minimap: '#3a4654' });
      this._addBox(0, H / 2, 48, 97.6, H, T, this.mats.concreteWall, { minimap: '#3a4654' });
      this._addBox(-48, H / 2, 0, T, H, 96, this.mats.concreteWall, { minimap: '#3a4654' });
      this._addBox(48, H / 2, 0, T, H, 96, this.mats.concreteWall, { minimap: '#3a4654' });

      // Buttress pillars & tall perimeter floodlight poles
      for (let i = -36; i <= 36; i += 24) {
        this._addBox(i, H / 2, -46.8, 1.4, H + 0.6, 1.2, this.mats.steelDark, { collide: false });
        this._addBox(i, H / 2, 46.8, 1.4, H + 0.6, 1.2, this.mats.steelDark, { collide: false });
      }
      const towerCoords = [[-45, -45], [45, -45], [-45, 45], [45, 45]];
      for (const [tx, tz] of towerCoords) {
        this._addBox(tx, 5.5, tz, 3.6, 11, 3.6, this.mats.steelDark, { materialType: 'metal' });
        this._addBeacon(tx, 11.2, tz, 0xf0a526, Math.abs(tx + tz) * 0.1);
      }
    }

    _buildCourtyard() {
      // Tactical spawn cover barriers
      this._addJerseyBarrier(-3.6, 33.5, false);
      this._addJerseyBarrier(4.2, 33.5, false);
      this._addSandbagWall(0.3, 27.5, false);
      this._addJerseyBarrier(-11.5, 36.0, true);

      // Shipping container maze — structured into 3 tactical breach lanes
      this._addContainer(-22, 0, 26, false, 0);          // Olive container West
      this._addContainer(-22, 2.8, 26, false, 1);        // Stacked Navy container!
      this._addContainer(-8, 0, 20.5, false, 2);         // Rust container Center-West
      this._addContainer(11, 0, 24, true, 1);            // Navy vertical flank container
      this._addContainer(19, 0, 19, false, 3);           // Slate container East
      this._addContainer(19, 2.8, 19, false, 0);         // Stacked Olive on East!
      this._addContainer(34, 0, 14, true, 2);            // Far East Rust container

      // Additional tactical crates & low cover
      this._addBox(-1, 0.85, 19.2, 1.8, 1.7, 1.8, this.mats.crateGreen, { materialType: 'metal', minimap: 'rgba(90,115,85,0.65)' });
      this._addBox(5.5, 0.65, 22.5, 2.2, 1.3, 1.4, this.mats.crateGreen, { materialType: 'metal' });
      this._addJerseyBarrier(-17, 17, false);
      this._addJerseyBarrier(25, 29, true);

      // Disabled Smoking Armored Tactical Vehicle (MRAP) at (-14, 0, 31)
      this._buildArmoredVehicle(-14.5, 30.5);

      // East Courtyard Elevated Overwatch Platform & Walkable Ramp
      // Platform at x: 26..34, z: 24..30, top surface y = 3.6
      this._addBox(30, 3.4, 27, 8, 0.4, 6, this.mats.catwalk, { materialType: 'metal', minimap: 'rgba(100,135,165,0.55)' });
      // Support steel columns
      for (const px of [26.3, 33.7]) {
        for (const pz of [24.3, 29.7]) {
          this._addBox(px, 1.7, pz, 0.4, 3.4, 0.4, this.mats.steelDark, { materialType: 'metal' });
        }
      }
      // Waist-high ballistic parapet cover along north & west edges of platform
      this._addBox(30, 4.15, 24.15, 8, 1.1, 0.3, this.mats.steelBeam, { materialType: 'metal' });
      this._addBox(26.15, 4.15, 27, 0.3, 1.1, 6, this.mats.steelBeam, { materialType: 'metal' });
      // Walkable ramp climbing from South (z=38 -> z=30)
      this._addRamp(30, 34, 3.2, 8.0, 0.0, 3.6, '-z');

      // Courtyard floodlight pole
      this._addBox(-30, 5.5, 36, 0.5, 11, 0.5, this.mats.steelDark, { materialType: 'metal' });
      this._addOverheadLamp(-29, 10.8, 35.5, 0xffd194, 1.4, 32, false);
    }

    _buildArmoredVehicle(x, z) {
      // Main collision hull
      this._addBox(x, 1.25, z, 5.6, 2.1, 2.7, this.mats.containers[0], {
        materialType: 'metal',
        minimap: 'rgba(115,130,98,0.8)',
      });
      // Angled cab roof & turret mount (visual detail)
      const cab = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.85, 2.4), this.mats.steelBeam);
      cab.position.set(x - 0.5, 2.55, z);
      cab.castShadow = true;
      this.scene.add(cab);
      this.shootables.push(cab);

      const hood = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.45, 2.3), this.mats.steelDark);
      hood.position.set(x + 1.85, 2.1, z);
      hood.rotation.z = -0.14;
      hood.castShadow = true;
      this.scene.add(hood);

      // 4 heavy off-road wheels
      const wheelGeo = new THREE.CylinderGeometry(0.62, 0.62, 0.48, 16);
      const wheelMat = this.mats.gunPolymer;
      for (const wx of [-1.75, 1.75]) {
        for (const wz of [-1.35, 1.35]) {
          const w = new THREE.Mesh(wheelGeo, wheelMat);
          w.rotation.x = Math.PI / 2;
          w.position.set(x + wx, 0.62, z + wz);
          w.castShadow = true;
          this.scene.add(w);
        }
      }

      // Glowing engine fire ember + smoke emitter origin
      const fireLight = new THREE.PointLight(0xff6b24, 1.5, 11, 2);
      fireLight.position.set(x + 2.2, 2.4, z);
      this.scene.add(fireLight);
      this.vehicleSmokeOrigin = new THREE.Vector3(x + 2.1, 2.3, z);
      this.vehicleFireLight = fireLight;
    }

    _buildCentralHangar() {
      // Hangar footprint: x in [-24, 24], z in [-10, 14], height = 11.2m
      const H = 11.2;
      const T = 1.0;

      // Polished industrial hangar concrete floor slab
      const hFloor = new THREE.Mesh(new THREE.PlaneGeometry(48, 24), this.mats.hangarFloor);
      hFloor.rotation.x = -Math.PI / 2;
      hFloor.position.set(0, 0.02, 2);
      hFloor.receiveShadow = true;
      this.scene.add(hFloor);

      // South Hangar Wall (z = 14) with 14m wide central blast bay (x: -7..+7)
      this._addBox(-15.5, H / 2, 14, 17, H, T, this.mats.concreteWall, { minimap: '#4d5b6b' });
      this._addBox(15.5, H / 2, 14, 17, H, T, this.mats.concreteWall, { minimap: '#4d5b6b' });
      // Upper header above south blast door (height from y=5.4 to 11.2)
      this._addBox(0, 8.3, 14, 14, 5.8, T, this.mats.steelBeam, { materialType: 'metal' });
      // Hazard stripe lintel
      this._addBox(0, 5.55, 14.52, 14.2, 0.45, 0.1, this.mats.hazard, { collide: false, shootable: false });

      // Facility Sign above Hangar entrance
      const signTex = this.mats.createSignTexture('HANGAR B-04 // TURBINE HALL', 'AUTHORIZED TACTICAL ACCESS ONLY', '#f0a526');
      const signMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(8.2, 2.05),
        new THREE.MeshBasicMaterial({ map: signTex })
      );
      signMesh.position.set(0, 7.2, 14.56);
      this.scene.add(signMesh);

      // North Hangar Wall (z = -10) with 14m wide central exit to Helipad
      this._addBox(-15.5, H / 2, -10, 17, H, T, this.mats.concreteWall, { minimap: '#4d5b6b' });
      this._addBox(15.5, H / 2, -10, 17, H, T, this.mats.concreteWall, { minimap: '#4d5b6b' });
      this._addBox(0, 8.3, -10, 14, 5.8, T, this.mats.steelBeam, { materialType: 'metal' });
      this._addBox(0, 5.55, -10.52, 14.2, 0.45, 0.1, this.mats.hazard, { collide: false, shootable: false });

      // East Hangar Wall (x = 24) with 6m breach opening at z: -1..+5
      this._addBox(24, H / 2, 9.5, T, H, 9, this.mats.concreteWall, { minimap: '#4d5b6b' });
      this._addBox(24, H / 2, -5.5, T, H, 9, this.mats.concreteWall, { minimap: '#4d5b6b' });
      this._addBox(24, 7.8, 2, T, 6.8, 6, this.mats.steelBeam, { materialType: 'metal' });

      // West Hangar Wall (x = -24, shared with Server Bunker) with TWO 4.8m doorways (z = +5 and z = -5)
      this._addBox(-24, H / 2, 10.7, T, H, 6.6, this.mats.concreteWall, { minimap: '#4d5b6b' });
      this._addBox(-24, H / 2, 0.0, T, H, 5.2, this.mats.concreteWall, { minimap: '#4d5b6b' });
      this._addBox(-24, H / 2, -8.7, T, H, 2.6, this.mats.concreteWall, { minimap: '#4d5b6b' });
      // Doorway lintels (height from y = 3.8 to 11.2)
      this._addBox(-24, 7.5, 5.0, T, 7.4, 4.8, this.mats.concreteWall);
      this._addBox(-24, 7.5, -5.0, T, 7.4, 4.8, this.mats.concreteWall);

      // Hangar Roof & Steel Structural Trusses (skylight gap in middle lets natural sun rays in!)
      this._addBox(-14, H, 2, 20, 0.6, 25, this.mats.steelDark, { collide: false, materialType: 'metal' });
      this._addBox(14, H, 2, 20, 0.6, 25, this.mats.steelDark, { collide: false, materialType: 'metal' });
      for (let tz = -8; tz <= 12; tz += 5) {
        this._addBox(0, H - 0.55, tz, 48, 0.65, 0.45, this.mats.steelBeam, { collide: false, materialType: 'metal' });
      }

      // Interior Support Columns & Tactical Cover inside Hangar
      for (const px of [-10, 10]) {
        for (const pz of [-3, 7]) {
          this._addBox(px, H / 2, pz, 1.3, H, 1.3, this.mats.concreteDark, { minimap: '#697785' });
        }
      }
      // Central Turbine Generator Assembly (great centerpiece CQB cover!)
      this._addBox(0, 1.4, 2, 6.6, 2.8, 3.2, this.mats.steelBeam, { materialType: 'metal', minimap: 'rgba(110,126,142,0.85)' });
      const turbineCyl = new THREE.Mesh(
        new THREE.CylinderGeometry(1.15, 1.15, 5.4, 18),
        this.mats.containers[3]
      );
      turbineCyl.rotation.z = Math.PI / 2;
      turbineCyl.position.set(0, 3.25, 2);
      turbineCyl.castShadow = true;
      this.scene.add(turbineCyl);
      this.shootables.push(turbineCyl);

      // Interior Tactical Crates & Jersey Cover
      this._addJerseyBarrier(-5.5, 9.5, false);
      this._addJerseyBarrier(5.5, -4.5, false);
      this._addBox(-16, 1.0, 9.5, 2.6, 2.0, 2.2, this.mats.crateGreen, { materialType: 'metal' });
      this._addBox(16, 1.1, 8.5, 2.8, 2.2, 2.0, this.mats.crateGreen, { materialType: 'metal' });

      // ELEVATED MEZZANINE CATWALK (y = 4.2m) along North-East & North-West wings + North bridge!
      // North Mezzanine Deck: x: -22..+22, z: -9.4..-5.6, top at y = 4.2
      this._addBox(0, 4.02, -7.5, 44, 0.36, 3.8, this.mats.catwalk, { materialType: 'metal', minimap: 'rgba(110,150,185,0.45)' });
      // Ballistic knee-wall / railing along south side of mezzanine (leaves firing sightlines!)
      this._addBox(-12, 4.72, -5.7, 17, 1.05, 0.22, this.mats.steelBeam, { materialType: 'metal' });
      this._addBox(12, 4.72, -5.7, 17, 1.05, 0.22, this.mats.steelBeam, { materialType: 'metal' });
      // Center low rail so you can drop down or vault over
      this._addBox(0, 4.5, -5.7, 7, 0.6, 0.2, this.mats.hazard, { collide: false });

      // Two Walkable Steel Ramps leading up to Mezzanine (y = 0 -> 4.2)
      // East Ramp: at x = 20.8, climbing from z = 3.5 -> z = -5.6
      this._addRamp(20.8, -1.05, 3.0, 9.1, 0.0, 4.2, '-z');
      // West Ramp: at x = -20.8, climbing from z = 3.5 -> z = -5.6
      this._addRamp(-20.8, -1.05, 3.0, 9.1, 0.0, 4.2, '-z');

      // Industrial Overhead Hangar Lamps with Volumetric Light Cones!
      this._addOverheadLamp(-12, 10.2, 2, 0xffc67c, 1.6, 26, true);
      this._addOverheadLamp(0, 10.2, 2, 0xffe0b2, 1.8, 28, true);
      this._addOverheadLamp(12, 10.2, 2, 0xffc67c, 1.6, 26, true);
      this._addOverheadLamp(0, 10.2, -7.2, 0x8ad0ff, 1.2, 20, false);

      // Amber warning beacons flanking blast doors
      this._addBeacon(-7.6, 5.2, 14.5, 0xf0a526, 0.0);
      this._addBeacon(7.6, 5.2, 14.5, 0xf0a526, Math.PI);
    }

    _buildServerBunker() {
      // West Server & Comms Bunker: x in [-44, -24], z in [-26, 10], ceiling height = 5.4m
      const H = 5.4;
      const T = 0.9;

      // Bunker floor
      const bFloor = new THREE.Mesh(new THREE.PlaneGeometry(20, 36), this.mats.hangarFloor);
      bFloor.rotation.x = -Math.PI / 2;
      bFloor.position.set(-34, 0.025, -8);
      bFloor.receiveShadow = true;
      this.scene.add(bFloor);

      // West outer bunker wall (x = -44)
      this._addBox(-44, H / 2, -8, T, H, 36, this.mats.concreteWall, { minimap: '#465463' });
      // South bunker wall (z = 10) with tactical flank doorway from courtyard at x: -36..-31
      this._addBox(-40, H / 2, 10, 8, H, T, this.mats.concreteWall, { minimap: '#465463' });
      this._addBox(-27.5, H / 2, 10, 7, H, T, this.mats.concreteWall, { minimap: '#465463' });
      this._addBox(-33.5, 4.4, 10, 5, 2.0, T, this.mats.concreteWall);

      // North bunker wall (z = -26) with wide exit toward Helipad at x: -37..-31
      this._addBox(-40.5, H / 2, -26, 7, H, T, this.mats.concreteWall, { minimap: '#465463' });
      this._addBox(-27.5, H / 2, -26, 7, H, T, this.mats.concreteWall, { minimap: '#465463' });
      this._addBox(-34, 4.4, -26, 6, 2.0, T, this.mats.concreteWall);

      // East bunker wall north of hangar (x = -24, z = -26..-10)
      this._addBox(-24, H / 2, -18, T, H, 16, this.mats.concreteWall, { minimap: '#4d5b6b' });

      // Bunker concrete ceiling slab
      this._addBox(-34, H, -8, 21, 0.6, 37, this.mats.concreteDark, { collide: false });

      // Bunker Sign above Courtyard entry
      const bSign = this.mats.createSignTexture('SECTOR C // SERVER BUNKER', 'ENCRYPTED DATA CORE', '#4da8da');
      const bSignMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(5.6, 1.4),
        new THREE.MeshBasicMaterial({ map: bSign })
      );
      bSignMesh.position.set(-33.5, 4.2, 10.52);
      this.scene.add(bSignMesh);

      // Rows of Illuminated Server Racks (creates awesome CQB cover aisles!)
      const rackPositions = [
        [-39, 3], [-39, -2], [-39, -14], [-39, -19],
        [-29, 3], [-29, -15], [-29, -20],
      ];
      for (const [rx, rz] of rackPositions) {
        this._addBox(rx, 1.5, rz, 1.3, 3.0, 2.8, this.mats.serverRack, {
          materialType: 'metal',
          minimap: 'rgba(60,150,200,0.72)',
        });
      }

      // Cool cyber-tactical overhead interior lights
      this._addOverheadLamp(-34, 5.0, 2, 0x7dd3fc, 1.4, 18, false);
      this._addOverheadLamp(-34, 5.0, -10, 0x38bdf8, 1.6, 20, true);
      this._addOverheadLamp(-34, 5.0, -20, 0xf0a526, 1.2, 18, false);
    }

    _buildHelipadAndRadar() {
      // Painted Asphalt Helipad at (6, 0.03, -30), 18x18m
      const pad = new THREE.Mesh(new THREE.PlaneGeometry(18, 18), this.mats.helipad);
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(6, 0.035, -30);
      pad.receiveShadow = true;
      this.scene.add(pad);
      this.minimapShapes.push({
        x: -3,
        z: -39,
        w: 18,
        d: 18,
        color: 'rgba(240,165,38,0.22)',
      });

      // 4 Pulsing Perimeter Extraction Beacons around Helipad corners
      const padCorners = [[-3, -21], [15, -21], [-3, -39], [15, -39]];
      padCorners.forEach(([bx, bz], idx) => {
        this._addBeacon(bx, 0.14, bz, idx % 2 === 0 ? 0xff3b30 : 0xf0a526, idx * 1.4);
      });

      // Sandbag defensive emplacements & shipping containers around Helipad
      this._addSandbagWall(6, -18.5, false);
      this._addSandbagWall(-6.5, -28, true);
      this._addSandbagWall(18.5, -26, true);
      this._addContainer(-12, 0, -34, false, 1);
      this._addContainer(24, 0, -20, false, 0);
      this._addContainer(26, 0, -35, true, 3);
      this._addJerseyBarrier(-16, -21, false);
      this._addJerseyBarrier(19, -15, false);

      // Rotating Tactical Radar Dish Tower at (36, 0, -38)
      this._addBox(36, 5.0, -38, 4.4, 10.0, 4.4, this.mats.concreteDark, { minimap: '#556575' });
      this._addBox(36, 10.5, -38, 5.2, 1.0, 5.2, this.mats.steelDark, { collide: false });

      const dishGroup = new THREE.Group();
      dishGroup.position.set(36, 12.2, -38);
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 2.4, 10), this.mats.steelBeam);
      dishGroup.add(mast);
      const wing = new THREE.Mesh(new THREE.BoxGeometry(6.8, 1.35, 0.35), this.mats.steelBeam);
      wing.position.y = 1.25;
      dishGroup.add(wing);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(6.9, 0.18, 0.42), this.mats.hazard);
      trim.position.y = 1.9;
      dishGroup.add(trim);
      this.scene.add(dishGroup);
      this.radarDish = dishGroup;
      this._addBeacon(36, 14.3, -38, 0xff3b30, 0.5);

      // Floodlight near Helipad
      this._addBox(-20, 5.5, -42, 0.5, 11, 0.5, this.mats.steelDark, { materialType: 'metal' });
      this._addOverheadLamp(-19, 10.8, -41, 0xffd194, 1.4, 34, false);
    }

    _createTerminal(id, x, z, label, colorHex) {
      const group = new THREE.Group();
      group.position.set(x, 0, z);

      // Base tactical console chassis
      this._addBox(x, 0.65, z, 1.8, 1.3, 1.1, this.mats.steelDark, { materialType: 'metal' });

      // Tilted glowing monitor screen
      const scrMat = new THREE.MeshBasicMaterial({ color: colorHex });
      const screen = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.85, 0.12), scrMat);
      screen.position.set(0, 1.65, 0);
      screen.rotation.x = -0.25;
      group.add(screen);

      // Overhead beacon glow
      const pt = new THREE.PointLight(colorHex, 1.5, 9, 2);
      pt.position.set(0, 2.2, 0.4);
      group.add(pt);

      this.scene.add(group);
      this.terminals[id] = {
        id,
        label,
        position: new THREE.Vector3(x, 1.4, z),
        screenMat: scrMat,
        light: pt,
        completed: false,
      };
    }

    _createSupplyCrate(x, z) {
      const group = new THREE.Group();
      group.position.set(x, 0, z);
      this._addBox(x, 0.45, z, 1.6, 0.9, 1.0, this.mats.crateGreen, {
        materialType: 'metal',
        minimap: 'rgba(72,210,130,0.85)',
      });
      // Glowing green resupply strip
      const stripMat = new THREE.MeshBasicMaterial({ color: 0x22e58b });
      const strip = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.12, 1.04), stripMat);
      strip.position.set(0, 0.88, 0);
      group.add(strip);
      this.scene.add(group);

      this.supplyCrates.push({
        position: new THREE.Vector3(x, 0.9, z),
        stripMat,
        cooldown: 0,
      });
    }

    _createExplosiveBarrel(x, z) {
      const group = new THREE.Group();
      group.position.set(x, 0, z);

      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.42, 1.32, 16),
        this.mats.barrelRed
      );
      body.position.y = 0.66;
      body.castShadow = true;
      body.receiveShadow = true;

      // Yellow hazard band around middle
      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(0.43, 0.43, 0.24, 16),
        this.mats.hazard
      );
      band.position.y = 0.72;
      group.add(body, band);

      this.scene.add(group);

      const barrel = {
        group,
        mesh: body,
        position: new THREE.Vector3(x, 0.66, z),
        hp: 45,
        exploded: false,
        collider: {
          minX: x - 0.45, maxX: x + 0.45,
          minY: 0, maxY: 1.35,
          minZ: z - 0.45, maxZ: z + 0.45,
          isMetal: true,
        },
      };
      body.userData.materialType = 'barrel';
      body.userData.barrelRef = barrel;
      this.shootables.push(body);
      this.colliders.push(barrel.collider);
      this.barrels.push(barrel);
    }

    _buildInteractablesAndBarrels() {
      // Mission Terminals
      this._createTerminal('A', -15.5, 2.0, '终端机 A · 机库战术节点', 0xf0a526);
      this._createTerminal('B', -34.0, -10.0, '服务器主核 B · 解密终端', 0x38bdf8);

      // Tactical Ammo & Armor Supply Crates
      this._createSupplyCrate(11.5, 32.5);
      this._createSupplyCrate(15.5, 2.5);
      this._createSupplyCrate(-8.5, -24.5);

      // 10 Destructible Explosive Fuel Barrels placed at tactical chokepoints
      const barrelCoords = [
        [-4.5, 22.5], [14.5, 20.5], [-16.5, 21.5],
        [-7.5, 6.0], [7.8, 5.2], [-6.5, -3.2], [11.5, -1.5],
        [-31.5, -5.0], [1.5, -22.5], [13.5, -27.5],
      ];
      for (const [bx, bz] of barrelCoords) {
        this._createExplosiveBarrel(bx, bz);
      }
    }

    _buildAtmosphere() {
      // Floating industrial dust particles across the compound
      const count = 420;
      const pos = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        pos[i * 3] = (Math.random() - 0.5) * 90;
        pos[i * 3 + 1] = 0.6 + Math.random() * 11;
        pos[i * 3 + 2] = (Math.random() - 0.5) * 90;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const mat = new THREE.PointsMaterial({
        color: 0xd8cdb8,
        size: 0.14,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      });
      this.dustPoints = new THREE.Points(geo, mat);
      this.scene.add(this.dustPoints);

      // Rising smoke pool above disabled armored vehicle
      for (let i = 0; i < 14; i++) {
        const sm = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: this.mats.textures.smoke,
            color: 0x3a3e44,
            transparent: true,
            opacity: 0.4,
            depthWrite: false,
          })
        );
        const age = Math.random();
        sm.userData = { age, speed: 0.22 + Math.random() * 0.14, driftX: (Math.random() - 0.3) * 0.6 };
        this.scene.add(sm);
        this.smokePuffs.push(sm);
      }
    }

    _defineAINodes() {
      this.spawnZones = {
        courtyard: [
          new THREE.Vector3(-18, 0, 18), new THREE.Vector3(-3, 0, 17),
          new THREE.Vector3(14, 0, 17), new THREE.Vector3(28, 0, 19),
          new THREE.Vector3(30, 3.6, 26.5), // Watchtower sniper!
        ],
        hangar: [
          new THREE.Vector3(-16, 0, 7), new THREE.Vector3(-5, 0, 4),
          new THREE.Vector3(6, 0, 6), new THREE.Vector3(16, 0, -1),
          new THREE.Vector3(-14, 0, -3), new THREE.Vector3(12, 4.2, -7.2), // Mezzanine sniper!
          new THREE.Vector3(-12, 4.2, -7.2), // Mezzanine sniper!
        ],
        bunker: [
          new THREE.Vector3(-34, 0, 5), new THREE.Vector3(-35, 0, -4),
          new THREE.Vector3(-33, 0, -17), new THREE.Vector3(-27, 0, -10),
          new THREE.Vector3(-40, 0, -9),
        ],
        helipad: [
          new THREE.Vector3(6, 0, -30), new THREE.Vector3(-6, 0, -22),
          new THREE.Vector3(18, 0, -24), new THREE.Vector3(-14, 0, -38),
          new THREE.Vector3(20, 0, -38), new THREE.Vector3(6, 0, -42),
          new THREE.Vector3(12, 4.2, -7.2),
        ],
      };

      this.coverNodes = [
        new THREE.Vector3(-14, 0, 22), new THREE.Vector3(4, 0, 21), new THREE.Vector3(16, 0, 22),
        new THREE.Vector3(-14, 0, 8), new THREE.Vector3(-4, 0, 8), new THREE.Vector3(7, 0, 7),
        new THREE.Vector3(15, 0, 6), new THREE.Vector3(-13, 0, -2), new THREE.Vector3(6, 0, -3),
        new THREE.Vector3(-33, 0, 3), new THREE.Vector3(-35, 0, -8), new THREE.Vector3(-34, 0, -19),
        new THREE.Vector3(-5, 0, -23), new THREE.Vector3(6, 0, -20), new THREE.Vector3(17, 0, -22),
        new THREE.Vector3(2, 0, -34), new THREE.Vector3(14, 0, -36),
      ];
    }

    resetBarrelsAndInteractables() {
      // Restore barrels on match restart
      for (const b of this.barrels) {
        if (b.exploded) {
          b.exploded = false;
          b.hp = 45;
          b.group.visible = true;
          if (!this.shootables.includes(b.mesh)) this.shootables.push(b.mesh);
          if (!this.colliders.includes(b.collider)) this.colliders.push(b.collider);
        } else {
          b.hp = 45;
        }
      }
      for (const c of this.supplyCrates) {
        c.cooldown = 0;
        c.stripMat.color.setHex(0x22e58b);
      }
      for (const key of Object.keys(this.terminals)) {
        this.terminals[key].completed = false;
        this.terminals[key].started = false;
        this.terminals[key].screenMat.color.setHex(key === 'A' ? 0xf0a526 : 0x38bdf8);
      }
    }

    damageBarrel(barrel, dmg, onExplode) {
      if (!barrel || barrel.exploded) return;
      barrel.hp -= dmg;
      if (barrel.hp <= 0) {
        barrel.exploded = true;
        barrel.group.visible = false;
        const si = this.shootables.indexOf(barrel.mesh);
        if (si !== -1) this.shootables.splice(si, 1);
        const ci = this.colliders.indexOf(barrel.collider);
        if (ci !== -1) this.colliders.splice(ci, 1);
        if (onExplode) onExplode(barrel.position.clone());
      }
    }

    /**
     * Smooth AABB + Ramp FPS Player Movement & Collision Resolver
     * Returns { isGrounded, isOnMetal, groundY }
     */
    resolvePlayerPhysics(pos, vel, radius, height, dt) {
      // Horizontal movement with X/Z separation for buttery wall-sliding
      const stepHeight = 0.55;

      // 1. Move X
      pos.x += vel.x * dt;
      pos.x = Math.max(-46.4, Math.min(46.4, pos.x));
      for (let i = 0; i < this.colliders.length; i++) {
        const c = this.colliders[i];
        if (pos.y + height <= c.minY + 0.05 || pos.y >= c.maxY - stepHeight) continue;
        if (pos.z + radius > c.minZ && pos.z - radius < c.maxZ) {
          if (pos.x + radius > c.minX && pos.x - radius < c.maxX) {
            if (vel.x > 0) pos.x = c.minX - radius;
            else if (vel.x < 0) pos.x = c.maxX + radius;
            else {
              const dL = Math.abs(pos.x - c.minX);
              const dR = Math.abs(c.maxX - pos.x);
              pos.x = dL < dR ? c.minX - radius : c.maxX + radius;
            }
            vel.x = 0;
          }
        }
      }

      // 2. Move Z
      pos.z += vel.z * dt;
      pos.z = Math.max(-46.4, Math.min(46.4, pos.z));
      for (let i = 0; i < this.colliders.length; i++) {
        const c = this.colliders[i];
        if (pos.y + height <= c.minY + 0.05 || pos.y >= c.maxY - stepHeight) continue;
        if (pos.x + radius > c.minX && pos.x - radius < c.maxX) {
          if (pos.z + radius > c.minZ && pos.z - radius < c.maxZ) {
            if (vel.z > 0) pos.z = c.minZ - radius;
            else if (vel.z < 0) pos.z = c.maxZ + radius;
            else {
              const dF = Math.abs(pos.z - c.minZ);
              const dB = Math.abs(c.maxZ - pos.z);
              pos.z = dF < dB ? c.minZ - radius : c.maxZ + radius;
            }
            vel.z = 0;
          }
        }
      }

      // 3. Determine highest walkable floor beneath feet (ground + ramps + elevated decks)
      let floorY = 0;
      let isOnMetal = false;

      // Check ramps
      for (let i = 0; i < this.ramps.length; i++) {
        const r = this.ramps[i];
        if (pos.x >= r.minX - 0.15 && pos.x <= r.maxX + 0.15 && pos.z >= r.minZ - 0.15 && pos.z <= r.maxZ + 0.15) {
          const coord = r.axis === 'z' ? pos.z : pos.x;
          const t = Math.max(0, Math.min(1, (coord - r.startCoord) / (r.endCoord - r.startCoord)));
          const ry = r.yStart + (r.yEnd - r.yStart) * t;
          if (ry <= pos.y + 0.85 && ry > floorY) {
            floorY = ry;
            isOnMetal = true;
          }
        }
      }

      // Check flat platform/box tops (mezzanine, containers, watchtower)
      for (let i = 0; i < this.colliders.length; i++) {
        const c = this.colliders[i];
        if (pos.x + radius * 0.8 > c.minX && pos.x - radius * 0.8 < c.maxX &&
            pos.z + radius * 0.8 > c.minZ && pos.z - radius * 0.8 < c.maxZ) {
          if (c.maxY <= pos.y + stepHeight + 0.12 && c.maxY > floorY) {
            floorY = c.maxY;
            isOnMetal = c.isMetal;
          }
        }
      }

      // 4. Vertical velocity + gravity + ceiling check
      pos.y += vel.y * dt;

      // Ceiling collision
      if (vel.y > 0) {
        for (let i = 0; i < this.colliders.length; i++) {
          const c = this.colliders[i];
          if (pos.x + radius * 0.7 > c.minX && pos.x - radius * 0.7 < c.maxX &&
              pos.z + radius * 0.7 > c.minZ && pos.z - radius * 0.7 < c.maxZ) {
            if (pos.y + height > c.minY && pos.y < c.minY) {
              pos.y = c.minY - height;
              vel.y = 0;
            }
          }
        }
      }

      let isGrounded = false;
      if (pos.y <= floorY + 0.02 && vel.y <= 0.1) {
        pos.y = floorY;
        vel.y = 0;
        isGrounded = true;
      }

      return { isGrounded, isOnMetal, groundY: floorY };
    }

    hasLineOfSight(from, to) {
      const dir = new THREE.Vector3().subVectors(to, from);
      const dist = dir.length();
      if (dist < 0.05) return true;
      dir.divideScalar(dist);
      this.raycaster.set(from, dir);
      this.raycaster.near = 0.05;
      this.raycaster.far = dist - 0.15;
      const hits = this.raycaster.intersectObjects(this.shootables, false);
      return hits.length === 0;
    }

    update(dt, time) {
      // Rotate radar dish smoothly
      if (this.radarDish) {
        this.radarDish.rotation.y += dt * 0.65;
      }

      // Pulse warning beacons
      for (let i = 0; i < this.beacons.length; i++) {
        const b = this.beacons[i];
        const pulse = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(time * 3.4 + b.phase), 2);
        b.light.intensity = pulse * 1.65;
        b.bulbMat.color.copy(b.baseColor).multiplyScalar(0.4 + pulse * 0.9);
      }

      // Animate disabled armored vehicle fire & rising smoke
      if (this.vehicleFireLight) {
        this.vehicleFireLight.intensity = 1.2 + Math.sin(time * 19) * 0.35 + Math.cos(time * 11) * 0.25;
      }
      if (this.vehicleSmokeOrigin) {
        for (let i = 0; i < this.smokePuffs.length; i++) {
          const sm = this.smokePuffs[i];
          sm.userData.age += dt * sm.userData.speed;
          if (sm.userData.age > 1) sm.userData.age -= 1;
          const a = sm.userData.age;
          sm.position.set(
            this.vehicleSmokeOrigin.x + a * sm.userData.driftX * 3.5 + Math.sin(time + i) * 0.25,
            this.vehicleSmokeOrigin.y + a * 7.5,
            this.vehicleSmokeOrigin.z + a * 1.4
          );
          const scale = 1.2 + a * 3.8;
          sm.scale.set(scale, scale, 1);
          sm.material.opacity = Math.sin(a * Math.PI) * 0.42;
        }
      }

      // Gentle ambient dust drift
      if (this.dustPoints) {
        this.dustPoints.rotation.y = Math.sin(time * 0.04) * 0.08;
      }

      // Supply crate cooldown recovery
      for (let i = 0; i < this.supplyCrates.length; i++) {
        const c = this.supplyCrates[i];
        if (c.cooldown > 0) {
          c.cooldown = Math.max(0, c.cooldown - dt);
          if (c.cooldown === 0) c.stripMat.color.setHex(0x22e58b);
        }
      }
    }
  }

  window.BSZ.CompoundLevel = CompoundLevel;
})();
