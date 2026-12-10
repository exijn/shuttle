/** WebAudio로 합성한 효과음. 외부 음원 파일 없음. */
export class SfxEngine {
  private ctx: AudioContext | null = null;

  private ensureCtx(): AudioContext {
    if (!this.ctx) this.ctx = new AudioContext();
    return this.ctx;
  }

  resume(): void {
    const ctx = this.ensureCtx();
    if (ctx.state === "suspended") void ctx.resume();
  }

  private blip(freq: number, duration: number, type: OscillatorType, gainPeak: number): void {
    const ctx = this.ensureCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(gainPeak, ctx.currentTime + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  }

  hit(): void {
    this.blip(520, 0.08, "square", 0.15);
  }

  smash(): void {
    this.blip(260, 0.12, "sawtooth", 0.2);
  }

  net(): void {
    this.blip(140, 0.18, "triangle", 0.18);
  }

  score(): void {
    this.blip(660, 0.1, "sine", 0.18);
    setTimeout(() => this.blip(880, 0.15, "sine", 0.18), 90);
  }

  fault(): void {
    this.blip(180, 0.25, "sawtooth", 0.15);
  }
}
