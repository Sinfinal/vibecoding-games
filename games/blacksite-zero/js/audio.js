/**
 * BLACKSITE: ZERO HOUR — Procedural Web Audio Tactical Sound Engine
 * Synthesizes layered gunshots (transient crack + sub thump + metallic bolt + industrial reverb),
 * reload foley, shell casings, hitmarkers, headshot crunch, explosions, footsteps, and radio comms.
 */
(function () {
  window.BSZ = window.BSZ || {};

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.masterGain = null;
      this.sfxGain = null;
      this.ambientGain = null;
      this.reverbNode = null;
      this.noiseBuffer = null;
      this.volume = 0.72;
      this.muted = false;
      this.ambientStarted = false;
      this.initialized = false;
    }

    init() {
      if (this.initialized) {
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;

      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;

      // Soft dynamics compressor prevents clipping during intense firefights
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.knee.value = 18;
      comp.ratio.value = 6;
      comp.attack.value = 0.002;
      comp.release.value = 0.14;

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 1.0;

      this.ambientGain = this.ctx.createGain();
      this.ambientGain.gain.value = 0.22;

      this.sfxGain.connect(comp);
      this.ambientGain.connect(comp);
      comp.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      // Build shared white-noise buffer (2 seconds)
      const sr = this.ctx.sampleRate;
      const len = sr * 2;
      this.noiseBuffer = this.ctx.createBuffer(1, len, sr);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      // Build procedural industrial hangar impulse response (1.15s)
      const irLen = Math.floor(sr * 1.15);
      const irBuf = this.ctx.createBuffer(2, irLen, sr);
      for (let ch = 0; ch < 2; ch++) {
        const d = irBuf.getChannelData(ch);
        for (let i = 0; i < irLen; i++) {
          const t = i / irLen;
          const decay = Math.pow(1 - t, 3.2);
          d[i] = (Math.random() * 2 - 1) * decay * 0.45;
        }
      }
      this.reverbNode = this.ctx.createConvolver();
      this.reverbNode.buffer = irBuf;
      const revWet = this.ctx.createGain();
      revWet.gain.value = 0.24;
      this.reverbNode.connect(revWet);
      revWet.connect(comp);

      this.initialized = true;
      this.startAmbient();
    }

    setVolume(v) {
      this.volume = Math.max(0, Math.min(1, v));
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.02);
      }
    }

    startAmbient() {
      if (!this.initialized || this.ambientStarted) return;
      this.ambientStarted = true;
      try {
        // Distant wind & industrial generator hum
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        src.loop = true;

        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 175;
        bp.Q.value = 1.6;

        const g = this.ctx.createGain();
        g.gain.value = 0.14;

        src.connect(bp);
        bp.connect(g);
        g.connect(this.ambientGain);
        src.start();

        // Low sub generator hum (54Hz)
        const osc = this.ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = 54;
        const og = this.ctx.createGain();
        og.gain.value = 0.045;
        osc.connect(og);
        og.connect(this.ambientGain);
        osc.start();
      } catch (e) {}
    }

    _noise(duration, filterType, freq, q, gainPeak, startTime, dest, reverbSend = 0) {
      if (!this.initialized) return;
      const t = startTime || this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const offset = Math.random() * 1.2;

      const flt = this.ctx.createBiquadFilter();
      flt.type = filterType;
      flt.frequency.setValueAtTime(freq, t);
      if (q) flt.Q.value = q;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(gainPeak, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t + duration);

      src.connect(flt);
      flt.connect(g);
      g.connect(dest || this.sfxGain);
      if (reverbSend > 0 && this.reverbNode) {
        const rg = this.ctx.createGain();
        rg.gain.value = reverbSend;
        g.connect(rg);
        rg.connect(this.reverbNode);
      }

      src.start(t, offset, duration + 0.05);
    }

    _tone(type, fStart, fEnd, duration, gainPeak, startTime, dest) {
      if (!this.initialized) return;
      const t = startTime || this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(fStart, t);
      if (fEnd !== fStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, fEnd), t + duration);
      }
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(gainPeak, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + duration);

      osc.connect(g);
      g.connect(dest || this.sfxGain);
      osc.start(t);
      osc.stop(t + duration + 0.02);
    }

    playGunshot(weaponId, distance = 0) {
      if (!this.initialized) return;
      const t = this.ctx.currentTime;
      const atten = distance > 0 ? Math.max(0.06, 1 / (1 + distance * 0.085)) : 1.0;

      const bus = this.ctx.createGain();
      bus.gain.value = atten;
      bus.connect(this.sfxGain);

      if (weaponId === 'mk18') {
        // Punchy 5.56 carbine crack + chest thump + mechanical bolt snap
        this._noise(0.14, 'bandpass', 1650 + (Math.random() - 0.5) * 240, 0.85, 0.72, t, bus, 0.45);
        this._noise(0.05, 'highpass', 3200, 0.7, 0.48, t, bus, 0.25);
        this._tone('triangle', 155, 42, 0.11, 0.65, t, bus);
        this._tone('square', 680, 220, 0.022, 0.14, t + 0.014, bus); // bolt cycle
      } else if (weaponId === 'm870') {
        // Thunderous 12-gauge shotgun boom
        this._noise(0.32, 'lowpass', 1200, 0.6, 0.95, t, bus, 0.75);
        this._noise(0.12, 'bandpass', 2400, 0.8, 0.62, t, bus, 0.4);
        this._tone('sine', 120, 28, 0.26, 0.95, t, bus);
        // Pump-action rack after shot (player only)
        if (distance === 0) {
          this._noise(0.06, 'bandpass', 2600, 3.0, 0.18, t + 0.26, bus);
          this._noise(0.07, 'bandpass', 3400, 3.2, 0.22, t + 0.36, bus);
        }
      } else if (weaponId === 'm110') {
        // High-caliber 7.62mm marksman crack + deep supersonic tail
        this._noise(0.28, 'bandpass', 1300, 0.65, 0.92, t, bus, 0.85);
        this._noise(0.09, 'highpass', 3800, 0.8, 0.62, t, bus, 0.45);
        this._tone('sawtooth', 175, 34, 0.19, 0.72, t, bus);
        this._tone('sine', 95, 28, 0.22, 0.78, t, bus);
      } else if (weaponId === 'p226') {
        // Suppressed 9mm tactical sidearm (crisp thwip + slide snap)
        this._noise(0.065, 'bandpass', 2200, 1.3, 0.36, t, bus, 0.15);
        this._tone('triangle', 260, 75, 0.055, 0.38, t, bus);
        this._tone('square', 1100, 420, 0.018, 0.12, t + 0.012, bus);
      } else {
        // Enemy rifle / LMG distant burst
        this._noise(0.13, 'bandpass', 1400 + Math.random() * 300, 0.9, 0.56, t, bus, 0.35);
        this._tone('triangle', 140, 45, 0.09, 0.45, t, bus);
      }

      // Shell casing floor clink (player only)
      if (distance === 0 && weaponId !== 'm870') {
        const delay = 0.28 + Math.random() * 0.14;
        this._tone('sine', 4400 + Math.random() * 600, 3900, 0.04, 0.045, t + delay);
        this._tone('sine', 5200 + Math.random() * 500, 4700, 0.03, 0.03, t + delay + 0.07);
      }
    }

    playDryFire() {
      if (!this.initialized) return;
      const t = this.ctx.currentTime;
      this._tone('square', 1800, 900, 0.018, 0.18, t);
      this._noise(0.02, 'highpass', 4000, 1, 0.15, t);
    }

    playReload(weaponId) {
      if (!this.initialized) return;
      const t = this.ctx.currentTime;
      if (weaponId === 'm870') {
        // Shell insertions + pump slide
        for (let i = 0; i < 4; i++) {
          this._noise(0.045, 'bandpass', 2100, 2.5, 0.18, t + 0.22 + i * 0.24);
          this._tone('triangle', 520, 310, 0.035, 0.14, t + 0.22 + i * 0.24);
        }
        this._noise(0.07, 'bandpass', 2800, 2.8, 0.26, t + 1.35);
        this._noise(0.07, 'bandpass', 3600, 3.0, 0.28, t + 1.48);
        return;
      }
      // Mag release click
      this._tone('square', 920, 480, 0.025, 0.16, t + 0.08);
      // Mag slide out
      this._noise(0.09, 'bandpass', 1400, 2.2, 0.16, t + 0.18);
      // Fresh mag lock-in slap
      this._tone('triangle', 240, 95, 0.06, 0.34, t + 0.85);
      this._noise(0.05, 'bandpass', 1900, 1.8, 0.26, t + 0.86);
      // Bolt / charging handle rack
      this._noise(0.06, 'bandpass', 3100, 2.6, 0.24, t + 1.28);
      this._tone('square', 1450, 740, 0.035, 0.18, t + 1.34);
    }

    playWeaponSwitch() {
      if (!this.initialized) return;
      const t = this.ctx.currentTime;
      this._noise(0.08, 'bandpass', 1100, 1.5, 0.18, t);
      this._tone('triangle', 480, 260, 0.04, 0.12, t + 0.05);
    }

    playHitmarker(isHeadshot, isKill, isArmorHit = false) {
      if (!this.initialized) return;
      const t = this.ctx.currentTime;
      if (isHeadshot) {
        // COD-signature crisp helmet-crack + snappy metallic crunch
        this._noise(0.055, 'highpass', 3200, 1.1, 0.55, t);
        this._tone('triangle', 2600, 1180, 0.065, 0.45, t);
        this._tone('sine', 3850, 2900, 0.085, 0.30, t + 0.012);
        this._tone('sine', 210, 85, 0.05, 0.32, t);
      } else {
        // COD MW-style tactile "thwip-thock" hitmarker
        this._noise(0.026, 'bandpass', 3100, 1.8, 0.38, t);
        this._tone('triangle', 1680, 740, 0.032, 0.30, t);
        this._tone('sine', 195, 92, 0.038, 0.24, t);
      }
      if (isArmorHit) {
        // Metallic ballistic plate clink
        this._tone('square', 2150, 1720, 0.04, 0.16, t + 0.008);
      }
      if (isKill) {
        // Unmistakable COD kill-confirm punch & warm harmonic ping
        this._tone('sine', 520, 1080, 0.09, 0.24, t + 0.038);
        this._tone('triangle', 140, 58, 0.095, 0.38, t + 0.02);
      }
    }

    playArmorBreak() {
      if (!this.initialized) return;
      const t = this.ctx.currentTime;
      // Warzone ceramic ballistic plate shatter
      this._noise(0.14, 'highpass', 2800, 0.9, 0.52, t);
      this._tone('sawtooth', 1850, 620, 0.11, 0.24, t);
      this._tone('triangle', 2950, 1400, 0.08, 0.22, t + 0.03);
      this._tone('sine', 3400, 2200, 0.07, 0.18, t + 0.055);
    }

    playSlide() {
      if (!this.initialized) return;
      const t = this.ctx.currentTime;
      this._noise(0.42, 'bandpass', 950, 0.9, 0.32, t);
      this._tone('sine', 140, 52, 0.25, 0.22, t);
    }

    playPickup() {
      if (!this.initialized) return;
      const t = this.ctx.currentTime;
      this._tone('sine', 660, 990, 0.07, 0.20, t);
      this._tone('sine', 990, 1320, 0.09, 0.18, t + 0.06);
    }

    playKillstreakReady() {
      if (!this.initialized) return;
      const t = this.ctx.currentTime;
      // Tactical brass-like radio synth chord
      this._tone('sawtooth', 220, 220, 0.28, 0.14, t);
      this._tone('triangle', 330, 330, 0.28, 0.16, t + 0.06);
      this._tone('sine', 440, 660, 0.34, 0.22, t + 0.12);
    }

    playAirstrikeFlyover() {
      if (!this.initialized) return;
      const t = this.ctx.currentTime;
      // Screaming twin-jet Doppler flyover roar
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const flt = this.ctx.createBiquadFilter();
      flt.type = 'bandpass';
      flt.frequency.setValueAtTime(1900, t);
      flt.frequency.exponentialRampToValueAtTime(340, t + 1.55);
      flt.Q.value = 1.4;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.01, t);
      g.gain.linearRampToValueAtTime(0.75, t + 0.45);
      g.gain.exponentialRampToValueAtTime(0.01, t + 1.65);
      src.connect(flt);
      flt.connect(g);
      g.connect(this.sfxGain);
      src.start(t, 0, 1.7);
      this._tone('sawtooth', 420, 110, 1.4, 0.22, t);
    }

    playImpact(materialType, distance = 10) {
      if (!this.initialized) return;
      const atten = Math.max(0.04, 1 / (1 + distance * 0.12));
      const t = this.ctx.currentTime;
      const bus = this.ctx.createGain();
      bus.gain.value = atten;
      bus.connect(this.sfxGain);

      if (materialType === 'metal') {
        this._tone('sine', 2600 + Math.random() * 1400, 1200, 0.09, 0.26, t, bus);
        this._noise(0.05, 'highpass', 3800, 1.0, 0.28, t, bus);
      } else {
        this._noise(0.07, 'bandpass', 950, 0.9, 0.32, t, bus);
      }
    }

    playExplosion(distance = 8) {
      if (!this.initialized) return;
      const t = this.ctx.currentTime;
      const atten = Math.max(0.14, 1 / (1 + distance * 0.045));
      const bus = this.ctx.createGain();
      bus.gain.value = atten;
      bus.connect(this.sfxGain);

      // Massive shockwave sub-drop
      this._tone('sine', 95, 22, 0.65, 1.0, t, bus);
      this._tone('sawtooth', 68, 24, 0.42, 0.55, t, bus);
      // Fireball & falling shrapnel roar
      this._noise(0.95, 'lowpass', 720, 0.6, 0.95, t, bus, 0.9);
      this._noise(0.45, 'bandpass', 1800, 0.7, 0.65, t + 0.02, bus, 0.6);
      // Debris crackles
      for (let i = 0; i < 4; i++) {
        this._noise(0.06, 'highpass', 2600, 1.2, 0.22, t + 0.25 + i * 0.11, bus);
      }
    }

    playFootstep(isMetal, isSprinting) {
      if (!this.initialized) return;
      const t = this.ctx.currentTime;
      const vol = isSprinting ? 0.22 : 0.12;
      if (isMetal) {
        this._tone('triangle', 320 + Math.random() * 80, 140, 0.055, vol * 0.75, t);
        this._noise(0.045, 'bandpass', 1800, 1.8, vol * 0.65, t);
      } else {
        this._tone('sine', 110 + Math.random() * 25, 45, 0.06, vol, t);
        this._noise(0.05, 'lowpass', 620, 0.9, vol * 0.75, t);
      }
    }

    playKnifeSwing() {
      if (!this.initialized) return;
      const t = this.ctx.currentTime;
      this._noise(0.11, 'bandpass', 1650, 1.8, 0.34, t);
      this._tone('sine', 420, 140, 0.09, 0.16, t);
    }

    playPlayerDamage() {
      if (!this.initialized) return;
      const t = this.ctx.currentTime;
      this._tone('sine', 120, 38, 0.14, 0.55, t);
      this._noise(0.09, 'lowpass', 820, 1.0, 0.42, t);
    }

    playMedStim() {
      if (!this.initialized) return;
      const t = this.ctx.currentTime;
      this._noise(0.28, 'highpass', 3200, 1.2, 0.22, t); // pneumatic hiss
      this._tone('sine', 520, 880, 0.24, 0.14, t + 0.08);
    }

    playRadioBeep(type = 'info') {
      if (!this.initialized) return;
      const t = this.ctx.currentTime;
      // Authentic military PTT squelch
      this._noise(0.045, 'bandpass', 2400, 3.0, 0.16, t);
      if (type === 'complete') {
        this._tone('sine', 880, 880, 0.07, 0.16, t + 0.04);
        this._tone('sine', 1320, 1320, 0.12, 0.18, t + 0.12);
      } else if (type === 'alert') {
        this._tone('sawtooth', 740, 740, 0.08, 0.14, t + 0.04);
        this._tone('sawtooth', 580, 580, 0.12, 0.14, t + 0.14);
      } else {
        this._tone('sine', 1040, 1040, 0.06, 0.14, t + 0.04);
      }
    }
  }

  window.BSZ.SoundEngine = SoundEngine;
})();
