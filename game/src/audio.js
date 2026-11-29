// All sound is synthesized at run time with WebAudio: no audio files.
// A slow pentatonic loop for company, and short voices for mining, placing,
// crumbling, crystals, winning and losing.
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.musicBus = null;
    this.sfxBus = null;
    this.noiseBuffer = null;
    this.musicTimer = null;
    this.nextBarTime = 0;
    this.bar = 0;
    this.started = false;
  }

  /** Must be called from a user gesture (the START button). */
  start() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    this.ctx = ctx;

    this.master = ctx.createGain();
    this.master.gain.value = 0.6;
    this.master.connect(ctx.destination);

    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 0.32;
    this.musicBus.connect(this.master);

    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = 0.75;
    this.sfxBus.connect(this.master);

    const length = Math.floor(ctx.sampleRate * 1.5);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.6 + white * 0.4;
      data[i] = last;
    }
    this.noiseBuffer = buffer;

    this.nextBarTime = ctx.currentTime + 0.2;
    this.bar = 0;
    this.started = true;
    this.musicTimer = window.setInterval(() => this.scheduleMusic(), 60);
    this.scheduleMusic();
    this.startWind();
  }

  // ------------------------------------------------------------ building blocks

  now() {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  tone(opts) {
    const ctx = this.ctx;
    if (!ctx) return;
    const {
      freq = 440,
      type = 'sine',
      dur = 0.4,
      gain = 0.15,
      attack = 0.005,
      release = 0.2,
      slideTo = null,
      bus = this.sfxBus,
      when = 0,
      detune = 0,
      lowpass = null,
    } = opts;
    const t = this.now() + when;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (detune) osc.detune.value = detune;
    if (slideTo !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain, t + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t + attack + release);

    let node = osc;
    if (lowpass !== null) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = lowpass;
      filter.Q.value = 0.7;
      osc.connect(filter);
      node = filter;
    }
    node.connect(env);
    env.connect(bus);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  noise(opts) {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuffer) return;
    const {
      dur = 0.2,
      gain = 0.15,
      when = 0,
      filterType = 'bandpass',
      freq = 900,
      freqTo = null,
      q = 1,
      bus = this.sfxBus,
    } = opts;
    const t = this.now() + when;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, t);
    if (freqTo !== null) filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqTo), t + dur);
    filter.Q.value = q;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.02, dur * 0.2));
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    src.connect(filter);
    filter.connect(env);
    env.connect(bus);
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  // ------------------------------------------------------------ effects

  mine() {
    this.noise({ dur: 0.11, gain: 0.22, filterType: 'bandpass', freq: 1500, freqTo: 600, q: 1.4 });
    this.tone({ freq: 150, type: 'sine', dur: 0.12, gain: 0.16, release: 0.1, slideTo: 70 });
  }

  place() {
    this.noise({ dur: 0.06, gain: 0.16, filterType: 'lowpass', freq: 1200, freqTo: 500, q: 0.7 });
    this.tone({ freq: 320, type: 'triangle', dur: 0.1, gain: 0.12, release: 0.08, slideTo: 200 });
  }

  crumble() {
    this.noise({ dur: 0.65, gain: 0.2, filterType: 'lowpass', freq: 1800, freqTo: 220, q: 0.8 });
    this.tone({ freq: 92, type: 'sine', dur: 0.5, gain: 0.16, release: 0.4, slideTo: 46 });
    this.noise({ dur: 0.3, gain: 0.08, when: 0.12, filterType: 'bandpass', freq: 700, freqTo: 300, q: 1.2 });
  }

  crystal() {
    const notes = [1046.5, 1318.5, 1568.0, 2093.0];
    notes.forEach((freq, i) => {
      this.tone({ freq, type: 'sine', dur: 0.9, gain: 0.14, when: i * 0.055, attack: 0.004, release: 0.7 });
      this.tone({ freq: freq * 1.5, type: 'sine', dur: 0.5, gain: 0.05, when: i * 0.055 + 0.01, release: 0.4 });
    });
    this.noise({ dur: 0.45, gain: 0.05, filterType: 'highpass', freq: 3000, q: 0.6 });
  }

  growCrystal() {
    this.tone({ freq: 880, type: 'sine', dur: 0.8, gain: 0.07, release: 0.7 });
    this.tone({ freq: 1320, type: 'sine', dur: 0.7, gain: 0.04, when: 0.06, release: 0.6 });
  }

  win() {
    const notes = [587.3, 739.99, 880.0, 1174.7, 1479.98];
    notes.forEach((freq, i) => {
      this.tone({ freq, type: 'triangle', dur: 1.6, gain: 0.12, when: i * 0.14, attack: 0.01, release: 1.3, lowpass: 4000 });
      this.tone({ freq: freq * 2, type: 'sine', dur: 1.0, gain: 0.05, when: i * 0.14, release: 0.8 });
    });
    this.tone({ freq: 146.83, type: 'sine', dur: 2.4, gain: 0.1, release: 2.0, when: 0.1 });
  }

  lose() {
    const notes = [392.0, 329.63, 261.63, 196.0];
    notes.forEach((freq, i) => {
      this.tone({ freq, type: 'triangle', dur: 1.3, gain: 0.12, when: i * 0.19, release: 1.1, lowpass: 1600 });
    });
    this.tone({ freq: 98, type: 'sine', dur: 2.6, gain: 0.12, release: 2.2, when: 0.3, slideTo: 65 });
    this.noise({ dur: 1.6, gain: 0.06, filterType: 'lowpass', freq: 600, freqTo: 120, q: 0.6 });
  }

  // ------------------------------------------------------------ music

  startWind() {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 420;
    filter.Q.value = 0.6;
    const gain = ctx.createGain();
    gain.gain.value = 0.035;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicBus);
    src.start();
  }

  scheduleMusic() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const barLength = 3.2;
    while (this.nextBarTime < ctx.currentTime + 0.5) {
      this.playBar(this.bar, this.nextBarTime - ctx.currentTime);
      this.nextBarTime += barLength;
      this.bar++;
    }
  }

  playBar(index, delay) {
    const chords = [
      [50, 54, 57, 62],
      [47, 50, 54, 59],
      [43, 47, 50, 55],
      [45, 49, 52, 57],
    ];
    const chord = chords[index % chords.length];
    const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

    chord.forEach((note, i) => {
      this.tone({
        freq: midi(note),
        type: 'triangle',
        dur: 3.4,
        gain: 0.045,
        attack: 0.7,
        release: 1.6,
        when: delay + i * 0.03,
        bus: this.musicBus,
        detune: i % 2 === 0 ? -4 : 4,
        lowpass: 2200,
      });
    });

    this.tone({
      freq: midi(chord[0] - 12),
      type: 'sine',
      dur: 2.2,
      gain: 0.1,
      attack: 0.05,
      release: 1.4,
      when: delay,
      bus: this.musicBus,
    });

    const melodies = [
      [74, -1, 76, 78, -1, 76, 74, 71],
      [78, 76, -1, 74, 71, -1, 74, 76],
      [71, -1, 74, 76, 78, 76, -1, 74],
      [76, 74, 71, -1, 74, 76, 78, -1],
    ];
    const line = melodies[index % melodies.length];
    const step = 0.4;
    line.forEach((note, i) => {
      if (note < 0) return;
      this.tone({
        freq: midi(note),
        type: 'triangle',
        dur: 0.55,
        gain: 0.035,
        attack: 0.008,
        release: 0.45,
        when: delay + i * step,
        bus: this.musicBus,
        lowpass: 3200,
      });
      if (i % 4 === 0) {
        this.tone({
          freq: midi(note + 12),
          type: 'sine',
          dur: 0.9,
          gain: 0.02,
          attack: 0.02,
          release: 0.8,
          when: delay + i * step,
          bus: this.musicBus,
        });
      }
    });
  }

  suspend() {
    if (this.ctx && this.ctx.state === 'running') this.ctx.suspend();
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }
}
