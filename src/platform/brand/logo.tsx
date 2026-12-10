import { brand } from "./brand";
import { cn } from "@/lib/utils";

/**
 * The brand logo, placed so it is always readable:
 * - logo made for dark backgrounds on a light page -> charcoal chip
 * - logo made for light backgrounds on a dark sidebar -> white chip
 * - no logo -> text wordmark
 */
export function BrandLogo({ className, onDark = false }: { className?: string; onDark?: boolean }) {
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
        <span className="font-display text-lg leading-tight font-bold tracking-tight text-white">{brand.name}</span>
      </span>
    );
  if (onDark === brand.logoOnDark) return <img src={brand.logo} alt={brand.name} className={cn("w-auto", className)} />;
  return (
    <span className={cn("inline-flex items-center rounded-lg p-1.5", onDark ? "bg-white" : "bg-ink-900", className)}>
      <img src={brand.logo} alt={brand.name} className="h-full w-auto" />
    </span>
  );
}
