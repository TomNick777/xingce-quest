// Web Audio API synthesized console sound effects (zero external audio files needed)
class ConsoleSound {
  private ctx: AudioContext | null = null;
  public enabled = true;

  private getCtx(): AudioContext | null {
    if (!this.enabled) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(freq: number, duration: number, type: OscillatorType = 'sine', gain = 0.08, delay = 0) {
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  move() {
    this.tone(420, 0.045, 'triangle', 0.04);
  }

  select() {
    this.tone(580, 0.06, 'sine', 0.06);
  }

  back() {
    this.tone(310, 0.075, 'triangle', 0.05, 0);
    this.tone(240, 0.09, 'triangle', 0.04, 0.04);
  }

  tab() {
    this.tone(510, 0.055, 'triangle', 0.05, 0);
    this.tone(680, 0.065, 'sine', 0.045, 0.03);
  }

  drawerOpen() {
    this.tone(392, 0.08, 'sine', 0.05, 0);
    this.tone(587.33, 0.12, 'sine', 0.06, 0.045);
  }

  drawerClose() {
    this.tone(523.25, 0.07, 'sine', 0.045, 0);
    this.tone(349.23, 0.1, 'sine', 0.045, 0.04);
  }

  bigPictureEnter() {
    this.tone(261.63, 0.18, 'triangle', 0.07, 0);
    this.tone(392.0, 0.2, 'triangle', 0.07, 0.08);
    this.tone(523.25, 0.26, 'sine', 0.08, 0.16);
    this.tone(659.25, 0.34, 'sine', 0.07, 0.24);
  }

  bigPictureExit() {
    this.tone(523.25, 0.1, 'triangle', 0.055, 0);
    this.tone(392.0, 0.12, 'triangle', 0.055, 0.07);
    this.tone(261.63, 0.18, 'sine', 0.05, 0.14);
  }

  correct(combo = 1) {
    const pitchBoost = Math.min(260, (combo - 1) * 28);
    this.tone(523.25 + pitchBoost, 0.09, 'triangle', 0.08, 0);
    this.tone(659.25 + pitchBoost, 0.14, 'triangle', 0.09, 0.07);
  }

  wrong() {
    this.tone(220, 0.12, 'sawtooth', 0.05, 0);
    this.tone(165, 0.2, 'sawtooth', 0.05, 0.1);
  }

  achievement() {
    this.tone(523.25, 0.12, 'triangle', 0.09, 0);
    this.tone(659.25, 0.12, 'triangle', 0.09, 0.09);
    this.tone(783.99, 0.14, 'triangle', 0.09, 0.18);
    this.tone(1046.5, 0.28, 'triangle', 0.11, 0.27);
  }
}

export const sound = new ConsoleSound();
