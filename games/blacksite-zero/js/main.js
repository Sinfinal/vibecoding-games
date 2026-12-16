/**
 * BLACKSITE: ZERO HOUR — Core Tactical FPS Engine
 * Ties together PBR Three.js Renderer, COD Movement (Sprint/Crouch/Slide/Jump/Wall-Slide),
 * Gunplay Ballistics, 3 COD Killstreaks (UAV / Precision Airstrike / Gunship),
 * 3-Stage Tactical Assault Campaign + Endless Wave Survival, and After-Action Report.
 */
(function () {
  window.BSZ = window.BSZ || {};

  class BlacksiteGame {
    constructor() {
      this.canvas = document.getElementById('game-canvas');
      this.state = 'menu'; // 'menu' | 'playing' | 'paused' | 'victory' | 'gameover'
      this.mode = 'campaign'; // 'campaign' | 'survival'

      // Settings (persisted in localStorage)
      this.settings = Object.assign({
        sensitivity: 1.0,
        fov: 78,
        volume: 0.75,
        quality: 'high',
        invertY: false,
      }, this._loadSettings());

      // Three.js Core
      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(this.settings.fov, window.innerWidth / window.innerHeight, 0.05, 360);
      this.scene.add(this.camera);

      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: true,
        powerPreference: 'high-performance',
      });
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      if ('outputColorSpace' in this.renderer && THREE.SRGBColorSpace) {
        this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      } else if (THREE.sRGBEncoding !== undefined) {
        this.renderer.outputEncoding = THREE.sRGBEncoding;
      }
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.18;
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      // Subsystems
      this.sound = new BSZ.SoundEngine();
      this.mats = BSZ.Textures.createMaterialLibrary();
      BSZ.Textures.createSkyAndEnv(this.renderer, this.scene);
      this.level = new BSZ.CompoundLevel(this.scene, this.mats);
      this.vfx = new BSZ.VFXManager(this.scene, this.mats);
      this.weapons = new BSZ.WeaponSystem(this.camera, this.scene, this.mats, this.sound, this.vfx);
      this.ai = new BSZ.EnemyManager(this.scene, this.level, this.sound, this.vfx);
      this.hud = new BSZ.HUDController();
      this.raycaster = new THREE.Raycaster();

      // Overhead Orbiting Gunship Model (hidden until [7] Killstreak active!)
      this._buildGunshipVisual();

      // Player Physics & Vitals
      this.playerPos = new THREE.Vector3(0, 0, 39);
      this.playerVel = new THREE.Vector3();
      this.yaw = 0;
      this.pitch = 0;
      this.eyeHeight = 1.66;
      this.isGrounded = true;
      this.isOnMetal = false;
      this.isCrouching = false;
      this.isSprinting = false;
      this.slideTimer = 0;
      this.slideDir = new THREE.Vector3();
      this.footstepTimer = 0;
      this.screenShake = 0;
      this.fovPunch = 0;
      this.camRoll = 0;

      this.hp = 100;
      this.maxHp = 100;
      this.armor = 75;
      this.maxArmor = 100;
      this.stims = 2;
      this.lastDamageTime = -10;

      // Combat Stats & COD Streaks
      this.score = 0;
      this.kills = 0;
      this.headshots = 0;
      this.shotsFired = 0;
      this.shotsHit = 0;
      this.streak = 0;
      this.bestStreak = 0;
      this.multiKillCount = 0;
      this.multiKillTimer = 0;
      this.firstBloodDone = false;
      this.matchElapsed = 0;

      // COD Killstreaks ([5] UAV @3, [6] Precision Airstrike @5, [7] Gunship @7)
      this.killstreaks = {
        uavReady: false,
        uavTimer: 0,
        airstrikeReady: false,
        gunshipReady: false,
        gunshipTimer: 0,
        gunshipFireTimer: 0,
        nextThresholdBase: 0,
      };
      this.airstrikeQueue = [];

      // Mission & Wave State
      this.campaignStage = 0;
      this.stageProgress = 0;
      this.stageReinforceTimer = 0;
      this.objectivePos = null;
      this.objectiveLabel = '';
      this.waveNumber = 1;
      this.waveCooldown = 0;
      this.pendingSpawns = [];

      // Input state
      this.keys = {};
      this.mouseDown = false;
      this.mouseJustPressed = false;
      this.clock = new THREE.Clock();
      this.elapsed = 0;
      this.pointerLocked = false;

      this._applyQuality();
      this._bindEvents();
      this._syncSettingsUI();
      this._updateBestScoreUI();
      this._animate();
    }

    _buildGunshipVisual() {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.4, 7.6), this.mats.steelDark);
      const wing = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.25, 1.4), this.mats.steelBeam);
      wing.position.set(0, -0.1, -0.4);
      const rotor = new THREE.Mesh(new THREE.BoxGeometry(9.5, 0.12, 0.45), this.mats.gunPolymer);
      rotor.position.set(0, 1.1, 0);
      const navLight = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff3b30 }));
      navLight.position.set(0, -0.8, 0);
      g.add(body, wing, rotor, navLight);
      g.visible = false;
      this.scene.add(g);
      this.gunshipMesh = g;
      this.gunshipRotor = rotor;
    }

    _loadSettings() {
      try {
        return JSON.parse(localStorage.getItem('bsz_settings_v1') || '{}');
      } catch (e) {
        return {};
      }
    }

    _saveSettings() {
      try {
        localStorage.setItem('bsz_settings_v1', JSON.stringify(this.settings));
      } catch (e) {}
    }

    _updateBestScoreUI() {
      const bestEl = document.getElementById('best-score-badge');
      if (!bestEl) return;
      const best = Number(localStorage.getItem('bsz_best_score') || 0);
      bestEl.textContent = best > 0 ? `最高战绩 ${best.toLocaleString()} PTS` : '首次部署 READY';
    }

    _applyQuality() {
      const q = this.settings.quality;
      const dpr = window.devicePixelRatio || 1;
      if (q === 'low') {
        this.renderer.setPixelRatio(Math.min(dpr, 1.0));
        this.renderer.shadowMap.enabled = false;
      } else if (q === 'medium') {
        this.renderer.setPixelRatio(Math.min(dpr, 1.4));
        this.renderer.shadowMap.enabled = true;
      } else {
        this.renderer.setPixelRatio(Math.min(dpr, 2.0));
        this.renderer.shadowMap.enabled = true;
      }
      this.sound.setVolume(this.settings.volume);
    }

    _syncSettingsUI() {
      const sens = document.getElementById('set-sens');
      const fov = document.getElementById('set-fov');
      const vol = document.getElementById('set-vol');
      const qual = document.getElementById('set-quality');
      const inv = document.getElementById('set-invert');
      if (sens) {
        sens.value = this.settings.sensitivity;
        document.getElementById('val-sens').textContent = this.settings.sensitivity.toFixed(2);
      }
      if (fov) {
        fov.value = this.settings.fov;
        document.getElementById('val-fov').textContent = `${this.settings.fov}°`;
      }
      if (vol) {
        vol.value = Math.round(this.settings.volume * 100);
        document.getElementById('val-vol').textContent = `${Math.round(this.settings.volume * 100)}%`;
      }
      if (qual) qual.value = this.settings.quality;
      if (inv) inv.checked = this.settings.invertY;
    }

    _bindEvents() {
      window.addEventListener('resize', () => {
        this.camera.aspect = window.innerWidth / window.innerHeight;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(window.innerWidth, window.innerHeight);
      });

      document.addEventListener('pointerlockchange', () => {
        this.pointerLocked = document.pointerLockElement === this.canvas;
        if (!this.pointerLocked && this.state === 'playing') {
          this.pauseGame();
        }
      });

      window.addEventListener('keydown', (e) => {
        if (['Space', 'ArrowUp', 'ArrowDown', 'Tab'].includes(e.code)) {
          if (this.state === 'playing') e.preventDefault();
        }
        const wasDown = !!this.keys[e.code];
        this.keys[e.code] = true;

        if (this.state !== 'playing') {
          if (e.code === 'Escape' && this.state === 'paused') {
            this.resumeGame();
          }
          return;
        }

        if (!wasDown) {
          if (e.code === 'Digit1') this.weapons.selectWeapon(0);
          else if (e.code === 'Digit2') this.weapons.selectWeapon(1);
          else if (e.code === 'Digit3') this.weapons.selectWeapon(2);
          else if (e.code === 'Digit4') this.weapons.selectWeapon(3);
          else if (e.code === 'KeyR') this.weapons.startReload();
          else if (e.code === 'KeyG') this._throwGrenade();
          else if (e.code === 'KeyQ') this._useMedStim();
          else if (e.code === 'KeyV' || e.code === 'KeyF') this._doKnifeAttack();
          else if (e.code === 'KeyE') this._tryInteract();
          else if (e.code === 'Digit5') this._activateUAV();
          else if (e.code === 'Digit6') this._activateAirstrike();
          else if (e.code === 'Digit7') this._activateGunship();
          else if (e.code === 'KeyC' || e.code === 'ControlLeft') {
            // COD Tactical Slide if sprinting on ground!
            const hSpd = Math.hypot(this.playerVel.x, this.playerVel.z);
            if (this.isGrounded && this.isSprinting && hSpd > 6.2 && this.slideTimer <= 0) {
              this.slideTimer = 0.56;
              this.slideDir.set(this.playerVel.x, 0, this.playerVel.z).normalize();
              this.sound.playSlide();
            }
          }
        }
      });

      window.addEventListener('keyup', (e) => {
        this.keys[e.code] = false;
      });

      window.addEventListener('mousemove', (e) => {
        if (!this.pointerLocked || this.state !== 'playing') return;
        const sens = 0.0021 * this.settings.sensitivity * (this.weapons.adsAlpha > 0.5 ? (this.weapons.current.def.useScopeOverlay ? 0.35 : 0.65) : 1.0);
        const dx = Math.max(-140, Math.min(140, e.movementX));
        const dy = Math.max(-140, Math.min(140, e.movementY));
        this.yaw -= dx * sens;
        this.pitch -= dy * sens * (this.settings.invertY ? -1 : 1);
        this.pitch = Math.max(-1.46, Math.min(1.46, this.pitch));
        this.weapons.addMouseSway(dx, dy);
      });

      window.addEventListener('mousedown', (e) => {
        if (this.state !== 'playing') return;
        if (!this.pointerLocked) {
          this._requestLock();
          return;
        }
        if (e.button === 0) {
          this.mouseDown = true;
          this.mouseJustPressed = true;
        } else if (e.button === 2) {
          this.weapons.isADS = true;
        }
      });

      window.addEventListener('mouseup', (e) => {
        if (e.button === 0) this.mouseDown = false;
        else if (e.button === 2) this.weapons.isADS = false;
      });

      window.addEventListener('contextmenu', (e) => e.preventDefault());

      window.addEventListener('wheel', (e) => {
        if (this.state !== 'playing' || !this.pointerLocked) return;
        const dir = e.deltaY > 0 ? 1 : -1;
        const next = (this.weapons.currentIndex + dir + this.weapons.weapons.length) % this.weapons.weapons.length;
        this.weapons.selectWeapon(next);
      }, { passive: true });

      // Menu & Pause UI Buttons
      document.getElementById('btn-start-campaign').addEventListener('click', () => this.startGame('campaign'));
      document.getElementById('btn-start-survival').addEventListener('click', () => this.startGame('survival'));
      document.getElementById('btn-resume').addEventListener('click', () => this.resumeGame());
      document.getElementById('btn-restart').addEventListener('click', () => this.startGame(this.mode));
      document.getElementById('btn-back-menu').addEventListener('click', () => this.returnToMenu());
      document.getElementById('btn-end-retry').addEventListener('click', () => this.startGame(this.mode));
      document.getElementById('btn-end-menu').addEventListener('click', () => this.returnToMenu());

      // Live Settings Controls
      document.getElementById('set-sens').addEventListener('input', (e) => {
        this.settings.sensitivity = parseFloat(e.target.value);
        document.getElementById('val-sens').textContent = this.settings.sensitivity.toFixed(2);
        this._saveSettings();
      });
      document.getElementById('set-fov').addEventListener('input', (e) => {
        this.settings.fov = parseInt(e.target.value, 10);
        document.getElementById('val-fov').textContent = `${this.settings.fov}°`;
        this._saveSettings();
      });
      document.getElementById('set-vol').addEventListener('input', (e) => {
        this.settings.volume = parseInt(e.target.value, 10) / 100;
        document.getElementById('val-vol').textContent = `${e.target.value}%`;
        this.sound.setVolume(this.settings.volume);
        this._saveSettings();
      });
      document.getElementById('set-quality').addEventListener('change', (e) => {
        this.settings.quality = e.target.value;
        this._applyQuality();
        this._saveSettings();
      });
      document.getElementById('set-invert').addEventListener('change', (e) => {
        this.settings.invertY = e.target.checked;
        this._saveSettings();
      });
    }

    _requestLock() {
      try {
        const res = this.canvas.requestPointerLock();
        if (res && typeof res.catch === 'function') res.catch(() => {});
      } catch (e) {}
    }

    _setOverlay(id) {
      for (const elId of ['menu-overlay', 'pause-overlay', 'end-overlay']) {
        const el = document.getElementById(elId);
        if (el) el.classList.toggle('hidden', elId !== id);
      }
    }

    startGame(mode) {
      this.sound.init();
      this.mode = mode;
      this.state = 'playing';
      this._setOverlay(null);
      this.hud.showHUD(true);

      // Reset player & world
      this.playerPos.set(0, 0, 39);
      this.playerVel.set(0, 0, 0);
      this.yaw = 0;
      this.pitch = 0;
      this.hp = 100;
      this.armor = 75;
      this.stims = 2;
      this.slideTimer = 0;
      this.screenShake = 0;
      this.fovPunch = 0;

      this.score = 0;
      this.kills = 0;
      this.headshots = 0;
      this.shotsFired = 0;
      this.shotsHit = 0;
      this.streak = 0;
      this.bestStreak = 0;
      this.multiKillCount = 0;
      this.multiKillTimer = 0;
      this.firstBloodDone = false;
      this.matchElapsed = 0;
      this.killstreaks = {
        uavReady: false, uavTimer: 0,
        airstrikeReady: false,
        gunshipReady: false, gunshipTimer: 0, gunshipFireTimer: 0,
        nextThresholdBase: 0,
      };
      this.airstrikeQueue.length = 0;
      this.gunshipMesh.visible = false;

      this.weapons.resetAll();
      this.ai.clearAll();
      this.level.resetBarrelsAndInteractables();

      if (mode === 'campaign') {
        this._startCampaignStage(1);
      } else {
        this.waveNumber = 0;
        this.waveCooldown = 0.5;
        this.objectivePos = null;
        this.hud.showRadio('战术指挥部 // OVERWATCH', '无尽生存演习启动。善用滑铲机动、油桶爆破与 [5][6][7] 连杀支援！', 5.2);
        this.sound.playRadioBeep('info');
      }

      this._requestLock();
    }

    pauseGame() {
      if (this.state !== 'playing') return;
      this.state = 'paused';
      this.mouseDown = false;
      this.weapons.isADS = false;
      this._setOverlay('pause-overlay');
    }

    resumeGame() {
      if (this.state !== 'paused') return;
      this.state = 'playing';
      this._setOverlay(null);
      this._requestLock();
    }

    returnToMenu() {
      this.state = 'menu';
      this.mouseDown = false;
      this.weapons.isADS = false;
      this.hud.showHUD(false);
      this._setOverlay('menu-overlay');
      this._updateBestScoreUI();
      if (document.pointerLockElement) document.exitPointerLock();
    }

    _endMatch(victory) {
      this.state = victory ? 'victory' : 'gameover';
      this.mouseDown = false;
      this.weapons.isADS = false;
      this.hud.showHUD(false);
      if (document.pointerLockElement) document.exitPointerLock();

      const prevBest = Number(localStorage.getItem('bsz_best_score') || 0);
      if (this.score > prevBest) localStorage.setItem('bsz_best_score', String(this.score));

      const acc = this.shotsFired > 0 ? Math.round((this.shotsHit / this.shotsFired) * 100) : 0;
      const hsRate = this.kills > 0 ? Math.round((this.headshots / this.kills) * 100) : 0;
      const mins = Math.floor(this.matchElapsed / 60);
      const secs = Math.floor(this.matchElapsed % 60);

      let rank = 'C';
      if (victory && this.score >= 3800) rank = 'S';
      else if (this.score >= 2800) rank = 'A';
      else if (this.score >= 1600) rank = 'B';

      document.getElementById('end-title').textContent = victory ? '行动圆满完成 // MISSION ACCOMPLISHED' : '行动中止 // K.I.A.';
      document.getElementById('end-title').className = victory ? 'end-title win' : 'end-title lose';
      document.getElementById('end-rank').textContent = rank;
      document.getElementById('aar-score').textContent = this.score.toLocaleString();
      document.getElementById('aar-kills').textContent = `${this.kills} (${hsRate}% 爆头)`;
      document.getElementById('aar-acc').textContent = `${acc}%`;
      document.getElementById('aar-streak').textContent = `${this.bestStreak} 连杀`;
      document.getElementById('aar-time').textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

      this._setOverlay('end-overlay');
    }

    // =========================================================================
    // CAMPAIGN 3-STAGE OPERATION & SURVIVAL WAVE DIRECTOR
    // =========================================================================
    _spawnSquad(zoneName, composition, hpMult = 1.0) {
      const pts = this.level.spawnZones[zoneName] || this.level.spawnZones.hangar;
      composition.forEach((type, idx) => {
        const pt = pts[idx % pts.length].clone();
        if (pt.y < 0.5) {
          pt.x += (Math.random() - 0.5) * 2.2;
          pt.z += (Math.random() - 0.5) * 2.2;
        }
        this.ai.spawn(type, pt, hpMult);
      });
    }

    _startCampaignStage(stage) {
      this.campaignStage = stage;
      this.stageProgress = 0;
      this.stageReinforceTimer = 8;

      if (stage === 1) {
        this.objectivePos = this.level.terminals.A.position.clone();
        this.objectiveLabel = '终端机 A · 突破机库';
        this._spawnSquad('courtyard', ['rifleman', 'rifleman', 'breacher', 'rifleman', 'marksman'], 1.0);
        this._spawnSquad('hangar', ['rifleman', 'breacher', 'marksman'], 1.0);
        this.hud.showRadio('指挥官 // OVERLORD', '阶段 1/3：清剿庭院守军并突入中央机库，按 [E] 接入终端机 A！注意高台狙击红线。', 5.8);
        this.sound.playRadioBeep('info');
      } else if (stage === 2) {
        this.objectivePos = this.level.terminals.B.position.clone();
        this.objectiveLabel = '服务器主核 B · 坚守解密';
        this._spawnSquad('bunker', ['breacher', 'rifleman', 'rifleman', 'breacher'], 1.08);
        this._spawnSquad('hangar', ['rifleman', 'marksman'], 1.08);
        this.hud.showRadio('指挥官 // OVERLORD', '阶段 2/3：机库大门已解锁！前往西侧服务器地堡按 [E] 启动核心解密，并在区域内坚守至 100%！', 6.0);
        this.sound.playRadioBeep('complete');
      } else if (stage === 3) {
        this.objectivePos = new THREE.Vector3(6, 1.5, -30);
        this.objectiveLabel = '北侧停机坪 · 击杀重装 HVT 并撤离';
        this._spawnSquad('helipad', ['juggernaut', 'rifleman', 'breacher', 'rifleman', 'marksman', 'breacher'], 1.15);
        this.hud.showRadio('警告 // QRF ALERT', '阶段 3/3：敌方重装机枪手 [HVT] 已抵达停机坪！消灭重装头目并清理残敌完成撤离！', 6.2);
        this.sound.playRadioBeep('alert');
      }
    }

    _spawnNextSurvivalWave() {
      this.waveNumber++;
      const w = this.waveNumber;
      const hpMult = 1 + (w - 1) * 0.14;
      const zones = ['courtyard', 'hangar', 'bunker', 'helipad'];
      const total = Math.min(14, 5 + w * 2);

      for (let i = 0; i < total; i++) {
        const zone = zones[(i + w) % zones.length];
        const pts = this.level.spawnZones[zone];
        const pt = pts[Math.floor(Math.random() * pts.length)].clone();
        if (pt.y < 0.5) {
          pt.x += (Math.random() - 0.5) * 2.5;
          pt.z += (Math.random() - 0.5) * 2.5;
        }
        let type = 'rifleman';
        if (i === 0 && w % 3 === 0) type = 'juggernaut';
        else if (pt.y > 2.0 || (i % 5 === 4 && w >= 2)) type = 'marksman';
        else if (i % 3 === 1) type = 'breacher';
        this.ai.spawn(type, pt, hpMult);
      }

      this.hud.showMedal(`第 ${w} 波敌军突袭`, `敌军人数 ${total} · 战斗强度 ×${hpMult.toFixed(2)}`);
      this.hud.showRadio('生存演习 // SURVIVAL', `第 ${w} 波 QRF 快速反应部队正在包围复合体！`, 4.2);
      this.sound.playRadioBeep('alert');
    }

    _updateMissionLogic(dt) {
      const alive = this.ai.getAliveCount();

      if (this.mode === 'campaign') {
        if (this.campaignStage === 1) {
          const termA = this.level.terminals.A;
          this.hud.updateMission(
            '阶段 1/3 · 突袭机库节点',
            termA.completed ? '终端已接入！' : '突破庭院与机库，靠近终端机 A 按 [E] 接入情报',
            null,
            '战役 STAGE 1',
            this.score,
            this.streak,
            alive,
            this.ai.getActiveBoss()
          );
          if (termA.completed) {
            this.score += 350;
            this.hud.pushScorePop(350, '目标达成 · 终端 A', 'gold');
            this._startCampaignStage(2);
          }
        } else if (this.campaignStage === 2) {
          const termB = this.level.terminals.B;
          if (!termB.started) {
            this.hud.updateMission(
              '阶段 2/3 · 服务器核心解密',
              '突入西侧服务器地堡，按 [E] 启动主核解密程序',
              0,
              '战役 STAGE 2',
              this.score,
              this.streak,
              alive,
              this.ai.getActiveBoss()
            );
          } else {
            const distToB = this.playerPos.distanceTo(termB.position);
            const inRange = distToB < 13.5;
            if (inRange) {
              this.stageProgress = Math.min(100, this.stageProgress + dt * 6.2);
            }
            // Spawn periodic QRF defenders while decrypting
            this.stageReinforceTimer -= dt;
            if (this.stageReinforceTimer <= 0 && alive < 7) {
              this.stageReinforceTimer = 8.5;
              this._spawnSquad('hangar', ['breacher', 'rifleman', 'rifleman'], 1.05);
            }
            this.hud.updateMission(
              '阶段 2/3 · 坚守服务器主核',
              inRange ? `正在解密核心数据 (${Math.floor(this.stageProgress)}%) — 击退反扑敌军！` : '警告：已离开解密范围！请返回服务器地堡！',
              this.stageProgress,
              '战役 STAGE 2',
              this.score,
              this.streak,
              alive,
              this.ai.getActiveBoss()
            );
            if (this.stageProgress >= 100) {
              termB.completed = true;
              termB.screenMat.color.setHex(0x22e58b);
              this.score += 500;
              this.hud.pushScorePop(500, '主核解密完成', 'gold');
              this._startCampaignStage(3);
            }
          }
        } else if (this.campaignStage === 3) {
          const boss = this.ai.getActiveBoss();
          const distPad = Math.hypot(this.playerPos.x - 6, this.playerPos.z + 30);
          const readyExtract = !boss && alive === 0;
          if (readyExtract && distPad < 10.5) {
            this.stageProgress = Math.min(100, this.stageProgress + dt * 28);
          }
          const desc = boss
            ? '击杀重装机枪手 [HVT] 并肃清停机坪周边敌军！'
            : (alive > 0
              ? `重装 HVT 已阵亡！肃清剩余 ${alive} 名残敌后登机撤离`
              : (distPad < 10.5 ? `撤离直升机降落中 (${Math.floor(this.stageProgress)}%)...` : '区域已肃清！前往停机坪中央 H 标记撤离！'));
          this.hud.updateMission(
            '阶段 3/3 · 猎杀 HVT & 停机坪撤离',
            desc,
            readyExtract ? this.stageProgress : null,
            '战役 FINAL',
            this.score,
            this.streak,
            alive,
            boss
          );
          if (this.stageProgress >= 100) {
            this.score += 1000;
            this.sound.playRadioBeep('complete');
            this._endMatch(true);
          }
        }
      } else {
        // Endless Survival Mode
        if (alive === 0) {
          this.waveCooldown -= dt;
          if (this.waveCooldown <= 0) {
            if (this.waveNumber > 0) {
              this.score += this.waveNumber * 250;
              this.hud.pushScorePop(this.waveNumber * 250, `第 ${this.waveNumber} 波清空奖励`, 'gold');
              this.stims = Math.min(3, this.stims + 1);
            }
            this._spawnNextSurvivalWave();
            this.waveCooldown = 3.2;
          }
        }
        this.hud.updateMission(
          `生存演习 · 第 ${Math.max(1, this.waveNumber)} 波`,
          alive > 0 ? `肃清复合体内敌方小队（剩余 ${alive} 人），利用补给箱与连杀支援` : `下一波敌军即将部署 (${Math.ceil(Math.max(0, this.waveCooldown))}s)...`,
          null,
          `WAVE ${Math.max(1, this.waveNumber)}`,
          this.score,
          this.streak,
          alive,
          this.ai.getActiveBoss()
        );
      }
    }

    // =========================================================================
    // COMBAT, EXPLOSIONS, INTERACTIONS & COD KILLSTREAKS
    // =========================================================================
    _onEnemyKilled(enemy, isHeadshot, isExplosion = false) {
      this.kills++;
      this.streak++;
      if (this.streak > this.bestStreak) this.bestStreak = this.streak;
      if (isHeadshot) this.headshots++;

      // Base score + stylish COD bonuses
      let pts = enemy.cfg.score;
      const dist = this.playerPos.distanceTo(enemy.pos);
      const isSlideKill = this.slideTimer > 0;

      if (!this.firstBloodDone) {
        this.firstBloodDone = true;
        pts += 100;
        this.hud.showMedal('首杀 FIRST BLOOD', '+100 战术先手奖励');
      }

      if (isExplosion) {
        this.hud.pushScorePop(pts, `爆破击杀 · ${enemy.cfg.name}`, 'gold');
      } else if (isHeadshot) {
        pts += 50;
        this.hud.pushScorePop(pts, `精准爆头 · ${enemy.cfg.name}`, 'head');
      } else {
        this.hud.pushScorePop(pts, `击杀 · ${enemy.cfg.name}`, 'normal');
      }

      if (isSlideKill) {
        pts += 40;
        this.hud.pushScorePop(40, '滑铲击杀 LOW BLOW', 'gold');
      }
      if (dist > 34 && !isExplosion) {
        pts += 50;
        this.hud.pushScorePop(50, `远程狙杀 ${Math.round(dist)}m`, 'gold');
      }

      this.score += pts;
      this.hud.pushKillFeed(enemy.cfg.name, isExplosion ? 'M67 / 油桶' : this.weapons.current.def.name, isHeadshot, isExplosion);

      // Multi-kill tracker (within 3.4s window)
      this.multiKillCount++;
      this.multiKillTimer = 3.4;
      if (this.multiKillCount === 2) {
        this.score += 75;
        this.hud.showMedal('双杀 DOUBLE KILL', '+75 连击火力奖励');
      } else if (this.multiKillCount === 3) {
        this.score += 150;
        this.hud.showMedal('三杀 TRIPLE KILL', '+150 战术压制');
      } else if (this.multiKillCount >= 4) {
        this.score += 250;
        this.hud.showMedal(`疯狂 ${this.multiKillCount} 连杀 FURY`, '+250 势不可挡');
      }

      // Check COD Killstreak Unlocks (cycles every 7 kills so you can chain endlessly!)
      const rel = this.streak - this.killstreaks.nextThresholdBase;
      if (rel === 3 && !this.killstreaks.uavReady) {
        this.killstreaks.uavReady = true;
        this.sound.playKillstreakReady();
        this.hud.showMedal('连杀奖励就绪 · UAV 侦察机', '按 [5] 部署全图实时雷达透视');
      } else if (rel === 5 && !this.killstreaks.airstrikeReady) {
        this.killstreaks.airstrikeReady = true;
        this.sound.playKillstreakReady();
        this.hud.showMedal('连杀奖励就绪 · 精确制导空袭', '按 [6] 呼叫双机地毯式空袭轰炸');
      } else if (rel >= 7 && !this.killstreaks.gunshipReady) {
        this.killstreaks.gunshipReady = true;
        this.killstreaks.nextThresholdBase = this.streak;
        this.sound.playKillstreakReady();
        this.hud.showMedal('终极连杀就绪 · 武装直升机支援', '按 [7] 呼叫高空盘旋机炮火力压制');
      }
    }

    _triggerExplosion(pos, radius = 9.5, maxDmg = 210) {
      this.vfx.spawnExplosion(pos);
      const dPlayer = this.playerPos.distanceTo(pos);
      this.sound.playExplosion(dPlayer);

      // Heavy COD concussion screen shake
      const shakePower = Math.max(0, 1 - dPlayer / 28);
      this.screenShake = Math.max(this.screenShake, shakePower * 0.65);

      // Splash damage to enemies
      const hits = this.ai.applyExplosionDamage(pos, radius, maxDmg, (enemy) => {
        this._onEnemyKilled(enemy, false, true);
      });
      if (hits > 0) {
        this.hud.triggerHitmarker(false, true, false, false);
        this.sound.playHitmarker(false, true);
      }

      // Chain-detonate nearby explosive barrels!
      for (const b of this.level.barrels) {
        if (!b.exploded && b.position.distanceTo(pos) < radius * 0.72) {
          setTimeout(() => {
            this.level.damageBarrel(b, 999, (bp) => this._triggerExplosion(bp, 9.5, 210));
          }, 120);
        }
      }

      // Self-damage if standing too close
      if (dPlayer < radius * 0.65) {
        const selfDmg = Math.round((1 - dPlayer / (radius * 0.65)) * 42);
        this._damagePlayer(selfDmg, pos);
      }
    }

    _damagePlayer(amount, sourcePos) {
      if (this.state !== 'playing' || amount <= 0) return;
      this.lastDamageTime = this.elapsed;
      this.sound.playPlayerDamage();
      this.hud.triggerDamageFlash(sourcePos);
      this.screenShake = Math.max(this.screenShake, 0.16);

      // Armor absorbs 65% of incoming fire
      if (this.armor > 0) {
        const absorb = Math.min(this.armor, amount * 0.65);
        this.armor = Math.max(0, this.armor - absorb);
        amount -= absorb;
      }
      this.hp = Math.max(0, this.hp - amount);
      if (this.hp <= 0) {
        this._endMatch(false);
      }
    }

    _handlePlayerFire() {
      const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
      const res = this.weapons.tryFire(horizSpeed > 0.6, this.isCrouching, this.isSprinting);
      if (!res) return;

      const { rays, def } = res;
      this.shotsFired++;
      // Subtle COD firing FOV kick & camera roll snap
      this.fovPunch = Math.min(2.6, this.fovPunch + (def.id === 'm870' ? 2.0 : def.id === 'm110' ? 1.8 : 0.65));
      this.camRoll += (Math.random() - 0.5) * (def.id === 'm870' ? 0.028 : 0.011);

      let anyHit = false;
      let anyHead = false;
      let anyKill = false;
      let anyArmorHit = false;
      let anyArmorBreak = false;

      const targets = [...this.ai.hitboxMeshes, ...this.level.shootables];

      for (let i = 0; i < rays.length; i++) {
        const r = rays[i];
        this.raycaster.set(r.origin, r.dir);
        this.raycaster.near = 0.08;
        this.raycaster.far = def.range;

        const hits = this.raycaster.intersectObjects(targets, false);
        if (hits.length > 0) {
          const hit = hits[0];
          const obj = hit.object;
          const normal = hit.face ? hit.face.normal.clone().transformDirection(obj.matrixWorld) : null;

          if (i === 0 || def.pellets === 1) {
            this.vfx.spawnTracer(r.muzzleWorld, hit.point, false);
          }

          if (obj.userData && obj.userData.enemyRef) {
            const enemy = obj.userData.enemyRef;
            const isHead = obj.userData.hitZone === 'head';
            // Distance damage falloff for shotgun
            let dmg = def.damage;
            if (def.id === 'm870' && hit.distance > 14) {
              dmg *= Math.max(0.35, 1 - (hit.distance - 14) / 30);
            }
            if (isHead) dmg *= def.headMult;

            const outcome = this.ai.damageEnemy(enemy, dmg, isHead, hit.point, (e, hs) => {
              this._onEnemyKilled(e, hs, false);
            }, r.dir);

            anyHit = true;
            if (isHead) anyHead = true;
            if (outcome.killed) anyKill = true;
            if (outcome.armorHit) anyArmorHit = true;
            if (outcome.armorBroken) {
              anyArmorBreak = true;
              this.hud.pushScorePop(35, '护甲击碎 ARMOR BREAK', 'armor');
            }
            this.vfx.spawnImpact(hit.point, normal, 'enemy');
          } else if (obj.userData && obj.userData.materialType === 'barrel') {
            this.vfx.spawnImpact(hit.point, normal, 'metal');
            this.sound.playImpact('metal', hit.distance);
            this.level.damageBarrel(obj.userData.barrelRef, def.damage, (bp) => {
              this._triggerExplosion(bp, 9.5, 220);
            });
          } else {
            const matType = (obj.userData && obj.userData.materialType) || 'concrete';
            this.vfx.spawnImpact(hit.point, normal, matType);
            if (i === 0) this.sound.playImpact(matType, hit.distance);
          }
        } else if (i === 0) {
          const farPt = r.origin.clone().addScaledVector(r.dir, 90);
          this.vfx.spawnTracer(r.muzzleWorld, farPt, false);
        }
      }

      if (anyHit) {
        this.shotsHit++;
        this.hud.triggerHitmarker(anyHead, anyKill, anyArmorHit, anyArmorBreak);
        this.sound.playHitmarker(anyHead, anyKill, anyArmorHit);
      }
    }

    _doKnifeAttack() {
      this.weapons.triggerKnife(() => {
        const origin = new THREE.Vector3();
        this.camera.getWorldPosition(origin);
        const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
        this.raycaster.set(origin, dir);
        this.raycaster.near = 0.05;
        this.raycaster.far = 2.85;
        const hits = this.raycaster.intersectObjects(this.ai.hitboxMeshes, false);
        if (hits.length > 0 && hits[0].object.userData.enemyRef) {
          const enemy = hits[0].object.userData.enemyRef;
          const res = this.ai.damageEnemy(enemy, 125, false, hits[0].point, (e) => {
            this._onEnemyKilled(e, false, false);
          }, dir);
          this.hud.triggerHitmarker(false, res.killed, false, res.armorBroken);
          this.sound.playHitmarker(false, res.killed);
          this.vfx.spawnImpact(hits[0].point, dir.clone().negate(), 'enemy');
        }
      });
    }

    _throwGrenade() {
      const origin = new THREE.Vector3();
      this.camera.getWorldPosition(origin);
      const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
      this.weapons.throwGrenade(origin, dir);
    }

    _useMedStim() {
      if (this.stims <= 0 || (this.hp >= this.maxHp && this.armor >= this.maxArmor)) return;
      this.stims--;
      this.hp = Math.min(this.maxHp, this.hp + 55);
      this.armor = Math.min(this.maxArmor, this.armor + 50);
      this.sound.playMedStim();
      this.hud.pushScorePop(0, '战术肾上腺素 + 护甲板已注入', 'armor');
    }

    _tryInteract() {
      // Check Mission Terminals
      if (this.mode === 'campaign') {
        const tA = this.level.terminals.A;
        if (this.campaignStage === 1 && !tA.completed && this.playerPos.distanceTo(tA.position) < 3.6) {
          tA.completed = true;
          tA.screenMat.color.setHex(0x22e58b);
          this.sound.playRadioBeep('complete');
          return;
        }
        const tB = this.level.terminals.B;
        if (this.campaignStage === 2 && !tB.started && this.playerPos.distanceTo(tB.position) < 3.6) {
          tB.started = true;
          tB.screenMat.color.setHex(0xf0a526);
          this.sound.playRadioBeep('alert');
          this.hud.showRadio('系统警告 // DECRYPTING', '解密程序已启动！守住服务器地堡直至数据下载完毕！', 4.5);
          return;
        }
      }

      // Check Supply Crates
      for (const c of this.level.supplyCrates) {
        if (c.cooldown <= 0 && this.playerPos.distanceTo(c.position) < 3.2) {
          c.cooldown = 24;
          c.stripMat.color.setHex(0x475569);
          this.weapons.refillAmmo();
          this.armor = this.maxArmor;
          this.stims = Math.min(3, this.stims + 1);
          this.sound.playPickup();
          this.hud.showRadio('补给站 // RESUPPLY', '全部弹药、破片手雷、护甲板与急救针已补充完毕！', 3.2);
          return;
        }
      }
    }

    _updateInteractPrompt() {
      if (this.mode === 'campaign') {
        const tA = this.level.terminals.A;
        if (this.campaignStage === 1 && !tA.completed && this.playerPos.distanceTo(tA.position) < 3.6) {
          this.hud.setInteractPrompt('[E] 接入机库战术终端 A');
          return;
        }
        const tB = this.level.terminals.B;
        if (this.campaignStage === 2 && !tB.started && this.playerPos.distanceTo(tB.position) < 3.6) {
          this.hud.setInteractPrompt('[E] 启动服务器主核解密');
          return;
        }
      }
      for (const c of this.level.supplyCrates) {
        if (this.playerPos.distanceTo(c.position) < 3.2) {
          this.hud.setInteractPrompt(c.cooldown > 0 ? `补给箱冷却中 (${Math.ceil(c.cooldown)}s)` : '[E] 战术补给（全弹药 + 满护甲）');
          return;
        }
      }
      this.hud.setInteractPrompt(null);
    }

    // --- COD KILLSTREAK ACTIVATIONS ---
    _activateUAV() {
      if (!this.killstreaks.uavReady) return;
      this.killstreaks.uavReady = false;
      this.killstreaks.uavTimer = 24;
      this.sound.playRadioBeep('complete');
      this.hud.showRadio('UAV 侦察机 // ONLINE', '友军战术无人机已就位，全图敌军实时定位扫描 24 秒！', 4.0);
    }

    _activateAirstrike() {
      if (!this.killstreaks.airstrikeReady) return;
      this.killstreaks.airstrikeReady = false;

      // Strike target: where player is looking OR centroid of nearest alive enemies
      const origin = new THREE.Vector3();
      this.camera.getWorldPosition(origin);
      const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
      this.raycaster.set(origin, dir);
      this.raycaster.far = 110;
      const hits = this.raycaster.intersectObjects(this.level.shootables, false);
      let target = hits.length > 0 ? hits[0].point.clone() : origin.clone().addScaledVector(dir, 28);
      target.y = 0.5;

      // If player fired into sky or empty corner, snap toward densest enemy cluster for max satisfaction!
      const aliveEnemies = this.ai.enemies.filter(e => e.alive);
      if (aliveEnemies.length > 0 && target.distanceTo(this.playerPos) < 8) {
        target.copy(aliveEnemies[0].pos);
      }

      this.sound.playAirstrikeFlyover();
      this.hud.showRadio('空袭指挥 // WARTHOG-2', '收到坐标！双机精确制导空袭 1.2 秒后覆盖目标区，注意隐蔽！', 4.2);

      const strikeDir = new THREE.Vector3(dir.x, 0, dir.z).normalize();
      for (let i = -1; i <= 1; i++) {
        const pt = target.clone().addScaledVector(strikeDir, i * 6.5);
        pt.y = 0.6;
        this.airstrikeQueue.push({ pos: pt, delay: 1.05 + (i + 1) * 0.34 });
      }
    }

    _activateGunship() {
      if (!this.killstreaks.gunshipReady) return;
      this.killstreaks.gunshipReady = false;
      this.killstreaks.gunshipTimer = 18;
      this.killstreaks.gunshipFireTimer = 0.6;
      this.gunshipMesh.visible = true;
      this.sound.playAirstrikeFlyover();
      this.hud.showRadio('武装直升机 // OVERLORD-6', '炮艇机已进入战区上空！30mm 链炮自动锁定并清理暴露目标！', 4.5);
    }

    _updateKillstreaks(dt) {
      if (this.killstreaks.uavTimer > 0) {
        this.killstreaks.uavTimer = Math.max(0, this.killstreaks.uavTimer - dt);
      }

      // Scheduled airstrike carpet bombs
      for (let i = this.airstrikeQueue.length - 1; i >= 0; i--) {
        const b = this.airstrikeQueue[i];
        b.delay -= dt;
        if (b.delay <= 0) {
          this._triggerExplosion(b.pos, 12.5, 290);
          this.airstrikeQueue.splice(i, 1);
        }
      }

      // Orbiting Overhead Gunship Autocannon
      if (this.killstreaks.gunshipTimer > 0) {
        this.killstreaks.gunshipTimer -= dt;
        const ang = this.elapsed * 0.55;
        const gx = Math.cos(ang) * 28;
        const gz = Math.sin(ang) * 28;
        this.gunshipMesh.position.set(gx, 26, gz);
        this.gunshipMesh.lookAt(0, 2, 0);
        this.gunshipRotor.rotation.y += dt * 26;

        this.killstreaks.gunshipFireTimer -= dt;
        if (this.killstreaks.gunshipFireTimer <= 0) {
          this.killstreaks.gunshipFireTimer = 0.48;
          const alive = this.ai.enemies.filter(e => e.alive);
          if (alive.length > 0) {
            const target = alive[Math.floor(Math.random() * alive.length)];
            const from = this.gunshipMesh.position.clone().add(new THREE.Vector3(0, -1, 0));
            const to = target.pos.clone().add(new THREE.Vector3(0, 1.1, 0));
            this.vfx.spawnTracer(from, to, false);
            this.vfx.spawnImpact(to, new THREE.Vector3(0, 1, 0), 'metal');
            this.sound.playGunshot('m110', 18);
            const res = this.ai.damageEnemy(target, 72, false, to, (e) => {
              this._onEnemyKilled(e, false, false);
            });
            this.hud.triggerHitmarker(false, res.killed, res.armorHit, res.armorBroken);
          }
        }
        if (this.killstreaks.gunshipTimer <= 0) {
          this.gunshipMesh.visible = false;
        }
      }
    }

    // =========================================================================
    // PLAYER PHYSICS & MAIN LOOP
    // =========================================================================
    _updatePlayer(dt) {
      // Smoothly apply weapon recoil kick to camera yaw/pitch
      if (Math.abs(this.weapons.camKickPitch) > 0.0001 || Math.abs(this.weapons.camKickYaw) > 0.0001) {
        const pStep = this.weapons.camKickPitch * Math.min(1, dt * 22);
        const yStep = this.weapons.camKickYaw * Math.min(1, dt * 22);
        this.pitch = Math.max(-1.46, Math.min(1.46, this.pitch + pStep));
        this.yaw += yStep;
        this.weapons.camKickPitch -= pStep;
        this.weapons.camKickYaw -= yStep;
      }

      // Movement Input
      const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      const wishDir = new THREE.Vector3();
      if (this.keys.KeyW) wishDir.add(forward);
      if (this.keys.KeyS) wishDir.sub(forward);
      if (this.keys.KeyD) wishDir.add(right);
      if (this.keys.KeyA) wishDir.sub(right);
      if (wishDir.lengthSq() > 0) wishDir.normalize();

      const wantCrouch = !!(this.keys.KeyC || this.keys.ControlLeft);
      const wantSprint = !!(this.keys.ShiftLeft && this.keys.KeyW && !this.weapons.isADS && !wantCrouch && !this.weapons.isReloading);
      this.weapons.isHoldingBreath = !!(this.keys.ShiftLeft && this.weapons.isADS);

      // Slide handling
      let targetSpeed = 6.2;
      if (this.slideTimer > 0) {
        this.slideTimer -= dt;
        this.isCrouching = true;
        this.isSprinting = false;
        const slideSpeed = 10.6 * (0.45 + 0.55 * (this.slideTimer / 0.56));
        this.playerVel.x = this.slideDir.x * slideSpeed;
        this.playerVel.z = this.slideDir.z * slideSpeed;
      } else {
        this.isCrouching = wantCrouch;
        this.isSprinting = wantSprint;
        if (this.isSprinting) targetSpeed = 9.2;
        else if (this.isCrouching) targetSpeed = 3.6;
        else if (this.weapons.adsAlpha > 0.3) targetSpeed = 4.1;

        const accel = this.isGrounded ? 15.0 : 4.2;
        this.playerVel.x = THREE.MathUtils.lerp(this.playerVel.x, wishDir.x * targetSpeed, Math.min(1, dt * accel));
        this.playerVel.z = THREE.MathUtils.lerp(this.playerVel.z, wishDir.z * targetSpeed, Math.min(1, dt * accel));
      }

      // Jump
      if (this.keys.Space && this.isGrounded) {
        this.playerVel.y = 7.4;
        this.isGrounded = false;
        this.slideTimer = 0;
      }

      // Gravity
      this.playerVel.y -= 20.5 * dt;

      // Resolve compound walls, stairs/ramps, and elevated platforms
      const playerHeight = this.isCrouching ? 1.25 : 1.80;
      const phys = this.level.resolvePlayerPhysics(this.playerPos, this.playerVel, 0.42, playerHeight, dt);
      this.isGrounded = phys.isGrounded;
      this.isOnMetal = phys.isOnMetal;

      // Smooth eye height crouch/slide transition
      const targetEye = this.slideTimer > 0 ? 0.92 : (this.isCrouching ? 1.12 : 1.66);
      this.eyeHeight = THREE.MathUtils.lerp(this.eyeHeight, targetEye, Math.min(1, dt * 13));

      // Footstep SFX
      const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
      if (this.isGrounded && horizSpeed > 1.2 && this.slideTimer <= 0) {
        this.footstepTimer -= dt * (this.isSprinting ? 1.48 : (this.isCrouching ? 0.65 : 1.0));
        if (this.footstepTimer <= 0) {
          this.sound.playFootstep(this.isOnMetal, this.isSprinting);
          this.footstepTimer = 0.42;
        }
      }

      // Subtle COD Passive Health Regeneration (after 4.5s out of combat!)
      if (this.elapsed - this.lastDamageTime > 4.6 && this.hp < this.maxHp) {
        this.hp = Math.min(this.maxHp, this.hp + dt * 14);
      }

      // Camera FOV (Base + Sprint Boost + ADS Zoom + Firing Punch)
      this.fovPunch = THREE.MathUtils.lerp(this.fovPunch, 0, Math.min(1, dt * 15));
      const baseFov = this.settings.fov + (this.isSprinting ? 6.5 : 0) + (this.slideTimer > 0 ? 8.0 : 0);
      const targetFov = THREE.MathUtils.lerp(baseFov, this.weapons.current.def.adsFov, this.weapons.adsAlpha) + this.fovPunch;
      if (Math.abs(this.camera.fov - targetFov) > 0.05) {
        this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 16));
        this.camera.updateProjectionMatrix();
      }

      // Screen Shake + Slide Dutch-Angle Tilt
      this.screenShake = Math.max(0, this.screenShake - dt * 1.8);
      const sx = (Math.random() - 0.5) * this.screenShake * 0.25;
      const sy = (Math.random() - 0.5) * this.screenShake * 0.25;
      const targetRoll = this.slideTimer > 0 ? 0.075 : 0;
      this.camRoll = THREE.MathUtils.lerp(this.camRoll, targetRoll, Math.min(1, dt * 12));

      this.camera.position.set(this.playerPos.x + sx, this.playerPos.y + this.eyeHeight + sy, this.playerPos.z);
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.set(this.pitch, this.yaw, this.camRoll);

      // Firing trigger (Full-auto hold OR Semi click)
      const def = this.weapons.current.def;
      if (this.pointerLocked && ((def.auto && this.mouseDown) || (!def.auto && this.mouseJustPressed))) {
        this._handlePlayerFire();
      }
      this.mouseJustPressed = false;

      // Update Weapon Rig & Active Grenades
      const wRes = this.weapons.update(dt, this.elapsed, {
        horizSpeed,
        isGrounded: this.isGrounded,
        isSprinting: this.isSprinting,
        isCrouching: this.isCrouching,
      }, this.level, (blastPos) => {
        this._triggerExplosion(blastPos, 10.5, 225);
      });

      // Live Scope Rangefinder Raycast (only when scoped in!)
      let scopeRange = 0;
      if (wRes.inScope) {
        const co = new THREE.Vector3();
        this.camera.getWorldPosition(co);
        const cd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
        this.raycaster.set(co, cd);
        this.raycaster.far = 180;
        const rh = this.raycaster.intersectObjects([...this.ai.hitboxMeshes, ...this.level.shootables], false);
        if (rh.length > 0) scopeRange = rh[0].distance;
      }

      // Update Multi-Kill timer
      if (this.multiKillTimer > 0) {
        this.multiKillTimer -= dt;
        if (this.multiKillTimer <= 0) this.multiKillCount = 0;
      }

      // Sync HUD
      const stanceText = this.slideTimer > 0 ? '战术滑铲 SLIDING' : (this.isSprinting ? '战术冲刺 SPRINT' : (this.isCrouching ? '战术蹲姿 CROUCH' : '站姿警戒 STAND'));
      this.hud.updateVitals(this.hp, this.maxHp, this.armor, this.maxArmor, stanceText);
      this.hud.updateWeapons(this.weapons, this.stims, this.killstreaks, this.streak);
      this.hud.updateCrosshairAndScope(
        this.weapons.getCurrentSpreadRatio(horizSpeed > 0.6, this.isCrouching),
        this.weapons.adsAlpha,
        wRes.inScope,
        scopeRange,
        this.weapons.isHoldingBreath
      );
      this.hud.updateWorldWaypoint(this.objectivePos, this.objectiveLabel, this.camera, this.playerPos);
      this.hud.updateCompassAndRadar(dt, this.elapsed, this.playerPos, this.yaw, this.level, this.ai.enemies, this.objectivePos, this.killstreaks.uavTimer > 0);
      this.hud.updateTimers(dt, this.playerPos, this.yaw);
      this._updateInteractPrompt();
    }

    _animate() {
      requestAnimationFrame(() => this._animate());
      const dt = Math.min(0.05, this.clock.getDelta());
      this.elapsed += dt;

      this.level.update(dt, this.elapsed);
      this.vfx.update(dt);

      if (this.state === 'playing') {
        this.matchElapsed += dt;
        this._updatePlayer(dt);
        this._updateKillstreaks(dt);

        const eyePos = new THREE.Vector3(this.playerPos.x, this.playerPos.y + this.eyeHeight, this.playerPos.z);
        this.ai.update(dt, this.elapsed, this.playerPos, eyePos, this.camera, (dmg, srcPos) => {
          this._damagePlayer(dmg, srcPos);
        }, (pickupType) => {
          this.sound.playPickup();
          if (pickupType === 'armor') {
            this.armor = Math.min(this.maxArmor, this.armor + 35);
            this.hud.pushScorePop(15, '拾取战术护甲板 +35', 'armor');
          } else {
            const w = this.weapons.current;
            w.reserve = Math.min(w.def.maxReserve, w.reserve + w.def.magSize);
            this.hud.pushScorePop(15, '拾取弹药补给包', 'normal');
          }
          this.score += 15;
        });

        this._updateMissionLogic(dt);
      } else {
        // Cinematic Live 3D Sweeping Camera over Blacksite Compound during Menu / Pause / AAR!
        this.weapons.rig.visible = false;
        const a = this.elapsed * 0.12;
        this.camera.position.set(Math.sin(a) * 34, 15.5 + Math.sin(a * 1.7) * 2.5, Math.cos(a) * 34 + 2);
        this.camera.lookAt(0, 3.2, -2);
        if (this.camera.fov !== 64) {
          this.camera.fov = 64;
          this.camera.updateProjectionMatrix();
        }
      }

      if (this.state === 'playing') {
        this.weapons.rig.visible = true;
      }

      this.renderer.render(this.scene, this.camera);
    }
  }

  window.addEventListener('DOMContentLoaded', () => {
    window.gameInstance = new BlacksiteGame();
  });
})();
