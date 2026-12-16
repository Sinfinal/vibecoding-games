'use strict';

class Soundtrack {
  init(volume) {
    if (!window.AudioContext) return;
    if (!this.ctx) {
      const c=this.ctx=new AudioContext();
      this.out=c.createGain();
      const limiter=c.createDynamicsCompressor();
      limiter.threshold.value=-13;
      limiter.attack.value=.003;
      limiter.release.value=.17;
      this.out.connect(limiter).connect(c.destination);
      this.noise=c.createBuffer(1,c.sampleRate*2,c.sampleRate);
      const data=this.noise.getChannelData(0);
      for (let i=0;i<data.length;i++) data[i]=Math.random()*2-1;
      this.echo=c.createDelay();
      this.echo.delayTime.value=.142;
      const wet=c.createGain();
      wet.gain.value=.16;
      this.echo.connect(wet).connect(this.out);
    }
    this.ctx.resume().catch(()=>{});
    this.volume(volume);
  }
  volume(value) {
    if(this.ctx) this.out.gain.setTargetAtTime(value*.75,this.ctx.currentTime,.025);
  }
  layer(type,from,to,length,level,delay=0,pan=0,reverb=false){
    const c=this.ctx;
    if(!c || !this.out.gain.value)return;
    const at=c.currentTime+delay;
    const env=c.createGain(), stereo=c.createStereoPanner();
    stereo.pan.value=clamp(pan,-1,1);
    env.gain.setValueAtTime(.0001,at);
    env.gain.exponentialRampToValueAtTime(level,at+.004);
    env.gain.exponentialRampToValueAtTime(.0001,at+length);
    env.connect(stereo).connect(this.out);
    if(reverb)stereo.connect(this.echo);
    const noise=type==='noise';
    const source=noise?c.createBufferSource():c.createOscillator();
    const voice=noise?c.createBiquadFilter():source;
    if(noise){
      source.buffer=this.noise;
      source.loop=true;
      voice.type='lowpass';
      source.connect(voice);
    }else source.type=type;
    voice.frequency.setValueAtTime(from,at);
    voice.frequency.exponentialRampToValueAtTime(to,at+length*.84);
    voice.connect(env);
    source.start(at,noise?Math.random():0);
    source.stop(at+length+.012);
  }
  shot(){
    const pitch=random(.93,1.07);
    this.layer('noise',12800,530,.19,.93,0,.11,true);
    this.layer('sine',188*pitch,43,.24,.92);
    this.layer('triangle',830*pitch,113,.073,.43);
    this.layer('noise',1700,90,.52,.63,.018,0,true);
    this.layer('noise',9600,2100,.044,.3,.058,.39);
  }
  impact(core,kill){
    this.layer('noise',8700,3100,.069,.44);
    this.layer('sine',core?1900:890,core?3210:1220,.115,.26,.012);
    if(kill){
      this.layer('triangle',960,290,.18,.39,.035);
      this.layer('noise',3600,140,.64,.86,0,0,true);
      this.layer('sine',126,27,.63,.77);
    }
  }
  alert(pan){
    this.layer('triangle',245,1210,.64,.22,0,pan);
    this.layer('sine',670,1770,.44,.15,.14,pan);
  }
  reload(){
    for(const t of [0,.08,.46,.68,.8]){
      this.layer('noise',t>.5?4100:2100,300,.18,.62,t,.3);
      this.layer('triangle',400,86,.09,.22,t,.4);
    }
  }
  cue(upward=true) {
    [330,494,660,988].forEach((hz,i)=>{
      const f=upward?hz:824-hz*.7;
      this.layer('triangle',f,f,.62,.24,.084*i,0,true);
    });
  }
  hurt(){
    this.layer('noise',1400,45,.57,.97);
    this.layer('sine',93,32,.49,.89);
  }
  beat(n,boss) {
    const f=[55,55,55,65.4,55,55,49,41.2][Math.floor(n/4)%8];
    if(n%2===0||boss) this.layer('sawtooth',f,f*.99,.24,.058);
    if(n%4===0) this.layer('sine',95,38,.52,.26);
    if(n%8===4) this.layer('noise',1750,140,.31,.16);
    if(n%2===1) this.layer('noise',7500,2200,.041,.049);
    if(n%16===0) this.layer('triangle',f*4,f*3.99,2.8,.07,0,.44,true);
  }
}
