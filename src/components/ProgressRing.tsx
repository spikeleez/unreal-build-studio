import React from "react";

export const ProgressRing: React.FC<{ percent: number; size: number; className?: string }> = ({
  percent,
  size,
  className = "",
}) => {
  const stroke = Math.max(2, size / 8);
  const radius = (size - stroke) / 2;
  const length = 2 * Math.PI * radius;
  const clamped = Math.max(4, Math.min(100, percent));
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      aria-hidden="true"
      className={`-rotate-90 text-[var(--profile-ink)] ${className}`}
    >
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        strokeWidth={stroke}
        className="stroke-[var(--fill-hover)]"
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="currentColor"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={length}
        strokeDashoffset={length * (1 - clamped / 100)}
        className="transition-[stroke-dashoffset] duration-500 ease-out"
      />
    </svg>
  );
};
