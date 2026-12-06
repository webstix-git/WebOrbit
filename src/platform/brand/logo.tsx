import { brand } from "./brand";
import { cn } from "@/lib/utils";

/** The brand logo, or a text wordmark when the brand has no logo file yet. */
export function BrandLogo({ className, onDark = false }: { className?: string; onDark?: boolean }) {
  if (brand.logo && (onDark || !brand.logoOnDark))
    return <img src={brand.logo} alt={brand.name} className={cn("w-auto", className)} />;
  if (brand.logo) {
    return (
      <span className={cn("inline-flex items-center rounded-lg bg-ink-900 p-1.5", className)}>
        <img src={brand.logo} alt={brand.name} className="h-full w-auto" />
      </span>
    );
  }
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
