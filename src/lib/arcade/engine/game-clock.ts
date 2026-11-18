
export class GameClock {
  private context: AudioContext | null = null;
  private startedAt = 0;
  private elapsedBeforePause = 0;
  private running = false;

  async start() {
    if (!this.context) {
      const AudioContextClass =
        window.AudioContext ||
        (
          window as typeof window & {
            webkitAudioContext?: typeof AudioContext;
          }
        ).webkitAudioContext;

      if (!AudioContextClass) {
        throw new Error("Web Audio API is not supported.");
      }

      this.context = new AudioContextClass();
    }

    if (this.context.state === "suspended") {
      await this.context.resume();
    }

    this.elapsedBeforePause = 0;
    this.startedAt = this.context.currentTime;
    this.running = true;
  }

  async resume() {
    if (!this.context) {
      await this.start();
      return;
    }

    if (this.context.state === "suspended") {
      await this.context.resume();
    }

    if (this.running) return;

    this.startedAt =
      this.context.currentTime - this.elapsedBeforePause;

    this.running = true;
  }

  pause() {
    if (!this.context || !this.running) return;

    this.elapsedBeforePause =
      this.context.currentTime - this.startedAt;

    this.running = false;
  }

  reset() {
    this.elapsedBeforePause = 0;
    this.running = false;
    this.startedAt = 0;
  }

  getTimeMs() {
    if (!this.context) return 0;

    const elapsed = this.running
      ? this.context.currentTime - this.startedAt
      : this.elapsedBeforePause;

    return Math.max(0, elapsed * 1000);
  }

  isRunning() {
    return this.running;
  }

  playClick(frequency = 880) {
    if (!this.context || !this.running) return;

    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();

    const now = this.context.currentTime;

    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(frequency, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.12, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);

    oscillator.connect(gain);
    gain.connect(this.context.destination);

    oscillator.start(now);
    oscillator.stop(now + 0.07);
  }

  async dispose() {
    this.running = false;
    this.elapsedBeforePause = 0;

    if (this.context) {
      await this.context.close();
      this.context = null;
    }
  }
}
