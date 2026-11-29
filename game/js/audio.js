// Procedural sound for Jembatan Kiln: every effect is a WebAudio oscillator
// or filtered noise burst, so the game ships no sound files at all.
export function createAudio() {
  const audio = {
    ctx: null,
    enabled: true,
    ensure() {
      if (!this.ctx) {
        try {
          const Ctx = window.AudioContext || window.webkitAudioContext;
          this.ctx = new Ctx();
        } catch {
          this.ctx = null;
        }
      }
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return this.ctx;
    },
    blip(freq, dur, type = 'sine', gain = 0.08) {
      if (!this.enabled) return;
      const ctx = this.ensure();
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const amp = ctx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      amp.gain.setValueAtTime(gain, ctx.currentTime);
      amp.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
      osc.connect(amp).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + dur);
    },
    noise(dur, gain = 0.15, freq = 800) {
      if (!this.enabled) return;
      const ctx = this.ensure();
      if (!ctx) return;
      const length = Math.floor(ctx.sampleRate * dur);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = freq;
      const amp = ctx.createGain();
      amp.gain.value = gain;
      src.connect(filter).connect(amp).connect(ctx.destination);
      src.start();
    },
    place() { this.blip(520, 0.08, 'triangle', 0.06); },
    erase() { this.blip(220, 0.1, 'square', 0.05); },
    snap() { this.noise(0.18, 0.2, 500); this.blip(90, 0.2, 'sawtooth', 0.08); },
    win() {
      [523, 659, 784, 1047].forEach((freq, i) => {
        setTimeout(() => this.blip(freq, 0.25, 'triangle', 0.09), i * 110);
      });
    },
    lose() { this.noise(0.4, 0.18, 300); this.blip(70, 0.4, 'sawtooth', 0.08); },
  };
  return audio;
}
