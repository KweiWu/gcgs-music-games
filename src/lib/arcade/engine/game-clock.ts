
export class GameClock {
  private context: AudioContext | null = null;
  private audioBuffer: AudioBuffer | null = null;
  private audioSource: AudioBufferSourceNode | null = null;
  private audioStartSec = 0;
  private startedAt = 0;
  private elapsedBeforePause = 0;
  private running = false;

  private stopAudioSource() {
    if (this.audioSource) {
      try {
        this.audioSource.stop();
      } catch {
        // Ignore if already stopped.
      }
      this.audioSource.disconnect();
      this.audioSource = null;
    }
  }

  private startAudioSource(elapsedSec: number) {
    if (!this.context || !this.audioBuffer) return;

    this.stopAudioSource();

    const source = this.context.createBufferSource();
    source.buffer = this.audioBuffer;
    source.connect(this.context.destination);

    // Position inside the track; negative means still in the lead-in.
    const trackPosition = elapsedSec - this.audioStartSec;

    if (trackPosition < 0) {
      source.start(this.context.currentTime - trackPosition, 0);
      this.audioSource = source;
    } else if (trackPosition < this.audioBuffer.duration) {
      source.start(0, trackPosition);
      this.audioSource = source;
    }
  }

  /** Use an already-decoded backing track (or null for no music). */
  setAudioBuffer(buffer: AudioBuffer | null) {
    this.stopAudioSource();
    this.audioBuffer = buffer;
  }

  hasAudio() {
    return this.audioBuffer !== null;
  }

  /** Clock time (ms) at which the backing track should start playing. */
  setAudioStartMs(ms: number) {
    this.audioStartSec = Math.max(0, ms) / 1000;
  }

  async loadAudioUrl(url: string) {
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

    const response = await fetch(url);
    const arrayBuffer = await response.arrayBuffer();
    this.audioBuffer = await this.context.decodeAudioData(arrayBuffer);
  }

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
    this.startAudioSource(0);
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
    this.startAudioSource(this.elapsedBeforePause);
  }

  pause() {
    if (!this.context || !this.running) return;

    this.elapsedBeforePause =
      this.context.currentTime - this.startedAt;

    this.running = false;
    this.stopAudioSource();
  }

  reset() {
    this.elapsedBeforePause = 0;
    this.running = false;
    this.startedAt = 0;
    this.stopAudioSource();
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
    gain.gain.exponentialRampToValueAtTime(0.09, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);

    oscillator.connect(gain);
    gain.connect(this.context.destination);

    oscillator.start(now);
    oscillator.stop(now + 0.06);
  }

  // Classic crisp maimai-style Tap / Break hit sound effect.
  playTapSe(isBreak = false) {
    if (!this.context || !this.running) return;

    const now = this.context.currentTime;

    // Bright percussive snap.
    const snapOsc = this.context.createOscillator();
    const snapGain = this.context.createGain();
    snapOsc.type = "triangle";
    snapOsc.frequency.setValueAtTime(isBreak ? 1680 : 1320, now);
    snapOsc.frequency.exponentialRampToValueAtTime(
      isBreak ? 520 : 420,
      now + 0.055
    );

    snapGain.gain.setValueAtTime(0.0001, now);
    snapGain.gain.exponentialRampToValueAtTime(
      isBreak ? 0.24 : 0.16,
      now + 0.004
    );
    snapGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);

    snapOsc.connect(snapGain);
    snapGain.connect(this.context.destination);
    snapOsc.start(now);
    snapOsc.stop(now + 0.08);

    // Extra resonant punch for Break notes.
    if (isBreak) {
      const punchOsc = this.context.createOscillator();
      const punchGain = this.context.createGain();
      punchOsc.type = "sine";
      punchOsc.frequency.setValueAtTime(220, now);
      punchOsc.frequency.exponentialRampToValueAtTime(75, now + 0.14);

      punchGain.gain.setValueAtTime(0.0001, now);
      punchGain.gain.exponentialRampToValueAtTime(0.28, now + 0.006);
      punchGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);

      punchOsc.connect(punchGain);
      punchGain.connect(this.context.destination);
      punchOsc.start(now);
      punchOsc.stop(now + 0.16);
    }
  }

  // Airy shimmer sweep for Slide start/completion.
  playSlideSe() {
    if (!this.context || !this.running) return;

    const now = this.context.currentTime;
    const osc = this.context.createOscillator();
    const gain = this.context.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(1480, now + 0.14);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.11, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

    osc.connect(gain);
    gain.connect(this.context.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  // Crystal chime for Touch notes (+ bright shimmer burst for Firework).
  playTouchSe(isFirework = false) {
    if (!this.context || !this.running) return;

    const now = this.context.currentTime;
    const osc = this.context.createOscillator();
    const gain = this.context.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(isFirework ? 1560 : 1180, now);
    osc.frequency.exponentialRampToValueAtTime(
      isFirework ? 2340 : 1520,
      now + 0.09
    );

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(
      isFirework ? 0.18 : 0.12,
      now + 0.008
    );
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);

    osc.connect(gain);
    gain.connect(this.context.destination);
    osc.start(now);
    osc.stop(now + 0.13);

    if (isFirework) {
      const sparkle = this.context.createOscillator();
      const sparkleGain = this.context.createGain();
      sparkle.type = "triangle";
      sparkle.frequency.setValueAtTime(980, now + 0.02);
      sparkle.frequency.exponentialRampToValueAtTime(2600, now + 0.22);

      sparkleGain.gain.setValueAtTime(0.0001, now + 0.02);
      sparkleGain.gain.exponentialRampToValueAtTime(0.14, now + 0.04);
      sparkleGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

      sparkle.connect(sparkleGain);
      sparkleGain.connect(this.context.destination);
      sparkle.start(now + 0.02);
      sparkle.stop(now + 0.25);
    }
  }

  async dispose() {
    this.running = false;
    this.elapsedBeforePause = 0;
    this.stopAudioSource();

    if (this.context) {
      await this.context.close();
      this.context = null;
    }
  }
}
