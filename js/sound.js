/**
 * Tiny synthesized soundscape. No audio files, no autoplay: the first enabled
 * note is always the result of a user gesture.
 */
export class Soundscape {
  constructor() {
    this.enabled = false;
    this.context = null;
    this.master = null;
    this.drone = [];
  }

  async enable() {
    if (!this.context) this.createGraph();
    if (this.context.state === 'suspended') await this.context.resume();
    this.enabled = true;
    this.master.gain.cancelScheduledValues(this.context.currentTime);
    this.master.gain.setTargetAtTime(0.5, this.context.currentTime, 0.5);
    return true;
  }

  disable() {
    this.enabled = false;
    if (!this.context) return;
    this.master.gain.setTargetAtTime(0.0001, this.context.currentTime, 0.25);
  }

  createGraph() {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    this.context = new AudioContext();
    this.master = this.context.createGain();
    this.master.gain.value = 0.0001;
    this.master.connect(this.context.destination);

    const filter = this.context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 520;
    filter.Q.value = 0.4;
    filter.connect(this.master);

    const notes = [110, 164.81, 220, 329.63];
    notes.forEach((frequency, index) => {
      const oscillator = this.context.createOscillator();
      oscillator.type = index % 2 ? 'sine' : 'triangle';
      oscillator.frequency.value = frequency;
      const gain = this.context.createGain();
      gain.gain.value = index === 0 ? 0.028 : 0.012;
      const lfo = this.context.createOscillator();
      lfo.frequency.value = 0.045 + index * 0.018;
      const lfoGain = this.context.createGain();
      lfoGain.gain.value = 0.004 + index * 0.002;
      lfo.connect(lfoGain);
      lfoGain.connect(gain.gain);
      oscillator.connect(gain);
      gain.connect(filter);
      oscillator.start();
      lfo.start();
      this.drone.push({ oscillator, lfo });
    });
  }

  chime(kind = 'tree') {
    if (!this.enabled || !this.context) return;
    const now = this.context.currentTime;
    const frequencies =
      kind === 'blessing'
        ? [523.25, 659.25, 783.99]
        : kind === 'number'
          ? [587.33, 880]
          : kind === 'cloud'
            ? [440, 659.25]
            : [523.25, 783.99, 1046.5];
    frequencies.forEach((frequency, index) => {
      const oscillator = this.context.createOscillator();
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;
      const gain = this.context.createGain();
      const start = now + index * 0.08;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.055 / (index + 1), start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.5 + index * 0.2);
      oscillator.connect(gain);
      gain.connect(this.master);
      oscillator.start(start);
      oscillator.stop(start + 2.2);
    });
  }

  sparkle() {
    if (!this.enabled || !this.context) return;
    this.chime('firework');
  }
}
