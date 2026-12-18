import React, { useEffect, useRef } from "react";
import type { AppAuraState, ProfileAccentColor, ThemeMode } from "../types/models";

interface AmbientAuraCanvasProps {
  theme: ThemeMode;
  accent?: ProfileAccentColor;
  auraState: AppAuraState;
  progressPercent: number;
  particlesEnabled: boolean;
}

interface AtomParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  baseSpeed: number;
  radius: number;
  depth: number;
  phase: number;
  orbitFreq: number;
  orbitAmp: number;
  mix: number; // 0..1 blend between primary & secondary tone
  glowTier: 0 | 1 | 2; // 0 = dust atom, 1 = mid atom, 2 = hero luminous atom
}

interface RgbColor {
  r: number;
  g: number;
  b: number;
}

function hexToRgb(hex: string): RgbColor {
  const clean = hex.replace("#", "");
  const num = parseInt(clean, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpRgb(from: RgbColor, to: RgbColor, t: number): RgbColor {
  return {
    r: lerp(from.r, to.r, t),
    g: lerp(from.g, to.g, t),
    b: lerp(from.b, to.b, t),
  };
}

function rgbaStr(c: RgbColor, alpha: number): string {
  return `rgba(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)}, ${alpha.toFixed(3)})`;
}

interface StateVisualTarget {
  primary: RgbColor;
  secondary: RgbColor;
  speedMultiplier: number;
  alphaMultiplier: number;
  auroraOpacity: number;
}

const IDLE_ACCENT_PAIR: Record<ProfileAccentColor, [string, string]> = {
  mint: ["#34d399", "#38bdf8"],
  blue: ["#38bdf8", "#818cf8"],
  purple: ["#a78bfa", "#f472b6"],
  pink: ["#f472b6", "#fb923c"],
  orange: ["#fb923c", "#facc15"],
  yellow: ["#fde047", "#f59e0b"],
  ruby: ["#fb7185", "#ef4444"],
  titanium: ["#cbd5e1", "#38bdf8"],
};

function resolveVisualTarget(
  state: AppAuraState,
  theme: ThemeMode,
  accent: ProfileAccentColor = "mint"
): StateVisualTarget {
  const isLight = theme === "light";

  switch (state) {
    case "running":
      return {
        primary: hexToRgb("#0091ff"),
        secondary: hexToRgb("#38bdf8"),
        speedMultiplier: 1.85,
        alphaMultiplier: isLight ? 1.25 : 1.18,
        auroraOpacity: 1,
      };
    case "warning":
    case "steam_guard":
      return {
        primary: hexToRgb("#ffd600"),
        secondary: hexToRgb("#f59e0b"),
        speedMultiplier: 1.35,
        alphaMultiplier: isLight ? 1.3 : 1.2,
        auroraOpacity: 1,
      };
    case "failed":
      return {
        primary: hexToRgb("#ff4245"),
        secondary: hexToRgb("#f43f5e"),
        speedMultiplier: 0.72,
        alphaMultiplier: isLight ? 1.25 : 1.18,
        auroraOpacity: 1,
      };
    case "success":
      return {
        primary: hexToRgb("#30d158"),
        secondary: hexToRgb("#34d399"),
        speedMultiplier: 1.5,
        alphaMultiplier: isLight ? 1.3 : 1.22,
        auroraOpacity: 1,
      };
    case "idle":
    default: {
      const [accPrimary, accSecondary] = IDLE_ACCENT_PAIR[accent] ?? IDLE_ACCENT_PAIR.mint;
      const basePrimary = hexToRgb(isLight ? "#334155" : "#e4e7ee");
      const baseSecondary = hexToRgb(isLight ? "#64748b" : "#94a3b8");
      return {
        primary: lerpRgb(basePrimary, hexToRgb(accPrimary), isLight ? 0.55 : 0.48),
        secondary: lerpRgb(baseSecondary, hexToRgb(accSecondary), isLight ? 0.5 : 0.45),
        speedMultiplier: 0.68,
        alphaMultiplier: isLight ? 0.84 : 0.88,
        auroraOpacity: 0,
      };
    }
  }
}

const ATOM_COUNT = 320;

export const AmbientAuraCanvas: React.FC<AmbientAuraCanvasProps> = ({
  theme,
  accent = "mint",
  auraState,
  progressPercent,
  particlesEnabled,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef({
    theme,
    accent,
    auraState,
    progressPercent,
    particlesEnabled,
  });

  stateRef.current = {
    theme,
    accent,
    auraState,
    progressPercent,
    particlesEnabled,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const atoms: AtomParticle[] = Array.from({ length: ATOM_COUNT }, (_, i) => {
      const depth = 0.25 + Math.random() * 0.75;
      const glowTier: 0 | 1 | 2 = i % 12 === 0 ? 2 : i % 4 === 0 ? 1 : 0;
      const radius =
        glowTier === 2
          ? 1.25 + depth * 0.65
          : glowTier === 1
          ? 0.85 + depth * 0.45
          : 0.45 + depth * 0.45;

      return {
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.28,
        vy: -(0.16 + Math.random() * 0.34) * (0.5 + depth * 0.7),
        baseSpeed: 0.35 + depth * 0.75,
        radius,
        depth,
        phase: Math.random() * Math.PI * 2,
        orbitFreq: 0.45 + Math.random() * 0.85,
        orbitAmp: 0.14 + depth * 0.26,
        mix: Math.random(),
        glowTier,
      };
    });

    const pointer = { x: -9999, y: -9999, active: false };
    const onMouseMove = (e: MouseEvent) => {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.active = true;
    };
    const onMouseLeave = () => {
      pointer.active = false;
    };

    window.addEventListener("mousemove", onMouseMove, { passive: true });
    window.addEventListener("mouseleave", onMouseLeave, { passive: true });
    window.addEventListener("resize", resize);

    const initial = resolveVisualTarget(
      stateRef.current.auraState,
      stateRef.current.theme,
      stateRef.current.accent
    );
    let currentPrimary = initial.primary;
    let currentSecondary = initial.secondary;
    let currentSpeed = initial.speedMultiplier;
    let currentAlphaMult = initial.alphaMultiplier;
    let currentAuroraOpacity = initial.auroraOpacity;
    let currentProgress = stateRef.current.progressPercent;

    let rafId = 0;
    let lastTime = performance.now();

    const renderFrame = (now: number) => {
      rafId = requestAnimationFrame(renderFrame);
      if (document.hidden) {
        lastTime = now;
        return;
      }

      const dt = Math.min((now - lastTime) / 16.6667, 2.5);
      lastTime = now;
      const timeSec = now * 0.001;

      const cur = stateRef.current;
      const target = resolveVisualTarget(cur.auraState, cur.theme, cur.accent);
      const isLight = cur.theme === "light";

      const smooth = 0.055 * dt;
      currentPrimary = lerpRgb(currentPrimary, target.primary, smooth);
      currentSecondary = lerpRgb(currentSecondary, target.secondary, smooth);

      const progressBoost =
        cur.auraState === "running"
          ? (Math.max(0, Math.min(100, cur.progressPercent)) / 100) * 1.15
          : 0;
      const targetSpeed = reducedMotion
        ? 0.18
        : target.speedMultiplier + progressBoost;

      currentSpeed = lerp(currentSpeed, targetSpeed, smooth);
      currentAlphaMult = lerp(currentAlphaMult, target.alphaMultiplier, smooth);
      currentAuroraOpacity = lerp(currentAuroraOpacity, target.auroraOpacity, smooth * 0.9);
      currentProgress = lerp(currentProgress, cur.progressPercent, smooth * 1.5);

      ctx.clearRect(0, 0, width, height);

      // Build-state colored aurora glow ONLY when non-idle (fades cleanly to 0 in Hub/idle)
      if (currentAuroraOpacity > 0.01) {
        const blobAlpha =
          (isLight ? 0.085 : cur.theme === "onyx" ? 0.15 : 0.125) * currentAuroraOpacity;

        const orb1X = width * (0.18 + Math.sin(timeSec * 0.22) * 0.09);
        const orb1Y = height * (0.12 + Math.cos(timeSec * 0.18) * 0.07);
        const orb1R = Math.max(width, height) * 0.52;
        const g1 = ctx.createRadialGradient(orb1X, orb1Y, 0, orb1X, orb1Y, orb1R);
        g1.addColorStop(0, rgbaStr(currentPrimary, blobAlpha));
        g1.addColorStop(0.55, rgbaStr(currentSecondary, blobAlpha * 0.35));
        g1.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g1;
        ctx.fillRect(0, 0, width, height);

        const orb2X = width * (0.82 + Math.cos(timeSec * 0.19) * 0.08);
        const orb2Y = height * (0.82 + Math.sin(timeSec * 0.21) * 0.08);
        const orb2R = Math.max(width, height) * 0.48;
        const g2 = ctx.createRadialGradient(orb2X, orb2Y, 0, orb2X, orb2Y, orb2R);
        g2.addColorStop(0, rgbaStr(currentSecondary, blobAlpha * 0.95));
        g2.addColorStop(0.55, rgbaStr(currentPrimary, blobAlpha * 0.3));
        g2.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g2;
        ctx.fillRect(0, 0, width, height);

        if (cur.auraState === "running") {
          const pulse = 0.8 + Math.sin(timeSec * 3.0) * 0.2;
          const beamX = width * (0.15 + (currentProgress / 100) * 0.72);
          const beamR = Math.max(width * 0.34, 300);
          const gb = ctx.createRadialGradient(beamX, 0, 0, beamX, 0, beamR);
          gb.addColorStop(
            0,
            rgbaStr(currentPrimary, (isLight ? 0.1 : 0.16) * pulse * currentAuroraOpacity)
          );
          gb.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = gb;
          ctx.fillRect(0, 0, width, height);
        }
      }

      if (!cur.particlesEnabled) return;

      // Very subtle whisper spotlight near cursor (no harsh flashlight glow)
      if (pointer.active && !reducedMotion) {
        const hg = ctx.createRadialGradient(pointer.x, pointer.y, 0, pointer.x, pointer.y, 110);
        hg.addColorStop(
          0,
          rgbaStr(currentPrimary, (isLight ? 0.01 : 0.015) * Math.max(currentAlphaMult, 0.8))
        );
        hg.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = hg;
        ctx.fillRect(0, 0, width, height);
      }

      // Render 320 fine solid filled atomic micro-spheres (subtle & dense)
      const baseAlpha = isLight ? 0.12 : 0.15;
      const isFailure = cur.auraState === "failed";
      const isRunning = cur.auraState === "running";
      const isSuccess = cur.auraState === "success";

      for (let i = 0; i < atoms.length; i++) {
        const a = atoms[i];
        const waveX = Math.sin(timeSec * a.orbitFreq + a.phase) * a.orbitAmp;
        const waveY = Math.cos(timeSec * (a.orbitFreq * 0.8) + a.phase) * (a.orbitAmp * 0.45);

        const riseFactor = isFailure ? -0.65 : isSuccess ? 1.35 : isRunning ? 1.55 : 1.0;

        if (!reducedMotion) {
          a.x += (a.vx * currentSpeed + waveX) * dt;
          a.y += (a.vy * currentSpeed * riseFactor + waveY * 0.3) * dt;
          a.vx *= 0.985;
        }

        // Gentle magnetic cursor deflection with subtle highlight
        let cursorEnergy = 0;
        if (pointer.active && !reducedMotion) {
          const dx = a.x - pointer.x;
          const dy = a.y - pointer.y;
          const distSq = dx * dx + dy * dy;
          const radius = 130;
          if (distSq > 0.25 && distSq < radius * radius) {
            const dist = Math.sqrt(distSq);
            const strength = 1 - dist / radius;
            const force = strength * strength * 0.85;
            a.vx += (dx / dist) * force * 0.12 * dt;
            a.x += (dx / dist) * force * 0.9 * dt;
            a.y += (dy / dist) * force * 0.9 * dt;
            cursorEnergy = strength;
          }
        }

        // Seamless wrapping across viewport edges
        if (a.y < -14) {
          a.y = height + 14;
          a.x = Math.random() * width;
          a.vx = (Math.random() - 0.5) * 0.25;
        } else if (a.y > height + 14) {
          a.y = -14;
          a.x = Math.random() * width;
          a.vx = (Math.random() - 0.5) * 0.25;
        }
        if (a.x < -14) a.x = width + 14;
        if (a.x > width + 14) a.x = -14;

        const color = lerpRgb(currentPrimary, currentSecondary, a.mix);
        const pulse = 0.76 + Math.sin(timeSec * 1.6 + a.phase) * 0.24;
        const depthFade = 0.35 + a.depth * 0.65;
        const alpha = Math.min(
          0.42,
          (baseAlpha * depthFade * pulse + cursorEnergy * 0.08) * currentAlphaMult
        );

        // Minimal soft micro-halo only on rare tier-2 hero atoms
        if (a.glowTier === 2) {
          ctx.fillStyle = rgbaStr(color, alpha * 0.11);
          ctx.beginPath();
          ctx.arc(a.x, a.y, a.radius * 2.0, 0, Math.PI * 2);
          ctx.fill();
        }

        // Crisp filled atomic micro-dot (100% solid inside — never hollow)
        ctx.fillStyle = rgbaStr(color, alpha);
        ctx.beginPath();
        ctx.arc(a.x, a.y, a.radius, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    rafId = requestAnimationFrame(renderFrame);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseleave", onMouseLeave);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-0"
    />
  );
};
