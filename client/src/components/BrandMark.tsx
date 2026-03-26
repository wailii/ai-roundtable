import { useId } from "react";
import { cn } from "@/lib/utils";

interface BrandMarkProps {
  className?: string;
  labelClassName?: string;
  showLabel?: boolean;
  size?: number;
  compact?: boolean;
  subtle?: boolean;
}

export default function BrandMark({
  className,
  labelClassName,
  showLabel = true,
  size = 40,
  compact = false,
  subtle = false,
}: BrandMarkProps) {
  const gradientId = useId().replace(/:/g, "");
  const ringGradientId = `${gradientId}-ring`;
  const coreGradientId = `${gradientId}-core`;
  const outer = subtle
    ? "rgba(99, 102, 241, 0.14)"
    : "rgba(56, 189, 248, 0.2)";

  return (
    <div
      className={cn(
        "inline-flex items-center gap-3",
        compact && "gap-2",
        className
      )}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 64 64"
        width={size}
        height={size}
        className="shrink-0"
        fill="none"
      >
        <defs>
          <linearGradient id={ringGradientId} x1="12" y1="8" x2="52" y2="56" gradientUnits="userSpaceOnUse">
            <stop stopColor="#7dd3fc" />
            <stop offset="0.55" stopColor="#38bdf8" />
            <stop offset="1" stopColor="#8b5cf6" />
          </linearGradient>
          <linearGradient id={coreGradientId} x1="20" y1="16" x2="44" y2="48" gradientUnits="userSpaceOnUse">
            <stop stopColor="#f8fafc" />
            <stop offset="1" stopColor="#cbd5e1" />
          </linearGradient>
        </defs>
        <circle cx="32" cy="32" r="28" fill={outer} />
        <circle cx="32" cy="32" r="22" stroke={`url(#${ringGradientId})`} strokeWidth="2.25" opacity="0.95" />
        <path
          d="M22 35C22 28.3726 26.4772 23 32 23C37.5228 23 42 28.3726 42 35"
          stroke={`url(#${ringGradientId})`}
          strokeWidth="2.25"
          strokeLinecap="round"
        />
        <path
          d="M19 21.5C22.5 17 27 14.5 32 14.5C37 14.5 41.5 17 45 21.5"
          stroke={`url(#${ringGradientId})`}
          strokeWidth="2"
          strokeLinecap="round"
          opacity="0.72"
        />
        <circle cx="32" cy="28.5" r="8" fill={`url(#${coreGradientId})`} />
        <circle cx="20.5" cy="20.5" r="3.2" fill="#7dd3fc" />
        <circle cx="43.5" cy="20.5" r="3.2" fill="#8b5cf6" />
        <circle cx="32" cy="46" r="3.2" fill="#f59e0b" />
        <circle cx="32" cy="28.5" r="2.25" fill="#0f172a" opacity="0.92" />
      </svg>
      {showLabel && (
        <div className="min-w-0">
          <div
            className={cn(
              "font-display text-lg font-semibold leading-none tracking-tight",
              labelClassName
            )}
          >
            AI 圆桌
          </div>
          {!compact && (
            <div className="mt-1 text-[11px] uppercase tracking-[0.32em] text-muted-foreground/70">
              Multi-agent discussion desk
            </div>
          )}
        </div>
      )}
    </div>
  );
}
