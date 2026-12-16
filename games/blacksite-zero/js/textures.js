/**
 * BLACKSITE: ZERO HOUR — Procedural PBR Texture & Environment Engine
 * Generates crisp CanvasTexture sets (albedo, bump, roughness) and a PMREM IBL
 * environment map so every metallic & weathered surface catches realistic light.
 */
(function () {
  window.BSZ = window.BSZ || {};

  function setColorSpace(tex) {
    if ('colorSpace' in tex && THREE.SRGBColorSpace) {
      tex.colorSpace = THREE.SRGBColorSpace;
    } else if (THREE.sRGBEncoding !== undefined) {
      tex.encoding = THREE.sRGBEncoding;
    }
    return tex;
  }

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  // Deterministic pseudo-random for crisp repeatable procedural detail
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function configureRepeat(tex, rx, ry, isColor) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(rx, ry);
    tex.anisotropy = 8;
    if (isColor) setColorSpace(tex);
    tex.needsUpdate = true;
    return tex;
  }

  // 1. Weathered Industrial Concrete (Ground / Hangar Floor)
  function createConcreteFloorSet(seed = 101) {
    const size = 512;
    const rng = mulberry32(seed);
    const diff = makeCanvas(size, size);
    const bump = makeCanvas(size, size);
    const rough = makeCanvas(size, size);

    const dCtx = diff.getContext('2d');
    const bCtx = bump.getContext('2d');
    const rCtx = rough.getContext('2d');

    // Base weathered concrete tone
    dCtx.fillStyle = '#484d52';
    dCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#c8c8c8';
    rCtx.fillRect(0, 0, size, size);

    // Subtle concrete aggregate & oil/water stains
    for (let i = 0; i < 6500; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const r = 1 + rng() * 3.5;
      const v = Math.floor(58 + rng() * 38);
      dCtx.fillStyle = `rgba(${v},${v + 2},${v + 4},0.22)`;
      dCtx.fillRect(x, y, r, r);

      const bv = Math.floor(95 + rng() * 65);
      bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.35)`;
      bCtx.fillRect(x, y, r, r);
    }

    // Damp patches / tire smudges (lower roughness = subtle specular sheen!)
    for (let i = 0; i < 18; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const rad = 28 + rng() * 75;
      const g = dCtx.createRadialGradient(x, y, 4, x, y, rad);
      g.addColorStop(0, 'rgba(26,30,34,0.30)');
      g.addColorStop(1, 'rgba(26,30,34,0)');
      dCtx.fillStyle = g;
      dCtx.fillRect(x - rad, y - rad, rad * 2, rad * 2);

      const rg = rCtx.createRadialGradient(x, y, 4, x, y, rad);
      rg.addColorStop(0, 'rgba(70,70,70,0.65)');
      rg.addColorStop(1, 'rgba(200,200,200,0)');
      rCtx.fillStyle = rg;
      rCtx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }

    // Expansion joint slabs (2x2 slabs per tile)
    dCtx.strokeStyle = 'rgba(22,25,28,0.75)';
    dCtx.lineWidth = 3;
    bCtx.strokeStyle = '#1f1f1f';
    bCtx.lineWidth = 4;
    rCtx.strokeStyle = '#ffffff';
    rCtx.lineWidth = 4;

    const coords = [0, size / 2];
    for (const c of coords) {
      dCtx.beginPath(); dCtx.moveTo(c, 0); dCtx.lineTo(c, size); dCtx.stroke();
      dCtx.beginPath(); dCtx.moveTo(0, c); dCtx.lineTo(size, c); dCtx.stroke();
      bCtx.beginPath(); bCtx.moveTo(c, 0); bCtx.lineTo(c, size); bCtx.stroke();
      bCtx.beginPath(); bCtx.moveTo(0, c); bCtx.lineTo(size, c); bCtx.stroke();
      rCtx.beginPath(); rCtx.moveTo(c, 0); rCtx.lineTo(c, size); rCtx.stroke();
      rCtx.beginPath(); rCtx.moveTo(0, c); rCtx.lineTo(size, c); rCtx.stroke();
    }

    // Hairline cracks
    dCtx.strokeStyle = 'rgba(28,30,33,0.45)';
    dCtx.lineWidth = 1.2;
    bCtx.strokeStyle = '#333333';
    bCtx.lineWidth = 1.5;
    for (let i = 0; i < 6; i++) {
      let cx = rng() * size;
      let cy = rng() * size;
      dCtx.beginPath(); dCtx.moveTo(cx, cy);
      bCtx.beginPath(); bCtx.moveTo(cx, cy);
      for (let s = 0; s < 8; s++) {
        cx += (rng() - 0.5) * 35;
        cy += (rng() - 0.5) * 35;
        dCtx.lineTo(cx, cy);
        bCtx.lineTo(cx, cy);
      }
      dCtx.stroke();
      bCtx.stroke();
    }

    return {
      map: configureRepeat(new THREE.CanvasTexture(diff), 1, 1, true),
      bumpMap: configureRepeat(new THREE.CanvasTexture(bump), 1, 1, false),
      roughnessMap: configureRepeat(new THREE.CanvasTexture(rough), 1, 1, false),
    };
  }

  // 2. Reinforced Formwork Concrete Wall (with bolt holes & weathered grime)
  function createConcreteWallSet(seed = 202) {
    const size = 512;
    const rng = mulberry32(seed);
    const diff = makeCanvas(size, size);
    const bump = makeCanvas(size, size);
    const dCtx = diff.getContext('2d');
    const bCtx = bump.getContext('2d');

    dCtx.fillStyle = '#60666d';
    dCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#888888';
    bCtx.fillRect(0, 0, size, size);

    // Subtle vertical rain streaks
    for (let i = 0; i < 160; i++) {
      const x = rng() * size;
      const w = 1 + rng() * 5;
      const h = 80 + rng() * 340;
      const dark = rng() > 0.35;
      dCtx.fillStyle = dark ? 'rgba(28,32,36,0.14)' : 'rgba(135,142,148,0.09)';
      dCtx.fillRect(x, 0, w, h);
    }

    // Concrete grain
    for (let i = 0; i < 5000; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const v = Math.floor(72 + rng() * 44);
      dCtx.fillStyle = `rgba(${v},${v + 2},${v + 5},0.18)`;
      dCtx.fillRect(x, y, 2, 2);
      const bv = Math.floor(100 + rng() * 55);
      bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.35)`;
      bCtx.fillRect(x, y, 2, 2);
    }

    // Panel seam lines + formwork tie holes
    const panelsY = 4;
    const panelH = size / panelsY;
    for (let p = 0; p < panelsY; p++) {
      const y = p * panelH;
      dCtx.fillStyle = 'rgba(25,28,32,0.55)';
      dCtx.fillRect(0, y, size, 3);
      bCtx.fillStyle = '#262626';
      bCtx.fillRect(0, y, size, 4);

      // Tie bolt holes
      for (let bx = 64; bx < size; bx += 128) {
        dCtx.fillStyle = '#25292e';
        dCtx.beginPath(); dCtx.arc(bx, y + panelH * 0.5, 5, 0, Math.PI * 2); dCtx.fill();
        dCtx.strokeStyle = 'rgba(140,148,155,0.28)';
        dCtx.lineWidth = 1.5;
        dCtx.stroke();

        bCtx.fillStyle = '#181818';
        bCtx.beginPath(); bCtx.arc(bx, y + panelH * 0.5, 6, 0, Math.PI * 2); bCtx.fill();
      }
    }

    // Bottom grime gradient
    const grime = dCtx.createLinearGradient(0, size * 0.65, 0, size);
    grime.addColorStop(0, 'rgba(25,28,26,0)');
    grime.addColorStop(1, 'rgba(22,24,22,0.48)');
    dCtx.fillStyle = grime;
    dCtx.fillRect(0, size * 0.65, size, size * 0.35);

    return {
      map: configureRepeat(new THREE.CanvasTexture(diff), 1, 1, true),
      bumpMap: configureRepeat(new THREE.CanvasTexture(bump), 1, 1, false),
    };
  }

  // 3. Corrugated Military Shipping Container (color variants + stencil text)
  function createContainerSet(baseHex, accentHex, stencilText, seed = 303) {
    const size = 512;
    const rng = mulberry32(seed);
    const diff = makeCanvas(size, size);
    const bump = makeCanvas(size, size);
    const rough = makeCanvas(size, size);
    const dCtx = diff.getContext('2d');
    const bCtx = bump.getContext('2d');
    const rCtx = rough.getContext('2d');

    dCtx.fillStyle = baseHex;
    dCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#8a8a8a';
    rCtx.fillRect(0, 0, size, size);

    // Corrugated vertical ribs
    const ribs = 24;
    const ribW = size / ribs;
    for (let i = 0; i < ribs; i++) {
      const x = i * ribW;
      const g = dCtx.createLinearGradient(x, 0, x + ribW, 0);
      g.addColorStop(0.0, 'rgba(0,0,0,0.34)');
      g.addColorStop(0.22, 'rgba(255,255,255,0.12)');
      g.addColorStop(0.55, 'rgba(255,255,255,0.04)');
      g.addColorStop(0.85, 'rgba(0,0,0,0.28)');
      g.addColorStop(1.0, 'rgba(0,0,0,0.34)');
      dCtx.fillStyle = g;
      dCtx.fillRect(x, 28, ribW, size - 56);

      const bg = bCtx.createLinearGradient(x, 0, x + ribW, 0);
      bg.addColorStop(0.0, '#2a2a2a');
      bg.addColorStop(0.25, '#e8e8e8');
      bg.addColorStop(0.7, '#d8d8d8');
      bg.addColorStop(1.0, '#2a2a2a');
      bCtx.fillStyle = bg;
      bCtx.fillRect(x, 28, ribW, size - 56);
    }

    // Top & bottom heavy structural frame beams
    dCtx.fillStyle = 'rgba(0,0,0,0.28)';
    dCtx.fillRect(0, 0, size, 28);
    dCtx.fillRect(0, size - 28, size, 28);
    dCtx.fillStyle = accentHex;
    dCtx.fillRect(0, 26, size, 6);
    bCtx.fillStyle = '#f2f2f2';
    bCtx.fillRect(0, 0, size, 26);
    bCtx.fillRect(0, size - 26, size, 26);

    // Weathering scratches & rust edges
    for (let i = 0; i < 420; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const w = 2 + rng() * 14;
      const h = 1 + rng() * 3;
      const isRust = rng() > 0.55;
      dCtx.fillStyle = isRust ? 'rgba(98,48,24,0.32)' : 'rgba(185,192,198,0.18)';
      dCtx.fillRect(x, y, w, h);
      rCtx.fillStyle = isRust ? '#e8e8e8' : '#3a3a3a';
      rCtx.fillRect(x, y, w, h);
    }

    // Military stencil code
    dCtx.save();
    dCtx.fillStyle = 'rgba(235,238,240,0.72)';
    dCtx.font = 'bold 42px Consolas, monospace';
    dCtx.fillText(stencilText, 38, 128);
    dCtx.font = 'bold 18px Consolas, monospace';
    dCtx.fillStyle = 'rgba(235,238,240,0.52)';
    dCtx.fillText('BLACKSITE LOGISTICS // CLASS-IV', 40, 158);
    dCtx.strokeStyle = 'rgba(235,238,240,0.42)';
    dCtx.lineWidth = 3;
    dCtx.strokeRect(32, 82, 340, 92);
    dCtx.restore();

    return {
      map: setColorSpace(new THREE.CanvasTexture(diff)),
      bumpMap: new THREE.CanvasTexture(bump),
      roughnessMap: new THREE.CanvasTexture(rough),
    };
  }

  // 4. Industrial Diamond-Plate Catwalk Steel
  function createMetalPlateSet() {
    const size = 256;
    const diff = makeCanvas(size, size);
    const bump = makeCanvas(size, size);
    const dCtx = diff.getContext('2d');
    const bCtx = bump.getContext('2d');

    dCtx.fillStyle = '#383f47';
    dCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#555555';
    bCtx.fillRect(0, 0, size, size);

    // Diamond treads
    const step = 32;
    for (let y = 0; y < size; y += step) {
      for (let x = 0; x < size; x += step) {
        const alt = ((x + y) / step) % 2 === 0;
        dCtx.save();
        dCtx.translate(x + step / 2, y + step / 2);
        dCtx.rotate(alt ? Math.PI / 4 : -Math.PI / 4);
        dCtx.fillStyle = '#525b66';
        dCtx.fillRect(-7, -2.5, 14, 5);
        dCtx.restore();

        bCtx.save();
        bCtx.translate(x + step / 2, y + step / 2);
        bCtx.rotate(alt ? Math.PI / 4 : -Math.PI / 4);
        bCtx.fillStyle = '#eaeaea';
        bCtx.fillRect(-7, -2.5, 14, 5);
        bCtx.restore();
      }
    }

    // Panel border
    dCtx.strokeStyle = '#20252a';
    dCtx.lineWidth = 4;
    dCtx.strokeRect(2, 2, size - 4, size - 4);

    return {
      map: configureRepeat(new THREE.CanvasTexture(diff), 1, 1, true),
      bumpMap: configureRepeat(new THREE.CanvasTexture(bump), 1, 1, false),
    };
  }

  // 5. Hazard Stripes (Yellow & Black worn industrial safety paint)
  function createHazardTexture() {
    const size = 256;
    const c = makeCanvas(size, size);
    const ctx = c.getContext('2d');
    const rng = mulberry32(555);

    ctx.fillStyle = '#d4941d';
    ctx.fillRect(0, 0, size, size);

    ctx.fillStyle = '#1b1d20';
    for (let i = -size; i < size * 2; i += 48) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 24, 0);
      ctx.lineTo(i + 24 - size, size);
      ctx.lineTo(i - size, size);
      ctx.closePath();
      ctx.fill();
    }

    // Scuffs & dirt
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = `rgba(38,40,42,${0.12 + rng() * 0.25})`;
      ctx.fillRect(rng() * size, rng() * size, 2 + rng() * 6, 2 + rng() * 4);
    }

    return configureRepeat(new THREE.CanvasTexture(c), 1, 1, true);
  }

  // 6. Server Rack Front Panel Texture (glowing status LEDs & vents)
  function createServerRackSet() {
    const c = makeCanvas(256, 512);
    const em = makeCanvas(256, 512);
    const ctx = c.getContext('2d');
    const eCtx = em.getContext('2d');
    const rng = mulberry32(777);

    ctx.fillStyle = '#171b20';
    ctx.fillRect(0, 0, 256, 512);
    eCtx.fillStyle = '#000000';
    eCtx.fillRect(0, 0, 256, 512);

    for (let y = 16; y < 496; y += 28) {
      ctx.fillStyle = '#222830';
      ctx.fillRect(14, y, 228, 22);
      ctx.fillStyle = '#0f1216';
      ctx.fillRect(22, y + 4, 150, 14);
      // Vent slats
      ctx.fillStyle = '#1b2026';
      for (let vx = 26; vx < 168; vx += 8) {
        ctx.fillRect(vx, y + 6, 4, 10);
      }
      // Status LEDs
      for (let lx = 184; lx < 232; lx += 12) {
        const roll = rng();
        let col = null;
        if (roll > 0.65) col = '#22e58b';
        else if (roll > 0.45) col = '#38bdf8';
        else if (roll > 0.36) col = '#f59e0b';
        if (col) {
          ctx.fillStyle = col;
          ctx.fillRect(lx, y + 8, 5, 5);
          eCtx.fillStyle = col;
          eCtx.fillRect(lx, y + 8, 6, 6);
        }
      }
    }

    return {
      map: setColorSpace(new THREE.CanvasTexture(c)),
      emissiveMap: setColorSpace(new THREE.CanvasTexture(em)),
    };
  }

  // 7. Helipad "H" Asphalt Texture
  function createHelipadTexture() {
    const size = 512;
    const c = makeCanvas(size, size);
    const ctx = c.getContext('2d');
    const rng = mulberry32(909);

    ctx.fillStyle = '#2f343a';
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 4000; i++) {
      const v = Math.floor(38 + rng() * 28);
      ctx.fillStyle = `rgba(${v},${v + 2},${v + 4},0.28)`;
      ctx.fillRect(rng() * size, rng() * size, 2, 2);
    }

    // Outer tactical yellow ring
    ctx.strokeStyle = 'rgba(224,162,40,0.82)';
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.arc(256, 256, 210, 0, Math.PI * 2);
    ctx.stroke();

    // Dashed inner ring
    ctx.setLineDash([28, 18]);
    ctx.strokeStyle = 'rgba(232,238,242,0.55)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(256, 256, 178, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Bold "H"
    ctx.fillStyle = 'rgba(232,238,242,0.84)';
    ctx.fillRect(166, 146, 36, 220);
    ctx.fillRect(310, 146, 36, 220);
    ctx.fillRect(198, 238, 116, 36);

    // Subtle rotor exhaust scorch in center
    const g = ctx.createRadialGradient(256, 256, 10, 256, 256, 190);
    g.addColorStop(0, 'rgba(18,20,22,0.32)');
    g.addColorStop(1, 'rgba(18,20,22,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);

    return setColorSpace(new THREE.CanvasTexture(c));
  }

  // 8. Brushed Gunmetal & Polymer Texture for Weapons
  function createGunmetalTexture() {
    const size = 256;
    const c = makeCanvas(size, size);
    const ctx = c.getContext('2d');
    const rng = mulberry32(4242);

    ctx.fillStyle = '#25292e';
    ctx.fillRect(0, 0, size, size);

    // Horizontal fine brushed scratches
    for (let i = 0; i < 800; i++) {
      const y = rng() * size;
      const x = rng() * size;
      const len = 12 + rng() * 48;
      const light = rng() > 0.5;
      ctx.fillStyle = light ? 'rgba(155,168,180,0.09)' : 'rgba(10,12,15,0.18)';
      ctx.fillRect(x, y, len, 1);
    }
    return configureRepeat(new THREE.CanvasTexture(c), 2, 2, true);
  }

  // 9. Facility Signage Texture
  function createSignTexture(title, subtitle, accent = '#f0a526') {
    const c = makeCanvas(512, 128);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#14191f';
    ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, 18, 128);
    ctx.strokeStyle = '#313c47';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 508, 124);

    ctx.fillStyle = '#eef3f7';
    ctx.font = 'bold 31px "Segoe UI", Arial, sans-serif';
    ctx.fillText(title, 34, 60, 456);
    ctx.fillStyle = accent;
    ctx.font = 'bold 19px Consolas, monospace';
    ctx.fillText(subtitle, 36, 98, 456);

    return setColorSpace(new THREE.CanvasTexture(c));
  }

  // 9b. Stacked Burlap Sandbag Texture
  function createSandbagTexture() {
    const size = 256;
    const c = makeCanvas(size, size);
    const ctx = c.getContext('2d');
    const rng = mulberry32(8181);
    ctx.fillStyle = '#5c5243';
    ctx.fillRect(0, 0, size, size);

    const rows = 6;
    const rh = size / rows;
    for (let r = 0; r < rows; r++) {
      const y = r * rh;
      const offset = (r % 2) * 42;
      for (let x = -42; x < size + 42; x += 84) {
        const g = ctx.createLinearGradient(0, y, 0, y + rh);
        g.addColorStop(0, '#443c30');
        g.addColorStop(0.28, '#756855');
        g.addColorStop(0.75, '#615646');
        g.addColorStop(1, '#363026');
        ctx.fillStyle = g;
        ctx.fillRect(x + offset + 2, y + 2, 80, rh - 4);
      }
    }
    for (let i = 0; i < 2400; i++) {
      ctx.fillStyle = rng() > 0.5 ? 'rgba(255,245,220,0.06)' : 'rgba(20,16,12,0.14)';
      ctx.fillRect(rng() * size, rng() * size, 2, 2);
    }
    return configureRepeat(new THREE.CanvasTexture(c), 2, 1, true);
  }

  // 10. Procedural Soft Smoke / Dust Particle Sprite
  function createParticleSprite(innerColor, outerColor) {
    const c = makeCanvas(128, 128);
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    g.addColorStop(0, innerColor);
    g.addColorStop(0.4, innerColor.replace(/[\d.]+\)$/, '0.45)'));
    g.addColorStop(1, outerColor);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }

  // 11. Bullet Hole Impact Decal Texture
  function createBulletHoleTexture() {
    const c = makeCanvas(64, 64);
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 3, 32, 32, 28);
    g.addColorStop(0, 'rgba(8,8,10,0.98)');
    g.addColorStop(0.28, 'rgba(20,20,22,0.88)');
    g.addColorStop(0.55, 'rgba(65,68,72,0.45)');
    g.addColorStop(1, 'rgba(65,68,72,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);

    // Chipped concrete rim cracks
    ctx.strokeStyle = 'rgba(18,20,22,0.75)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.2;
      ctx.beginPath();
      ctx.moveTo(32 + Math.cos(a) * 6, 32 + Math.sin(a) * 6);
      ctx.lineTo(32 + Math.cos(a) * 20, 32 + Math.sin(a) * 20);
      ctx.stroke();
    }
    return new THREE.CanvasTexture(c);
  }

  // 12. Sky Dome & PMREM Environment Map (Dusk / Tactical Golden-Steel Sky)
  function createSkyAndEnv(renderer, scene) {
    // Procedural equirectangular-like sky dome shader
    const skyGeo = new THREE.SphereGeometry(280, 32, 24);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x111c2b) },
        midColor: { value: new THREE.Color(0x28384a) },
        horizonColor: { value: new THREE.Color(0x635852) },
        sunColor: { value: new THREE.Color(0xffbe78) },
        sunDir: { value: new THREE.Vector3(0.65, 0.28, -0.70).normalize() },
      },
      vertexShader: `
        varying vec3 vWorldPosition;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPosition = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 midColor;
        uniform vec3 horizonColor;
        uniform vec3 sunColor;
        uniform vec3 sunDir;
        varying vec3 vWorldPosition;
        void main() {
          vec3 dir = normalize(vWorldPosition);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.24, h));
          col = mix(col, topColor, smoothstep(0.22, 0.82, h));

          // Low atmospheric sun glow
          float sunDot = max(dot(dir, sunDir), 0.0);
          col += sunColor * pow(sunDot, 22.0) * 0.55;
          col += vec3(1.0, 0.92, 0.80) * pow(sunDot, 260.0) * 1.4;

          // Subtle layered tactical clouds
          float c1 = sin(dir.x * 7.0 + dir.z * 5.0) * cos(dir.z * 6.0 - dir.x * 4.0);
          float cloudBand = smoothstep(0.04, 0.32, h) * (1.0 - smoothstep(0.45, 0.85, h));
          col += vec3(0.14, 0.16, 0.19) * max(0.0, c1) * cloudBand * 0.45;

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const skyMesh = new THREE.Mesh(skyGeo, skyMat);
    scene.add(skyMesh);

    // Build lightweight PMREM environment map for crisp metallic reflections
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envScene = new THREE.Scene();
      envScene.background = new THREE.Color(0x24303e);

      // Warm key panel (sun)
      const sunPanel = new THREE.Mesh(
        new THREE.PlaneGeometry(24, 24),
        new THREE.MeshBasicMaterial({ color: 0xffd199, side: THREE.DoubleSide })
      );
      sunPanel.position.set(22, 12, -24);
      sunPanel.lookAt(0, 0, 0);
      envScene.add(sunPanel);

      // Cool zenith skylight panel
      const skyPanel = new THREE.Mesh(
        new THREE.PlaneGeometry(40, 40),
        new THREE.MeshBasicMaterial({ color: 0x5c82ad, side: THREE.DoubleSide })
      );
      skyPanel.position.set(0, 26, 0);
      skyPanel.rotation.x = Math.PI / 2;
      envScene.add(skyPanel);

      // Subtle industrial sodium bounce
      const amberPanel = new THREE.Mesh(
        new THREE.PlaneGeometry(16, 10),
        new THREE.MeshBasicMaterial({ color: 0xd98a3c, side: THREE.DoubleSide })
      );
      amberPanel.position.set(-20, 8, 16);
      amberPanel.lookAt(0, 0, 0);
      envScene.add(amberPanel);

      const envRT = pmrem.fromScene(envScene, 0.04);
      scene.environment = envRT.texture;
      pmrem.dispose();
    } catch (e) {
      // Safe fallback if PMREM unavailable
    }

    return skyMesh;
  }

  // Build and cache the full shared Material Library
  function createMaterialLibrary() {
    const floorSet = createConcreteFloorSet(101);
    const wallSet = createConcreteWallSet(202);
    const metalSet = createMetalPlateSet();
    const hazardTex = createHazardTexture();
    const serverSet = createServerRackSet();
    const helipadTex = createHelipadTexture();
    const gunmetalTex = createGunmetalTexture();
    const sandbagTex = createSandbagTexture();

    const contOlive = createContainerSet('#3f4b3b', '#c9932b', 'MIL-04A', 301);
    const contNavy = createContainerSet('#263a4d', '#d4d9de', 'NAV-19C', 302);
    const contRust = createContainerSet('#6b3329', '#e0a938', 'HAZ-07X', 303);
    const contSlate = createContainerSet('#373e46', '#4da8da', 'SEC-11B', 304);

    // Ground floor (repeated cleanly across 110x110m compound)
    const groundMap = floorSet.map.clone();
    const groundBump = floorSet.bumpMap.clone();
    const groundRough = floorSet.roughnessMap.clone();
    configureRepeat(groundMap, 22, 22, true);
    configureRepeat(groundBump, 22, 22, false);
    configureRepeat(groundRough, 22, 22, false);

    const concreteWallMap = wallSet.map.clone();
    const concreteWallBump = wallSet.bumpMap.clone();
    configureRepeat(concreteWallMap, 2, 1, true);
    configureRepeat(concreteWallBump, 2, 1, false);

    const catwalkMap = metalSet.map.clone();
    const catwalkBump = metalSet.bumpMap.clone();
    configureRepeat(catwalkMap, 4, 2, true);
    configureRepeat(catwalkBump, 4, 2, false);

    const hazardMap = hazardTex.clone();
    configureRepeat(hazardMap, 4, 1, true);

    return {
      ground: new THREE.MeshStandardMaterial({
        map: groundMap,
        bumpMap: groundBump,
        bumpScale: 0.06,
        roughnessMap: groundRough,
        roughness: 0.88,
        metalness: 0.08,
      }),
      hangarFloor: new THREE.MeshStandardMaterial({
        map: floorSet.map,
        bumpMap: floorSet.bumpMap,
        bumpScale: 0.04,
        roughnessMap: floorSet.roughnessMap,
        roughness: 0.72,
        metalness: 0.14,
      }),
      concreteWall: new THREE.MeshStandardMaterial({
        map: concreteWallMap,
        bumpMap: concreteWallBump,
        bumpScale: 0.09,
        roughness: 0.86,
        metalness: 0.05,
      }),
      concreteDark: new THREE.MeshStandardMaterial({
        map: wallSet.map,
        bumpMap: wallSet.bumpMap,
        bumpScale: 0.08,
        color: 0x9aa2ab,
        roughness: 0.9,
        metalness: 0.06,
      }),
      steelDark: new THREE.MeshStandardMaterial({
        color: 0x262d36,
        roughness: 0.42,
        metalness: 0.78,
      }),
      steelBeam: new THREE.MeshStandardMaterial({
        color: 0x353f4b,
        roughness: 0.48,
        metalness: 0.72,
      }),
      catwalk: new THREE.MeshStandardMaterial({
        map: catwalkMap,
        bumpMap: catwalkBump,
        bumpScale: 0.05,
        roughness: 0.46,
        metalness: 0.68,
      }),
      hazard: new THREE.MeshStandardMaterial({
        map: hazardMap,
        roughness: 0.75,
        metalness: 0.15,
      }),
      containers: [
        new THREE.MeshStandardMaterial({
          map: contOlive.map, bumpMap: contOlive.bumpMap, bumpScale: 0.12,
          roughnessMap: contOlive.roughnessMap, roughness: 0.65, metalness: 0.42,
        }),
        new THREE.MeshStandardMaterial({
          map: contNavy.map, bumpMap: contNavy.bumpMap, bumpScale: 0.12,
          roughnessMap: contNavy.roughnessMap, roughness: 0.62, metalness: 0.45,
        }),
        new THREE.MeshStandardMaterial({
          map: contRust.map, bumpMap: contRust.bumpMap, bumpScale: 0.14,
          roughnessMap: contRust.roughnessMap, roughness: 0.74, metalness: 0.36,
        }),
        new THREE.MeshStandardMaterial({
          map: contSlate.map, bumpMap: contSlate.bumpMap, bumpScale: 0.12,
          roughnessMap: contSlate.roughnessMap, roughness: 0.60, metalness: 0.48,
        }),
      ],
      serverRack: new THREE.MeshStandardMaterial({
        map: serverSet.map,
        emissive: 0xffffff,
        emissiveMap: serverSet.emissiveMap,
        emissiveIntensity: 1.2,
        roughness: 0.42,
        metalness: 0.65,
      }),
      helipad: new THREE.MeshStandardMaterial({
        map: helipadTex,
        roughness: 0.85,
        metalness: 0.08,
      }),
      gunmetal: new THREE.MeshStandardMaterial({
        map: gunmetalTex,
        color: 0x2d333b,
        roughness: 0.44,
        metalness: 0.72,
      }),
      gunPolymer: new THREE.MeshStandardMaterial({
        color: 0x16191e,
        roughness: 0.78,
        metalness: 0.14,
      }),
      gunTan: new THREE.MeshStandardMaterial({
        map: gunmetalTex,
        color: 0x625646,
        roughness: 0.66,
        metalness: 0.24,
      }),
      barrelRed: new THREE.MeshStandardMaterial({
        color: 0xb82822,
        roughness: 0.44,
        metalness: 0.55,
      }),
      crateGreen: new THREE.MeshStandardMaterial({
        color: 0x3b4d37,
        roughness: 0.68,
        metalness: 0.24,
      }),
      sandbag: new THREE.MeshStandardMaterial({
        map: sandbagTex,
        bumpMap: sandbagTex,
        bumpScale: 0.12,
        roughness: 0.96,
        metalness: 0.0,
      }),
      glass: new THREE.MeshStandardMaterial({
        color: 0x6ea4c4,
        roughness: 0.12,
        metalness: 0.25,
        transparent: true,
        opacity: 0.34,
      }),
      textures: {
        smoke: createParticleSprite('rgba(195,202,210,0.65)', 'rgba(120,126,134,0)'),
        spark: createParticleSprite('rgba(255,220,130,1.0)', 'rgba(255,110,20,0)'),
        fire: createParticleSprite('rgba(255,195,90,0.95)', 'rgba(220,45,10,0)'),
        bulletHole: createBulletHoleTexture(),
      },
      createSignTexture,
    };
  }

  window.BSZ.Textures = {
    createMaterialLibrary,
    createSkyAndEnv,
  };
})();
