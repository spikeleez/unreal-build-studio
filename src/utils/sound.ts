import type { NotificationSoundPreset } from "../types/models";

export type SoundEventKind = "success" | "stage" | "failed";

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === "closed") {
    sharedAudioCtx = new Ctor();
  }
  return sharedAudioCtx;
}

interface ToneStep {
  freq: number;
  startOffset: number;
  duration: number;
  type: OscillatorType;
  gainMul?: number;
}

function getPattern(
  kind: SoundEventKind,
  preset: NotificationSoundPreset
): ToneStep[] {
  if (kind === "failed") {
    switch (preset) {
      case "pulse":
        return [
          { freq: 311.13, startOffset: 0, duration: 0.14, type: "triangle", gainMul: 0.9 },
          { freq: 233.08, startOffset: 0.13, duration: 0.24, type: "triangle", gainMul: 0.85 },
        ];
      case "bell":
        return [
          { freq: 392.0, startOffset: 0, duration: 0.18, type: "sine", gainMul: 0.9 },
          { freq: 293.66, startOffset: 0.14, duration: 0.30, type: "sine", gainMul: 0.8 },
        ];
      case "synth":
        return [
          { freq: 277.18, startOffset: 0, duration: 0.15, type: "sawtooth", gainMul: 0.45 },
          { freq: 207.65, startOffset: 0.14, duration: 0.26, type: "sawtooth", gainMul: 0.45 },
        ];
      case "chime":
      default:
        return [
          { freq: 349.23, startOffset: 0, duration: 0.16, type: "sine", gainMul: 0.9 },
          { freq: 261.63, startOffset: 0.14, duration: 0.28, type: "sine", gainMul: 0.85 },
        ];
    }
  }

  if (kind === "stage") {
    switch (preset) {
      case "pulse":
        return [
          { freq: 587.33, startOffset: 0, duration: 0.10, type: "triangle", gainMul: 0.65 },
          { freq: 783.99, startOffset: 0.08, duration: 0.16, type: "triangle", gainMul: 0.7 },
        ];
      case "bell":
        return [
          { freq: 659.25, startOffset: 0, duration: 0.22, type: "sine", gainMul: 0.7 },
          { freq: 987.77, startOffset: 0.06, duration: 0.26, type: "sine", gainMul: 0.45 },
        ];
      case "synth":
        return [
          { freq: 523.25, startOffset: 0, duration: 0.12, type: "triangle", gainMul: 0.6 },
          { freq: 659.25, startOffset: 0.09, duration: 0.18, type: "triangle", gainMul: 0.6 },
        ];
      case "chime":
      default:
        return [
          { freq: 587.33, startOffset: 0, duration: 0.14, type: "sine", gainMul: 0.7 },
          { freq: 880.0, startOffset: 0.09, duration: 0.20, type: "sine", gainMul: 0.65 },
        ];
    }
  }

  // kind === "success"
  switch (preset) {
    case "pulse":
      return [
        { freq: 523.25, startOffset: 0, duration: 0.11, type: "triangle", gainMul: 0.75 },
        { freq: 659.25, startOffset: 0.09, duration: 0.13, type: "triangle", gainMul: 0.8 },
        { freq: 1046.5, startOffset: 0.18, duration: 0.28, type: "triangle", gainMul: 0.85 },
      ];
    case "bell":
      return [
        { freq: 659.25, startOffset: 0, duration: 0.34, type: "sine", gainMul: 0.85 },
        { freq: 987.77, startOffset: 0.08, duration: 0.38, type: "sine", gainMul: 0.65 },
        { freq: 1318.51, startOffset: 0.16, duration: 0.44, type: "sine", gainMul: 0.5 },
      ];
    case "synth":
      return [
        { freq: 440.0, startOffset: 0, duration: 0.28, type: "triangle", gainMul: 0.6 },
        { freq: 554.37, startOffset: 0.06, duration: 0.30, type: "triangle", gainMul: 0.6 },
        { freq: 659.25, startOffset: 0.12, duration: 0.36, type: "triangle", gainMul: 0.7 },
        { freq: 880.0, startOffset: 0.18, duration: 0.40, type: "sine", gainMul: 0.65 },
      ];
    case "chime":
    default:
      return [
        { freq: 587.33, startOffset: 0, duration: 0.20, type: "sine", gainMul: 0.8 },
        { freq: 739.99, startOffset: 0.09, duration: 0.24, type: "sine", gainMul: 0.8 },
        { freq: 1174.66, startOffset: 0.18, duration: 0.36, type: "sine", gainMul: 0.75 },
      ];
  }
}

export async function playNotificationSound(
  kind: SoundEventKind,
  preset: NotificationSoundPreset = "chime",
  volumePercent = 75
): Promise<void> {
  const clampedVol = Math.max(0, Math.min(100, volumePercent));
  if (clampedVol <= 0) return;

  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    if (ctx.state === "suspended") {
      await ctx.resume();
    }
    const now = ctx.currentTime + 0.01;
    const masterGain = (clampedVol / 100) * 0.24;
    const steps = getPattern(kind, preset);

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(3600, now);
    filter.connect(ctx.destination);

    for (const step of steps) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = step.type;
      osc.frequency.setValueAtTime(step.freq, now + step.startOffset);

      const peak = masterGain * (step.gainMul ?? 1);
      const t0 = now + step.startOffset;
      const tAttack = t0 + 0.014;
      const tEnd = t0 + step.duration;

      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(Math.max(0.0002, peak), tAttack);
      gain.gain.exponentialRampToValueAtTime(0.0001, tEnd);

      osc.connect(gain);
      gain.connect(filter);

      osc.start(t0);
      osc.stop(tEnd + 0.02);
    }
  } catch {
    // Ignore audio device absence on headless machines
  }
}
