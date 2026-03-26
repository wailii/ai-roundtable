import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";

type HomeModeCardProps = {
  theme: "light" | "dark";
  index: "01" | "02";
  title: string;
  description: string;
  tag: string;
  actionLabel: string;
  variant: "roundtable" | "arena";
  onClick: () => void;
};

function RoundtableGlyph({ dark }: { dark: boolean }) {
  return (
    <svg
      width="160"
      height="160"
      viewBox="0 0 100 100"
      fill="none"
      stroke={dark ? "rgba(255,255,255,0.42)" : "#111"}
      strokeWidth={dark ? "1.2" : "1.5"}
      className="opacity-80"
      aria-hidden="true"
    >
      <circle cx="50" cy="50" r="40" strokeDasharray="2 4" />
      <circle cx="50" cy="50" r="25" />
      <circle cx="50" cy="50" r={dark ? "8" : "10"} fill={dark ? "rgba(255,255,255,0.2)" : "#111"} />
      <circle cx="50" cy="10" r={dark ? "3" : "4"} fill={dark ? "#121212" : "#ECEAE4"} stroke={dark ? "currentColor" : "#111"} />
      <circle cx="90" cy="50" r={dark ? "3" : "4"} fill={dark ? "#121212" : "#ECEAE4"} stroke={dark ? "currentColor" : "#111"} />
      <circle cx="50" cy="90" r={dark ? "3" : "4"} fill={dark ? "#121212" : "#ECEAE4"} stroke={dark ? "currentColor" : "#111"} />
      <circle cx="10" cy="50" r={dark ? "3" : "4"} fill={dark ? "#121212" : "#ECEAE4"} stroke={dark ? "currentColor" : "#111"} />
      {!dark && <path d="M50 14 L50 25 M86 50 L75 50 M50 86 L50 75 M14 50 L25 50" />}
      {!dark && (
        <path
          d="M21.7 21.7 L32.3 32.3 M78.3 78.3 L67.7 67.7 M78.3 21.7 L67.7 32.3 M21.7 78.3 L32.3 67.7"
          strokeDasharray="1 3"
        />
      )}
    </svg>
  );
}

function ArenaGlyph({ dark }: { dark: boolean }) {
  const patternId = dark ? "home-grid-dark" : "home-grid-light";
  return (
    <svg
      width="160"
      height="160"
      viewBox="0 0 100 100"
      fill="none"
      stroke={dark ? "rgba(255,255,255,0.42)" : "currentColor"}
      strokeWidth={dark ? "1.2" : "1.5"}
      className="opacity-80"
      aria-hidden="true"
    >
      <defs>
        <pattern id={patternId} width={dark ? "12" : "10"} height={dark ? "12" : "10"} patternUnits="userSpaceOnUse">
          <path
            d={dark ? "M 12 0 L 0 0 0 12" : "M 10 0 L 0 0 0 10"}
            fill="none"
            stroke="currentColor"
            strokeOpacity={dark ? "0.05" : "0.3"}
            strokeWidth="0.5"
          />
        </pattern>
      </defs>
      <rect width="100" height="100" fill={`url(#${patternId})`} />
      <circle cx="50" cy="50" r={dark ? "18" : "20"} />
      {!dark && <circle cx="50" cy="50" r="3" fill="currentColor" />}
      <line x1={dark ? "15" : "10"} y1="50" x2="40" y2="50" />
      <line x1="60" y1="50" x2={dark ? "85" : "90"} y2="50" />
      <line x1="50" y1={dark ? "15" : "10"} x2="50" y2="40" />
      <line x1="50" y1="60" x2="50" y2={dark ? "85" : "90"} />
      {!dark && <path d="M30 30 L40 40 M70 30 L60 40 M30 70 L40 60 M70 70 L60 60" />}
    </svg>
  );
}

export default function HomeModeCard({
  theme,
  index,
  title,
  description,
  tag,
  actionLabel,
  variant,
  onClick,
}: HomeModeCardProps) {
  const isArena = variant === "arena";
  const isDark = theme === "dark";

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "group flex h-full w-full flex-col overflow-hidden rounded-[14px] text-left transition-all duration-200",
        isDark
          ? "border border-white/10 bg-[#1c1c1e] text-zinc-100 shadow-[0_0_0_1px_rgba(255,255,255,0.02),0_14px_32px_rgba(0,0,0,0.4)] hover:-translate-y-0.5 hover:border-white/20 hover:shadow-[0_0_15px_rgba(255,255,255,0.05)]"
          : "home-card",
        "lg:w-[360px] lg:flex-none"
      )}
      aria-label={actionLabel}
    >
      <div
        className={cn(
          "relative flex h-48 items-center justify-center overflow-hidden border-b sm:h-52",
          isDark
            ? "border-white/10"
            : "home-card-top border-black",
          isArena
            ? isDark
              ? "bg-[#1e1b4b] text-white"
              : "home-card-top-dark"
            : isDark
              ? "bg-[#161618] text-white"
              : "bg-white"
        )}
      >
        {isArena ? (
          <ArenaGlyph dark={isDark} />
        ) : (
          <RoundtableGlyph dark={isDark} />
        )}

        <div
          className={cn(
            "absolute left-0 top-0 flex h-8 w-8 items-center justify-center text-xs font-bold",
            isDark
              ? "border-b border-r border-white/10 bg-black/25 text-zinc-400"
              : "home-card-index home-card-index-light"
          )}
        >
          {index}
        </div>
      </div>

      <div className="flex flex-1 flex-col justify-between p-7 sm:p-8">
        <div>
          <h2
            className={cn(
              "mb-3 text-2xl font-bold tracking-wide decoration-2 underline-offset-4",
              isDark && "text-white"
            )}
          >
            {title}
          </h2>
          <p className={cn("text-sm leading-relaxed", isDark ? "text-zinc-400" : "text-gray-700")}>
            {description}
          </p>
        </div>

        <div
          className={cn(
            "mt-6 flex items-center justify-between pt-4 text-xs font-bold uppercase tracking-[0.16em]",
            isDark ? "border-t border-white/5 text-zinc-500" : "home-card-footer"
          )}
        >
          <span>{tag}</span>
          <span
            className={cn(
              "inline-flex h-8 w-8 items-center justify-center rounded-full transition-all",
              isDark
                ? "border border-white/10 text-white group-hover:border-white/30"
                : "home-card-arrow group-hover:bg-black group-hover:text-white"
            )}
          >
            <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </div>
      </div>
    </button>
  );
}
