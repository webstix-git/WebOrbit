import { Link } from "react-router-dom";
import { brand } from "./brand";
import { cn } from "@/lib/utils";

/**
 * The brand logo, placed so it is always readable:
 * - logo made for dark backgrounds on a light page -> charcoal chip
 * - logo made for light backgrounds on a dark sidebar -> white chip
 * - no logo -> text wordmark
 * Pass `to` to make it a link home.
 */
export function BrandLogo({
  to,
  onNavigate,
  ...props
}: {
  className?: string;
  onDark?: boolean;
  to?: string;
  onNavigate?: () => void;
}) {
  const logo = <LogoImage {...props} />;
  if (!to) return logo;
  return (
    <Link
      to={to}
      onClick={onNavigate}
      aria-label={`${brand.name} home`}
      className="inline-flex rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60"
    >
      {logo}
    </Link>
  );
}

function LogoImage({ className, onDark = false }: { className?: string; onDark?: boolean }) {
  if (!brand.logo) {
    return (
      <span
        className={cn(
          "inline-flex items-center font-semibold tracking-tight",
          onDark ? "text-white" : "text-brand-700",
          className,
        )}
      >
        {brand.productName}
      </span>
    );
  }
  if (onDark && brand.markOnDark)
    return (
      <span className={cn("inline-flex items-center gap-3", className)}>
        <img src={brand.markOnDark} alt="" className="h-full w-auto" />
        <span className="leading-tight">
          <span className="block font-display text-lg font-bold tracking-tight text-white">
            {brand.sidebarName ?? brand.name}
          </span>
          {brand.sidebarTagline && (
            <span className="block text-sm font-normal text-white/75">{brand.sidebarTagline}</span>
          )}
        </span>
      </span>
    );
  if (onDark === brand.logoOnDark) return <img src={brand.logo} alt={brand.name} className={cn("w-auto", className)} />;
  return (
    <span className={cn("inline-flex items-center rounded-lg p-1.5", onDark ? "bg-white" : "bg-ink-900", className)}>
      <img src={brand.logo} alt={brand.name} className="h-full w-auto" />
    </span>
  );
}
