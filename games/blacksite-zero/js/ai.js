/**
 * BLACKSITE: ZERO HOUR — Articulated Tactical Squad Enemy AI
 * 4 Archetypes: Rifleman, Breacher (Rusher), Marksman (w/ Live Red Laser Sight), Juggernaut (HVT Boss)
 * Features separate Head/Torso hitboxes, cover-to-cover movement, LOS wall occlusion,
 * animated limbs, muzzle flashes, tracers, and ragdoll collapse animations.
 */
(function () {
  window.BSZ = window.BSZ || {};

  const ARCHETYPES = {
    rifleman: {
      id: 'rifleman',
      name: '黑域突击兵',
      hp: 100,
      speed: 3.9,
      damage: 9,
      fireRate: 0.22,
      burstMin: 2,
      burstMax: 4,
      burstPause: 1.15,
      range: 48,
      accuracy: 0.055,
      score: 120,
      scale: 1.0,
      armorColor: 0x2a3138,
      vestColor: 0x3b4436,
      visorColor: 0xffb326,
      laser: false,
    },
    breacher: {
      id: 'breacher',
      name: '近战破门手',
      hp: 90,
      speed: 5.5,
      damage: 13,
      fireRate: 0.34,
      burstMin: 2,
      burstMax: 3,
      burstPause: 0.85,
      range: 26,
      accuracy: 0.072,
      score: 150,
      scale: 0.98,
      armorColor: 0x26262a,
      vestColor: 0x5c2624,
      visorColor: 0xff3b30,
      laser: false,
    },
    marksman: {
      id: 'marksman',
      name: '高地狙击手',
      hp: 85,
      speed: 2.8,
      damage: 28,
      fireRate: 1.85,
      burstMin: 1,
      burstMax: 1,
      burstPause: 1.8,
      range: 85,
      accuracy: 0.018,
      score: 200,
      scale: 0.98,
      armorColor: 0x333a40,
      vestColor: 0x4b535a,
      visorColor: 0x38bdf8,
      laser: true,
    },
    juggernaut: {
      id: 'juggernaut',
      name: '重装机枪手 [HVT]',
      hp: 460,
      speed: 2.45,
      damage: 11,
      fireRate: 0.13,
      burstMin: 6,
      burstMax: 10,
      burstPause: 1.45,
      range: 54,
      accuracy: 0.068,
      score: 600,
      scale: 1.24,
      armorColor: 0x1c2026,
      vestColor: 0x733224,
      visorColor: 0xff451c,
      laser: false,
      isBoss: true,
    },
  };

  class EnemyManager {
    constructor(scene, level, sound, vfx) {
      this.scene = scene;
      this.level = level;
      this.sound = sound;
      this.vfx = vfx;
      this.enemies = [];
      this.hitboxMeshes = [];
      this.pickups = []; // Dropped armor plates & ammo satchels from killed enemies

      // Shared laser material for Marksman warning beam
      this.laserMat = new THREE.LineBasicMaterial({
        color: 0xff2626,
        transparent: true,
        opacity: 0.82,
      });
      this.flashMat = new THREE.MeshBasicMaterial({
        color: 0xffc65c,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
      });
    }

    clearAll() {
      for (const e of this.enemies) {
        this.scene.remove(e.group);
        if (e.laserLine) this.scene.remove(e.laserLine);
      }
      for (const p of this.pickups) {
        this.scene.remove(p.mesh);
      }
      this.enemies.length = 0;
      this.hitboxMeshes.length = 0;
      this.pickups.length = 0;
    }

    getAliveCount() {
      let c = 0;
      for (let i = 0; i < this.enemies.length; i++) {
        if (this.enemies[i].alive) c++;
      }
      return c;
    }

    getActiveBoss() {
      for (let i = 0; i < this.enemies.length; i++) {
        if (this.enemies[i].alive && this.enemies[i].cfg.isBoss) return this.enemies[i];
      }
      return null;
    }

    spawn(typeKey, position, hpMult = 1.0) {
      const cfg = ARCHETYPES[typeKey] || ARCHETYPES.rifleman;
      const g = new THREE.Group();
      g.position.copy(position);
      g.scale.setScalar(cfg.scale);

      const bduMat = new THREE.MeshStandardMaterial({ color: cfg.armorColor, roughness: 0.82, metalness: 0.14 });
      const vestMat = new THREE.MeshStandardMaterial({ color: cfg.vestColor, roughness: 0.66, metalness: 0.25 });
      const gunMat = new THREE.MeshStandardMaterial({ color: 0x1b1f24, roughness: 0.42, metalness: 0.75 });
      const visorMat = new THREE.MeshBasicMaterial({ color: cfg.visorColor });

      // Articulated Legs
      const legGeo = new THREE.BoxGeometry(0.19, 0.82, 0.20);
      const legL = new THREE.Mesh(legGeo, bduMat);
      legL.position.set(-0.14, 0.41, 0);
      legL.castShadow = true;
      const legR = new THREE.Mesh(legGeo, bduMat);
      legR.position.set(0.14, 0.41, 0);
      legR.castShadow = true;

      // Torso + Ballistic Plate Carrier Vest (Body Hitbox)
      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.64, 0.28), vestMat);
      torso.position.set(0, 1.14, 0);
      torso.castShadow = true;

      // Shoulder armor pads
      const padGeo = new THREE.BoxGeometry(0.18, 0.20, 0.26);
      const padL = new THREE.Mesh(padGeo, vestMat);
      padL.position.set(-0.32, 1.34, 0);
      const padR = new THREE.Mesh(padGeo, vestMat);
      padR.position.set(0.32, 1.34, 0);

      // Head + Tactical Helmet + Glowing NVG Visor (Head Hitbox!)
      const headGroup = new THREE.Group();
      headGroup.position.set(0, 1.62, 0);
      const headMesh = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.30, 0.28), bduMat);
      headMesh.castShadow = true;
      const helmet = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.17, 0.33), vestMat);
      helmet.position.set(0, 0.10, -0.01);
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.06), visorMat);
      visor.position.set(0, 0.02, 0.14);
      headGroup.add(headMesh, helmet, visor);

      // Weapon Arm + Enemy Rifle + Muzzle Flash
      const armPivot = new THREE.Group();
      armPivot.position.set(0.28, 1.30, 0.06);
      const armR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.44), bduMat);
      armR.position.set(0, -0.02, 0.20);
      const rifle = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.11, cfg.id === 'marksman' ? 0.92 : 0.68),
        gunMat
      );
      rifle.position.set(-0.04, -0.02, 0.44);
      const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 6), this.flashMat);
      muzzle.position.set(-0.04, -0.02, cfg.id === 'marksman' ? 0.94 : 0.80);
      muzzle.visible = false;
      armPivot.add(armR, rifle, muzzle);

      // Left stabilizing arm
      const armL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.40), bduMat);
      armL.position.set(-0.24, 1.24, 0.24);
      armL.rotation.y = 0.45;

      // Floating mini health bar (hidden until hit)
      const hpBg = new THREE.Mesh(
        new THREE.PlaneGeometry(0.68, 0.08),
        new THREE.MeshBasicMaterial({ color: 0x0c1015, side: THREE.DoubleSide })
      );
      hpBg.position.set(0, 2.02, 0);
      hpBg.visible = false;
      const hpFill = new THREE.Mesh(
        new THREE.PlaneGeometry(0.64, 0.055),
        new THREE.MeshBasicMaterial({ color: cfg.isBoss ? 0xf0a526 : 0xe03e36, side: THREE.DoubleSide })
      );
      hpFill.position.set(0, 0, 0.004);
      hpBg.add(hpFill);

      g.add(legL, legR, torso, padL, padR, headGroup, armPivot, armL, hpBg);
      this.scene.add(g);

      // Sniper red warning laser
      let laserLine = null;
      if (cfg.laser) {
        const lGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
        laserLine = new THREE.Line(lGeo, this.laserMat);
        laserLine.visible = false;
        this.scene.add(laserLine);
      }

      const maxHp = Math.round(cfg.hp * hpMult);
      const maxArmor = cfg.isBoss ? Math.round(240 * hpMult) : (hpMult > 1.15 ? 45 : 0);
      const enemy = {
        cfg,
        group: g,
        legL,
        legR,
        torso,
        headMesh,
        armPivot,
        muzzle,
        hpBg,
        hpFill,
        laserLine,
        alive: true,
        hp: maxHp,
        maxHp,
        armor: maxArmor,
        maxArmor,
        pos: position.clone(),
        vel: new THREE.Vector3(),
        deathPush: new THREE.Vector3(),
        targetNode: null,
        state: 'advance',
        stateTimer: 0.4 + Math.random() * 0.8,
        burstLeft: 0,
        shotTimer: 0.6 + Math.random() * 0.6,
        sniperCharge: 0,
        muzzleTimer: 0,
        flinchTimer: 0,
        hpShowTimer: 0,
        lastFiredTime: -10,
        walkPhase: Math.random() * 6.28,
        strafeDir: Math.random() > 0.5 ? 1 : -1,
        deathTimer: 0,
        hitboxes: [headMesh, helmet, torso, legL, legR],
        isElevated: position.y > 1.5,
      };

      // Tag hitboxes for instant raycast identification
      headMesh.userData = { enemyRef: enemy, hitZone: 'head' };
      helmet.userData = { enemyRef: enemy, hitZone: 'head' };
      torso.userData = { enemyRef: enemy, hitZone: 'body' };
      legL.userData = { enemyRef: enemy, hitZone: 'body' };
      legR.userData = { enemyRef: enemy, hitZone: 'body' };

      this.hitboxMeshes.push(...enemy.hitboxes);
      this.enemies.push(enemy);
      return enemy;
    }

    _spawnPickup(pos) {
      if (this.pickups.length > 14) {
        const old = this.pickups.shift();
        this.scene.remove(old.mesh);
      }
      const isArmor = Math.random() < 0.55;
      const g = new THREE.Group();
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(0.46, 0.22, 0.34),
        new THREE.MeshStandardMaterial({
          color: isArmor ? 0x2b7cb3 : 0xd4941d,
          emissive: isArmor ? 0x164a70 : 0x5c3e08,
          roughness: 0.4,
          metalness: 0.5,
        })
      );
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.32, 0.42, 16),
        new THREE.MeshBasicMaterial({
          color: isArmor ? 0x4da8da : 0xf0a526,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.72,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = -0.18;
      g.add(box, ring);
      g.position.set(pos.x, pos.y + 0.28, pos.z);
      this.scene.add(g);
      this.pickups.push({ mesh: g, type: isArmor ? 'armor' : 'ammo', life: 24 });
    }

    damageEnemy(enemy, rawDamage, isHeadshot, hitPoint, onKill, impulseDir = null) {
      if (!enemy || !enemy.alive) return { killed: false, armorHit: false, armorBroken: false };
      let dmg = Math.round(rawDamage);
      let armorHit = false;
      let armorBroken = false;

      if (enemy.armor > 0 && !isHeadshot) {
        armorHit = true;
        const absorbed = Math.min(enemy.armor, dmg);
        enemy.armor -= absorbed;
        dmg -= Math.round(absorbed * 0.75);
        if (enemy.armor <= 0) {
          armorBroken = true;
          this.sound.playArmorBreak();
        }
      }

      enemy.hp -= Math.max(1, dmg);
      enemy.flinchTimer = 0.16;
      enemy.hpShowTimer = 3.5;
      enemy.hpBg.visible = true;
      const totalFrac = Math.max(0, (enemy.hp + enemy.armor) / (enemy.maxHp + enemy.maxArmor));
      enemy.hpFill.scale.x = Math.max(0.001, totalFrac);
      enemy.hpFill.position.x = -(1 - totalFrac) * 0.32;
      enemy.hpFill.material.color.setHex(enemy.armor > 0 ? 0x4da8da : (enemy.cfg.isBoss ? 0xf0a526 : 0xe03e36));

      if (enemy.hp <= 0) {
        enemy.alive = false;
        enemy.deathTimer = 0;
        enemy.hpBg.visible = false;
        enemy.muzzle.visible = false;
        if (enemy.laserLine) enemy.laserLine.visible = false;
        if (impulseDir) {
          enemy.deathPush.copy(impulseDir).setY(0).normalize().multiplyScalar(isHeadshot ? 3.8 : 2.6);
        }
        // Drop tactical armor plate / ammo pouch to reward aggressive pushing!
        if (!enemy.isElevated && (enemy.cfg.isBoss || Math.random() < 0.42)) {
          this._spawnPickup(enemy.pos);
        }
        // Remove hitboxes so corpses never block subsequent shots!
        for (const hb of enemy.hitboxes) {
          const idx = this.hitboxMeshes.indexOf(hb);
          if (idx !== -1) this.hitboxMeshes.splice(idx, 1);
        }
        if (onKill) onKill(enemy, isHeadshot);
        return { killed: true, armorHit, armorBroken };
      }
      return { killed: false, armorHit, armorBroken };
    }

    applyExplosionDamage(center, radius, maxDamage, onKill) {
      let hits = 0;
      for (let i = 0; i < this.enemies.length; i++) {
        const e = this.enemies[i];
        if (!e.alive) continue;
        const d = e.pos.distanceTo(center);
        if (d < radius) {
          const falloff = 1 - d / radius;
          const dmg = maxDamage * (0.35 + 0.65 * falloff);
          this.damageEnemy(e, dmg, false, e.pos, onKill);
          hits++;
        }
      }
      return hits;
    }

    _pickCoverNear(playerPos, enemyPos) {
      const nodes = this.level.coverNodes;
      let best = null;
      let bestScore = -1e9;
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        const dPlayer = n.distanceTo(playerPos);
        const dSelf = n.distanceTo(enemyPos);
        if (dSelf < 2.5 || dSelf > 32) continue;
        // Prefer tactical engagement band 12m..28m from player
        const ideal = 19;
        const score = -Math.abs(dPlayer - ideal) - dSelf * 0.35 + (Math.random() - 0.5) * 10;
        if (score > bestScore) {
          bestScore = score;
          best = n;
        }
      }
      return best || playerPos.clone();
    }

    _moveEnemyHorizontal(e, moveVec, dt) {
      const radius = 0.48 * e.cfg.scale;
      const height = 1.75 * e.cfg.scale;

      // X step
      const oldX = e.pos.x;
      e.pos.x = Math.max(-46, Math.min(46, e.pos.x + moveVec.x * dt));
      for (let i = 0; i < this.level.colliders.length; i++) {
        const c = this.level.colliders[i];
        if (e.pos.y + height <= c.minY + 0.1 || e.pos.y >= c.maxY - 0.5) continue;
        if (e.pos.z + radius > c.minZ && e.pos.z - radius < c.maxZ &&
            e.pos.x + radius > c.minX && e.pos.x - radius < c.maxX) {
          e.pos.x = oldX;
          e.strafeDir *= -1;
          break;
        }
      }

      // Z step
      const oldZ = e.pos.z;
      e.pos.z = Math.max(-46, Math.min(46, e.pos.z + moveVec.z * dt));
      for (let i = 0; i < this.level.colliders.length; i++) {
        const c = this.level.colliders[i];
        if (e.pos.y + height <= c.minY + 0.1 || e.pos.y >= c.maxY - 0.5) continue;
        if (e.pos.x + radius > c.minX && e.pos.x - radius < c.maxX &&
            e.pos.z + radius > c.minZ && e.pos.z - radius < c.maxZ) {
          e.pos.z = oldZ;
          e.strafeDir *= -1;
          break;
        }
      }
    }

    update(dt, time, playerPos, playerEyePos, camera, onPlayerHit, onPickup) {
      // Animate & vacuum dropped tactical pickups
      for (let i = this.pickups.length - 1; i >= 0; i--) {
        const p = this.pickups[i];
        p.life -= dt;
        p.mesh.rotation.y += dt * 2.2;
        p.mesh.position.y = 0.28 + Math.sin(time * 3.8 + i) * 0.06;
        const d = Math.hypot(playerPos.x - p.mesh.position.x, playerPos.z - p.mesh.position.z);
        if (d < 1.85 && Math.abs(playerPos.y - p.mesh.position.y) < 1.4) {
          this.scene.remove(p.mesh);
          this.pickups.splice(i, 1);
          if (onPickup) onPickup(p.type);
          continue;
        }
        if (p.life <= 0) {
          this.scene.remove(p.mesh);
          this.pickups.splice(i, 1);
        }
      }

      for (let i = this.enemies.length - 1; i >= 0; i--) {
        const e = this.enemies[i];

        // Corpse fall animation & kinetic knockback
        if (!e.alive) {
          e.deathTimer += dt;
          const fall = Math.min(1, e.deathTimer / 0.36);
          e.group.rotation.x = -fall * (Math.PI / 2 - 0.08);
          if (e.deathTimer < 0.35 && e.deathPush.lengthSq() > 0.01) {
            e.pos.addScaledVector(e.deathPush, dt * (1 - fall));
            e.group.position.x = e.pos.x;
            e.group.position.z = e.pos.z;
          }
          e.group.position.y = e.pos.y + fall * 0.18;
          if (e.deathTimer > 5.5) {
            this.scene.remove(e.group);
            if (e.laserLine) this.scene.remove(e.laserLine);
            this.enemies.splice(i, 1);
          }
          continue;
        }

        // Update mini HP bar billboard
        if (e.hpShowTimer > 0) {
          e.hpShowTimer -= dt;
          e.hpBg.lookAt(camera.position);
          if (e.hpShowTimer <= 0) e.hpBg.visible = false;
        }

        // Muzzle flash fade
        if (e.muzzleTimer > 0) {
          e.muzzleTimer -= dt;
          if (e.muzzleTimer <= 0) e.muzzle.visible = false;
        }

        const toPlayer = new THREE.Vector3().subVectors(playerPos, e.pos);
        const horizDist = Math.hypot(toPlayer.x, toPlayer.z);
        const enemyEye = new THREE.Vector3(e.pos.x, e.pos.y + 1.55 * e.cfg.scale, e.pos.z);

        const canSee = horizDist < e.cfg.range && this.level.hasLineOfSight(enemyEye, playerEyePos);

        // Smoothly face player when aware/visible, otherwise movement target
        const desiredYaw = Math.atan2(toPlayer.x, toPlayer.z);
        let diff = desiredYaw - e.group.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        e.group.rotation.y += diff * Math.min(1, dt * 7.5);

        // AI Movement & Cover Strafe
        const moveVec = new THREE.Vector3();
        e.stateTimer -= dt;

        if (e.isElevated) {
          // Overwatch snipers hold elevated catwalk/watchtower & micro-strafe along X
          if (canSee) {
            moveVec.x = e.strafeDir * 0.9;
            if (e.stateTimer <= 0) {
              e.strafeDir *= -1;
              e.stateTimer = 1.6 + Math.random() * 1.4;
            }
          }
        } else if (e.cfg.id === 'breacher') {
          // Aggressive rusher flanks directly toward player
          if (horizDist > 6.5) {
            const dir = new THREE.Vector3(toPlayer.x, 0, toPlayer.z).normalize();
            const side = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(e.strafeDir * 0.45);
            moveVec.copy(dir).add(side).normalize().multiplyScalar(e.cfg.speed);
          } else {
            const side = new THREE.Vector3(-toPlayer.z, 0, toPlayer.x).normalize();
            moveVec.copy(side).multiplyScalar(e.strafeDir * e.cfg.speed * 0.85);
          }
          if (e.stateTimer <= 0) {
            e.strafeDir *= -1;
            e.stateTimer = 1.1 + Math.random();
          }
        } else {
          // Tactical Rifleman / Juggernaut / Ground Marksman
          if (!canSee || horizDist > (e.cfg.id === 'marksman' ? 42 : 24)) {
            if (!e.targetNode || e.stateTimer <= 0 || e.pos.distanceTo(e.targetNode) < 1.8) {
              e.targetNode = canSee ? this._pickCoverNear(playerPos, e.pos) : playerPos.clone();
              e.stateTimer = 2.6 + Math.random() * 2.0;
            }
            const toNode = new THREE.Vector3(e.targetNode.x - e.pos.x, 0, e.targetNode.z - e.pos.z);
            if (toNode.lengthSq() > 1.2) {
              moveVec.copy(toNode.normalize()).multiplyScalar(e.cfg.speed);
            }
          } else {
            // In firing range with sightline: tactical strafe
            const side = new THREE.Vector3(-toPlayer.z, 0, toPlayer.x).normalize();
            moveVec.copy(side).multiplyScalar(e.strafeDir * e.cfg.speed * 0.62);
            if (horizDist < 9) {
              moveVec.addScaledVector(new THREE.Vector3(toPlayer.x, 0, toPlayer.z).normalize(), -e.cfg.speed * 0.4);
            }
            if (e.stateTimer <= 0) {
              e.strafeDir *= -1;
              e.stateTimer = 1.4 + Math.random() * 1.4;
            }
          }
        }

        const speedSq = moveVec.x * moveVec.x + moveVec.z * moveVec.z;
        if (speedSq > 0.05) {
          this._moveEnemyHorizontal(e, moveVec, dt);
          e.walkPhase += dt * Math.sqrt(speedSq) * 2.4;
          e.legL.rotation.x = Math.sin(e.walkPhase) * 0.55;
          e.legR.rotation.x = -Math.sin(e.walkPhase) * 0.55;
        } else {
          e.legL.rotation.x *= 0.85;
          e.legR.rotation.x *= 0.85;
        }

        // Flinch reaction when hit
        if (e.flinchTimer > 0) {
          e.flinchTimer -= dt;
          e.torso.rotation.x = -0.22 * (e.flinchTimer / 0.14);
        } else {
          e.torso.rotation.x = 0;
        }

        e.group.position.copy(e.pos);

        // Combat Firing Logic & Marksman Laser Sight
        if (canSee) {
          const muzzlePos = new THREE.Vector3();
          e.muzzle.getWorldPosition(muzzlePos);

          if (e.cfg.laser && e.laserLine) {
            e.sniperCharge += dt;
            e.laserLine.visible = true;
            const posAttr = e.laserLine.geometry.attributes.position;
            posAttr.setXYZ(0, muzzlePos.x, muzzlePos.y, muzzlePos.z);
            // Slightly track toward player chest
            const aimPt = playerEyePos.clone().add(new THREE.Vector3(0, -0.25, 0));
            posAttr.setXYZ(1, aimPt.x, aimPt.y, aimPt.z);
            posAttr.needsUpdate = true;

            if (e.sniperCharge >= 1.15) {
              e.sniperCharge = -0.65; // Cooldown pause
              this._fireEnemyShot(e, muzzlePos, playerEyePos, horizDist, time, onPlayerHit);
            }
          } else {
            e.shotTimer -= dt;
            if (e.shotTimer <= 0) {
              if (e.burstLeft <= 0) {
                e.burstLeft = e.cfg.burstMin + Math.floor(Math.random() * (e.cfg.burstMax - e.cfg.burstMin + 1));
              }
              this._fireEnemyShot(e, muzzlePos, playerEyePos, horizDist, time, onPlayerHit);
              e.burstLeft--;
              e.shotTimer = e.burstLeft > 0 ? e.cfg.fireRate : (e.cfg.burstPause * (0.8 + Math.random() * 0.45));
            }
          }
        } else {
          if (e.laserLine) e.laserLine.visible = false;
          e.sniperCharge = Math.max(0, e.sniperCharge - dt * 1.5);
        }
      }
    }

    _fireEnemyShot(e, muzzlePos, playerEyePos, dist, time, onPlayerHit) {
      e.muzzle.visible = true;
      e.muzzleTimer = 0.055;
      e.lastFiredTime = time;
      this.sound.playGunshot(e.cfg.id === 'marksman' ? 'm110' : 'enemy', dist);

      // Compute aim direction with fair distance-based inaccuracy
      const target = playerEyePos.clone();
      target.y -= 0.25;
      const spread = e.cfg.accuracy * (1 + dist * 0.015);
      const aimOffset = new THREE.Vector3(
        (Math.random() - 0.5) * spread * dist * 1.5,
        (Math.random() - 0.5) * spread * dist * 1.1,
        (Math.random() - 0.5) * spread * dist * 1.5
      );
      const endPt = target.clone().add(aimOffset);
      this.vfx.spawnTracer(muzzlePos, endPt, true);

      // Hit probability check based on miss offset from player torso radius
      const missDist = aimOffset.length();
      const hitRadius = e.cfg.id === 'marksman' ? 0.62 : 0.72;
      if (missDist < hitRadius && onPlayerHit) {
        onPlayerHit(e.cfg.damage, e.pos.clone(), e.cfg.name);
      }
    }
  }

  window.BSZ.ARCHETYPES = ARCHETYPES;
  window.BSZ.EnemyManager = EnemyManager;
})();
