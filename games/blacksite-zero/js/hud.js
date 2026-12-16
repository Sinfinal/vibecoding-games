/**
 * BLACKSITE: ZERO HOUR — Call of Duty Style Tactical HUD, Radar & Visual Feedback
 * Controls dynamic crosshair, multi-state hitmarkers (body/armor/head/kill),
 * COD floating score feed, medals, scrolling compass, live radar with UAV sweep,
 * 3D-to-2D objective waypoints, directional damage arc, and 3.5x sniper scope overlay.
 */
(function () {
  window.BSZ = window.BSZ || {};

  class HUDController {
    constructor() {
      this.el = {
        hud: document.getElementById('hud'),
        hpBar: document.getElementById('hp-bar'),
        hpVal: document.getElementById('hp-val'),
        armorBar: document.getElementById('armor-bar'),
        armorVal: document.getElementById('armor-val'),
        stanceLabel: document.getElementById('stance-label'),

        weaponName: document.getElementById('weapon-name'),
        weaponMode: document.getElementById('weapon-mode'),
        ammoCur: document.getElementById('ammo-cur'),
        ammoRes: document.getElementById('ammo-res'),
        reloadWrap: document.getElementById('reload-bar-wrap'),
        reloadFill: document.getElementById('reload-bar-fill'),
        grenadeCount: document.getElementById('grenade-count'),
        stimCount: document.getElementById('stim-count'),
        weaponSlots: Array.from(document.querySelectorAll('.wslot')),

        ksUav: document.getElementById('ks-uav'),
        ksAir: document.getElementById('ks-airstrike'),
        ksHeli: document.getElementById('ks-gunship'),
        ksProgress: document.getElementById('ks-progress-text'),

        crosshair: document.getElementById('crosshair'),
        chTop: document.querySelector('.ch-top'),
        chBot: document.querySelector('.ch-bot'),
        chLeft: document.querySelector('.ch-left'),
        chRight: document.querySelector('.ch-right'),
        hitmarker: document.getElementById('hitmarker'),
        armorIcon: document.getElementById('armor-break-icon'),

        scorePopStack: document.getElementById('score-pop-stack'),
        medalBanner: document.getElementById('medal-banner'),
        medalTitle: document.getElementById('medal-title'),
        medalSub: document.getElementById('medal-sub'),

        killFeed: document.getElementById('kill-feed'),
        radioBox: document.getElementById('radio-box'),
        radioSender: document.getElementById('radio-sender'),
        radioText: document.getElementById('radio-text'),

        objTitle: document.getElementById('obj-title'),
        objDesc: document.getElementById('obj-desc'),
        objProgWrap: document.getElementById('obj-prog-wrap'),
        objProgFill: document.getElementById('obj-prog-fill'),
        waveBadge: document.getElementById('wave-badge'),
        scoreVal: document.getElementById('score-val'),
        streakVal: document.getElementById('streak-val'),
        aliveVal: document.getElementById('alive-val'),

        bossBarWrap: document.getElementById('boss-bar-wrap'),
        bossBarFill: document.getElementById('boss-bar-fill'),
        bossName: document.getElementById('boss-name'),

        interactPrompt: document.getElementById('interact-prompt'),
        waypointEl: document.getElementById('world-waypoint'),
        waypointLabel: document.getElementById('wp-label'),
        waypointDist: document.getElementById('wp-dist'),

        compassTrack: document.getElementById('compass-track'),
        compassDeg: document.getElementById('compass-deg'),
        minimapCanvas: document.getElementById('minimap-canvas'),
        uavStatus: document.getElementById('uav-status'),

        dmgVignette: document.getElementById('damage-vignette'),
        dmgArc: document.getElementById('damage-arc'),
        scopeOverlay: document.getElementById('scope-overlay'),
        scopeRange: document.getElementById('scope-range'),
        scopeBreath: document.getElementById('scope-breath'),
        lowHealthOverlay: document.getElementById('low-health-overlay'),
      };

      this.mapCtx = this.el.minimapCanvas ? this.el.minimapCanvas.getContext('2d') : null;
      this.hitTimer = 0;
      this.armorIconTimer = 0;
      this.dmgFlashTimer = 0;
      this.dmgArcTimer = 0;
      this.dmgSourcePos = null;
      this.medalTimer = 0;
      this.radioTimer = 0;
      this.uavSweepAngle = 0;
      this._buildCompassStrip();
    }

    _buildCompassStrip() {
      if (!this.el.compassTrack) return;
      const dirs = [
        [0, 'N'], [45, 'NE'], [90, 'E'], [135, 'SE'],
        [180, 'S'], [225, 'SW'], [270, 'W'], [315, 'NW'],
      ];
      // Build 3 cycles (-360..720) for seamless continuous scroll
      let html = '';
      for (let cycle = -1; cycle <= 1; cycle++) {
        for (let deg = 0; deg < 360; deg += 15) {
          const leftPx = (cycle * 360 + deg) * 2.2;
          const cardinal = dirs.find(d => d[0] === deg);
          const cls = cardinal ? (deg % 90 === 0 ? 'ctick major' : 'ctick sub') : 'ctick';
          const text = cardinal ? cardinal[1] : (deg % 30 === 0 ? String(deg).padStart(3, '0') : '|');
          html += `<span class="${cls}" style="left:${leftPx}px">${text}</span>`;
        }
      }
      this.el.compassTrack.innerHTML = html;
    }

    showHUD(visible) {
      if (this.el.hud) this.el.hud.classList.toggle('hidden', !visible);
    }

    triggerHitmarker(isHeadshot, isKill, isArmorHit, isArmorBroken) {
      this.hitTimer = isKill ? 0.24 : 0.14;
      const hm = this.el.hitmarker;
      if (hm) {
        hm.classList.remove('active', 'head', 'kill', 'armor');
        void hm.offsetWidth; // trigger crisp pop animation
        hm.classList.add('active');
        if (isKill) hm.classList.add('kill');
        else if (isHeadshot) hm.classList.add('head');
        else if (isArmorHit) hm.classList.add('armor');
      }
      if (isArmorBroken && this.el.armorIcon) {
        this.armorIconTimer = 0.7;
        this.el.armorIcon.classList.add('show');
      }
    }

    pushScorePop(points, label, tone = 'normal') {
      if (!this.el.scorePopStack) return;
      const row = document.createElement('div');
      row.className = `score-pop ${tone}`;
      row.innerHTML = `<span class="sp-pts">+${points}</span> <span class="sp-lbl">${label}</span>`;
      this.el.scorePopStack.prepend(row);
      while (this.el.scorePopStack.children.length > 5) {
        this.el.scorePopStack.lastChild.remove();
      }
      setTimeout(() => {
        row.classList.add('fade');
        setTimeout(() => row.remove(), 350);
      }, 1450);
    }

    showMedal(title, subtitle) {
      if (!this.el.medalBanner) return;
      this.el.medalTitle.textContent = title;
      this.el.medalSub.textContent = subtitle;
      this.el.medalBanner.classList.remove('show');
      void this.el.medalBanner.offsetWidth;
      this.el.medalBanner.classList.add('show');
      this.medalTimer = 2.4;
    }

    pushKillFeed(enemyName, weaponName, isHeadshot, isExplosion = false) {
      if (!this.el.killFeed) return;
      const item = document.createElement('div');
      item.className = 'kf-item';
      const icon = isExplosion ? '✹ 爆破' : (isHeadshot ? '◎ 爆头' : '▸');
      const cls = isHeadshot ? 'kf-head' : (isExplosion ? 'kf-boom' : 'kf-weap');
      item.innerHTML = `<span class="kf-you">幽灵-01</span> <span class="${cls}">[${weaponName} ${icon}]</span> <span class="kf-enemy">${enemyName}</span>`;
      this.el.killFeed.prepend(item);
      while (this.el.killFeed.children.length > 5) {
        this.el.killFeed.lastChild.remove();
      }
      setTimeout(() => {
        item.classList.add('fade');
        setTimeout(() => item.remove(), 400);
      }, 4200);
    }

    showRadio(sender, text, duration = 4.6) {
      if (!this.el.radioBox) return;
      this.el.radioSender.textContent = sender;
      this.el.radioText.textContent = text;
      this.el.radioBox.classList.add('show');
      this.radioTimer = duration;
    }

    triggerDamageFlash(sourcePos) {
      this.dmgFlashTimer = 0.42;
      this.dmgArcTimer = 1.1;
      this.dmgSourcePos = sourcePos ? sourcePos.clone() : null;
    }

    setInteractPrompt(text) {
      if (!this.el.interactPrompt) return;
      if (text) {
        this.el.interactPrompt.textContent = text;
        this.el.interactPrompt.classList.add('show');
      } else {
        this.el.interactPrompt.classList.remove('show');
      }
    }

    updateVitals(hp, maxHp, armor, maxArmor, stanceText) {
      const hpPct = Math.max(0, Math.min(100, (hp / maxHp) * 100));
      const arPct = Math.max(0, Math.min(100, (armor / maxArmor) * 100));
      this.el.hpBar.style.width = `${hpPct}%`;
      this.el.hpVal.textContent = Math.ceil(hp);
      this.el.hpBar.classList.toggle('low', hpPct < 32);
      this.el.armorBar.style.width = `${arPct}%`;
      this.el.armorVal.textContent = Math.ceil(armor);
      this.el.stanceLabel.textContent = stanceText;
      if (this.el.lowHealthOverlay) {
        this.el.lowHealthOverlay.style.opacity = hpPct < 36 ? ((36 - hpPct) / 36) * 0.72 : 0;
      }
    }

    updateWeapons(weaponSys, stims, killstreaks, currentStreak) {
      const w = weaponSys.current;
      this.el.weaponName.textContent = `${w.def.name} · ${w.def.cnName}`;
      this.el.weaponMode.textContent = w.def.fireMode;
      this.el.ammoCur.textContent = w.ammo;
      this.el.ammoCur.classList.toggle('low', w.ammo <= Math.ceil(w.def.magSize * 0.28));
      this.el.ammoRes.textContent = `/ ${w.reserve}`;
      this.el.grenadeCount.textContent = weaponSys.grenades;
      this.el.stimCount.textContent = stims;

      this.el.weaponSlots.forEach((slotEl, i) => {
        slotEl.classList.toggle('active', i === weaponSys.currentIndex);
      });

      // Reload progress bar
      if (weaponSys.isReloading) {
        this.el.reloadWrap.classList.add('show');
        const p = 1 - Math.max(0, weaponSys.reloadTimer) / w.def.reloadTime;
        this.el.reloadFill.style.width = `${Math.min(100, p * 100)}%`;
      } else {
        this.el.reloadWrap.classList.remove('show');
      }

      // Killstreak readiness badges
      this.el.ksUav.classList.toggle('ready', killstreaks.uavReady);
      this.el.ksUav.classList.toggle('active-ks', killstreaks.uavTimer > 0);
      this.el.ksAir.classList.toggle('ready', killstreaks.airstrikeReady);
      this.el.ksHeli.classList.toggle('ready', killstreaks.gunshipReady);
      this.el.ksHeli.classList.toggle('active-ks', killstreaks.gunshipTimer > 0);
      if (this.el.ksProgress) {
        this.el.ksProgress.textContent = `当前连杀 ${currentStreak}`;
      }
      if (this.el.uavStatus) {
        this.el.uavStatus.classList.toggle('show', killstreaks.uavTimer > 0);
        if (killstreaks.uavTimer > 0) {
          this.el.uavStatus.textContent = `UAV 侦察在线 ${Math.ceil(killstreaks.uavTimer)}s`;
        }
      }
    }

    updateMission(title, desc, progressPct, waveText, score, streak, aliveCount, boss) {
      this.el.objTitle.textContent = title;
      this.el.objDesc.textContent = desc;
      if (progressPct !== null && progressPct !== undefined) {
        this.el.objProgWrap.classList.add('show');
        this.el.objProgFill.style.width = `${Math.max(0, Math.min(100, progressPct))}%`;
      } else {
        this.el.objProgWrap.classList.remove('show');
      }
      this.el.waveBadge.textContent = waveText;
      this.el.scoreVal.textContent = score.toLocaleString();
      this.el.streakVal.textContent = `×${streak}`;
      this.el.aliveVal.textContent = aliveCount;

      if (boss) {
        this.el.bossBarWrap.classList.add('show');
        this.el.bossName.textContent = boss.cfg.name;
        const pct = Math.max(0, (boss.hp + boss.armor) / (boss.maxHp + boss.maxArmor)) * 100;
        this.el.bossBarFill.style.width = `${pct}%`;
      } else {
        this.el.bossBarWrap.classList.remove('show');
      }
    }

    updateCrosshairAndScope(spread, adsAlpha, inScope, rangeMeters, isHoldingBreath) {
      // Hide hip crosshair cleanly during ADS / Scope
      const chOpacity = Math.max(0, 1 - adsAlpha * 2.2);
      this.el.crosshair.style.opacity = chOpacity;
      const gap = Math.round(7 + Math.min(46, spread * 620));
      this.el.chTop.style.transform = `translate(-50%, ${-gap - 9}px)`;
      this.el.chBot.style.transform = `translate(-50%, ${gap}px)`;
      this.el.chLeft.style.transform = `translate(${-gap - 9}px, -50%)`;
      this.el.chRight.style.transform = `translate(${gap}px, -50%)`;

      if (this.el.scopeOverlay) {
        this.el.scopeOverlay.classList.toggle('active', inScope);
        if (inScope) {
          this.el.scopeRange.textContent = rangeMeters > 0 ? `DIST ${rangeMeters.toFixed(1)}M` : 'DIST ---M';
          this.el.scopeBreath.textContent = isHoldingBreath ? '● 稳镜锁定 STEADY' : '[SHIFT] 屏息稳镜';
          this.el.scopeBreath.classList.toggle('steady', isHoldingBreath);
        }
      }
    }

    updateWorldWaypoint(worldPos, label, camera, playerPos) {
      if (!worldPos || !this.el.waypointEl) {
        if (this.el.waypointEl) this.el.waypointEl.classList.remove('show');
        return;
      }
      const p = worldPos.clone();
      p.y += 1.6;
      const dist = Math.round(playerPos.distanceTo(worldPos));
      p.project(camera);

      const isBehind = p.z > 1;
      let sx = (p.x * 0.5 + 0.5) * window.innerWidth;
      let sy = (-p.y * 0.5 + 0.5) * window.innerHeight;
      if (isBehind) {
        sx = window.innerWidth - sx;
        sy = window.innerHeight - 64;
      }
      // Clamp cleanly inside safe screen frame
      const padX = 56;
      const padY = 82;
      sx = Math.max(padX, Math.min(window.innerWidth - padX, sx));
      sy = Math.max(padY, Math.min(window.innerHeight - padY, sy));

      this.el.waypointEl.classList.add('show');
      this.el.waypointEl.style.transform = `translate(${sx}px, ${sy}px)`;
      this.el.waypointLabel.textContent = label;
      this.el.waypointDist.textContent = `${dist}m`;
    }

    updateCompassAndRadar(dt, time, playerPos, playerYaw, level, enemies, objectivePos, uavActive) {
      // 1. Compass: yaw=0 faces -Z (North = 0 deg)
      let deg = ((-playerYaw * 180) / Math.PI) % 360;
      if (deg < 0) deg += 360;
      if (this.el.compassTrack) {
        const offsetPx = -(deg * 2.2) + 160; // center inside 320px track viewport
        this.el.compassTrack.style.transform = `translateX(${offsetPx}px)`;
      }
      if (this.el.compassDeg) {
        this.el.compassDeg.textContent = `${String(Math.round(deg) % 360).padStart(3, '0')}°`;
      }

      // 2. Minimap Radar Canvas (164x164, player-centered rotating tactical radar!)
      const ctx = this.mapCtx;
      if (!ctx) return;
      const W = 164;
      const H = 164;
      const cx = W / 2;
      const cy = H / 2;
      const scale = 2.05; // pixels per meter (~80m diameter radar coverage)

      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(10, 15, 21, 0.86)';
      ctx.fillRect(0, 0, W, H);

      // Subtle tactical grid rings
      ctx.strokeStyle = 'rgba(85, 118, 146, 0.18)';
      ctx.lineWidth = 1;
      for (const r of [28, 56]) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.save();
      ctx.translate(cx, cy);
      // Rotate world opposite player yaw so forward (-Z) is always UP on radar!
      ctx.rotate(playerYaw);

      // Draw compound architectural shapes
      for (let i = 0; i < level.minimapShapes.length; i++) {
        const s = level.minimapShapes[i];
        const rx = (s.x - playerPos.x) * scale;
        const rz = (s.z - playerPos.z) * scale;
        ctx.fillStyle = s.color;
        ctx.fillRect(rx, rz, s.w * scale, s.d * scale);
      }

      // Draw supply crates (green diamonds)
      for (const c of level.supplyCrates) {
        const rx = (c.position.x - playerPos.x) * scale;
        const rz = (c.position.z - playerPos.z) * scale;
        ctx.fillStyle = c.cooldown > 0 ? '#556570' : '#22e58b';
        ctx.fillRect(rx - 3, rz - 3, 6, 6);
      }

      // Draw objective pulsing amber ring
      if (objectivePos) {
        const ox = (objectivePos.x - playerPos.x) * scale;
        const oz = (objectivePos.z - playerPos.z) * scale;
        const rad = 5 + Math.sin(time * 6) * 2.5;
        ctx.strokeStyle = '#f0a526';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(ox, oz, rad, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Draw Enemies (always visible when UAV online OR within 2.5s of firing OR within 11m proximity!)
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        if (!e.alive) continue;
        const dist = Math.hypot(e.pos.x - playerPos.x, e.pos.z - playerPos.z);
        const recentlyFired = (time - e.lastFiredTime) < 2.6;
        if (!uavActive && !recentlyFired && dist > 11) continue;

        const ex = (e.pos.x - playerPos.x) * scale;
        const ez = (e.pos.z - playerPos.z) * scale;
        ctx.fillStyle = e.cfg.isBoss ? '#f0a526' : '#ff3b30';
        ctx.beginPath();
        ctx.arc(ex, ez, e.cfg.isBoss ? 5 : 3.3, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();

      // UAV rotating sweep overlay
      if (uavActive) {
        this.uavSweepAngle = (this.uavSweepAngle + dt * 2.8) % (Math.PI * 2);
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(this.uavSweepAngle);
        const g = ctx.createLinearGradient(0, 0, 76, 0);
        g.addColorStop(0, 'rgba(56, 189, 248, 0.35)');
        g.addColorStop(1, 'rgba(56, 189, 248, 0.0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, 82, -0.35, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Player FOV cone & white center chevron (always pointing UP)
      ctx.fillStyle = 'rgba(232, 238, 242, 0.13)';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, 42, -Math.PI * 0.72, -Math.PI * 0.28);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(cx, cy - 6);
      ctx.lineTo(cx - 4.5, cy + 4.5);
      ctx.lineTo(cx, cy + 2);
      ctx.lineTo(cx + 4.5, cy + 4.5);
      ctx.closePath();
      ctx.fill();
    }

    updateTimers(dt, playerPos, playerYaw) {
      if (this.hitTimer > 0) {
        this.hitTimer -= dt;
        if (this.hitTimer <= 0 && this.el.hitmarker) {
          this.el.hitmarker.classList.remove('active');
        }
      }
      if (this.armorIconTimer > 0) {
        this.armorIconTimer -= dt;
        if (this.armorIconTimer <= 0 && this.el.armorIcon) {
          this.el.armorIcon.classList.remove('show');
        }
      }
      if (this.dmgFlashTimer > 0) {
        this.dmgFlashTimer -= dt;
        if (this.el.dmgVignette) {
          this.el.dmgVignette.style.opacity = Math.max(0, this.dmgFlashTimer / 0.42);
        }
      }
      if (this.dmgArcTimer > 0 && this.dmgSourcePos && this.el.dmgArc) {
        this.dmgArcTimer -= dt;
        const dx = this.dmgSourcePos.x - playerPos.x;
        const dz = this.dmgSourcePos.z - playerPos.z;
        // Angle relative to player forward (-Z when yaw=0)
        const worldAngle = Math.atan2(dx, -dz);
        const relAngle = worldAngle + playerYaw;
        this.el.dmgArc.style.opacity = Math.max(0, this.dmgArcTimer / 1.1);
        this.el.dmgArc.style.transform = `translate(-50%, -50%) rotate(${(relAngle * 180) / Math.PI}deg)`;
      } else if (this.el.dmgArc) {
        this.el.dmgArc.style.opacity = 0;
      }

      if (this.medalTimer > 0) {
        this.medalTimer -= dt;
        if (this.medalTimer <= 0 && this.el.medalBanner) {
          this.el.medalBanner.classList.remove('show');
        }
      }

      if (this.radioTimer > 0) {
        this.radioTimer -= dt;
        if (this.radioTimer <= 0 && this.el.radioBox) {
          this.el.radioBox.classList.remove('show');
        }
      }
    }
  }

  window.BSZ.HUDController = HUDController;
})();
