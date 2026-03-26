import { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { PROVIDER_INFO } from "@/types";

interface ProviderLogoProps {
  provider: string;
  avatar?: string | null;
  color?: string | null;
  className?: string;
  imgClassName?: string;
  size?: number;
  showLabel?: boolean;
  variant?: "compact" | "brand";
}

function isImageLikeAvatar(value: string) {
  return (
    value.startsWith("http://") ||
    value.startsWith("https://") ||
    value.startsWith("data:image/")
  );
}

function getInitials(label: string, fallback?: string) {
  if (fallback?.trim()) {
    return fallback.trim().slice(0, 2).toUpperCase();
  }

  const compact = label.replace(/[^A-Za-z0-9\u4E00-\u9FFF]/g, "");
  return compact.slice(0, 2).toUpperCase() || "AI";
}

export default function ProviderLogo({
  provider,
  avatar,
  color,
  className,
  imgClassName,
  size = 40,
  showLabel = false,
  variant = "compact",
}: ProviderLogoProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const info = PROVIDER_INFO[provider];
  const avatarValue = avatar?.trim() ?? "";
  const explicitImageAvatar = isImageLikeAvatar(avatarValue) ? avatarValue : null;
  const officialCompactLogo = info?.logoUrl ?? null;
  const officialBrandLogo = info?.brandLogoUrl ?? officialCompactLogo;
  const hasDedicatedBrandLogo = Boolean(info?.brandLogoUrl);
  const prefersOfficialLogo =
    provider !== "custom" &&
    Boolean(variant === "brand" ? officialBrandLogo : officialCompactLogo);
  const imageSource = prefersOfficialLogo
    ? variant === "brand"
      ? officialBrandLogo
      : officialCompactLogo ?? officialBrandLogo
    : explicitImageAvatar ?? officialCompactLogo ?? officialBrandLogo ?? null;
  const textAvatar =
    avatarValue &&
    !explicitImageAvatar &&
    (!prefersOfficialLogo || provider === "custom")
      ? avatarValue
      : null;
  const accentColor = color ?? info?.color;
  const frameWidth =
    variant === "brand" && hasDedicatedBrandLogo
      ? Math.round(size * (info?.brandWidthRatio ?? 2.8))
      : size;
  const initials = useMemo(() => {
    const label = info?.label ?? provider;
    return getInitials(label, info?.logoFallback);
  }, [info?.label, info?.logoFallback, provider]);

  const renderImage = Boolean(imageSource) && !imageFailed;

  useEffect(() => {
    setImageFailed(false);
  }, [imageSource, provider]);

  return (
    <div
      className={cn("inline-flex items-center", showLabel && "gap-2", className)}
      title={info?.label ?? provider}
    >
      <span
        className={cn(
          "inline-flex shrink-0 items-center justify-center overflow-hidden border bg-background/80 text-sm font-semibold uppercase tracking-[0.12em] text-foreground shadow-sm",
          variant === "brand" && hasDedicatedBrandLogo
            ? "rounded-[1.15rem]"
            : "rounded-2xl"
        )}
        style={{
          width: frameWidth,
          height: size,
          borderColor: accentColor ? `${accentColor}45` : undefined,
          background: accentColor
            ? `linear-gradient(180deg, ${accentColor}22, ${accentColor}0d)`
            : undefined,
          boxShadow: accentColor
            ? `0 10px 24px ${accentColor}18`
            : undefined,
        }}
      >
        {renderImage ? (
          <img
            src={imageSource ?? undefined}
            alt={info?.label ?? provider}
            className={cn(
              "h-full w-full object-contain",
              variant === "brand" && hasDedicatedBrandLogo ? "p-2.5" : "p-1.5",
              imgClassName
            )}
            onError={() => setImageFailed(true)}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
          />
        ) : textAvatar ? (
          <span className="text-base leading-none" aria-hidden="true">
            {textAvatar}
          </span>
        ) : (
          <span
            className="font-mono text-[11px] leading-none"
            aria-hidden="true"
          >
            {initials}
          </span>
        )}
      </span>
      {showLabel && (
        <span className="min-w-0 truncate text-sm font-medium text-foreground">
          {info?.label ?? provider}
        </span>
      )}
    </div>
  );
}
