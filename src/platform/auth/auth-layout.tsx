import { BrandLogo } from "@/platform/brand/logo";
import { brand } from "@/platform/brand/brand";

/** Centered card used by login, password and MFA screens. */
export function AuthLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="ui-canvas flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex justify-center">
          <BrandLogo className="h-14 text-2xl" />
        </div>
        <div className="rounded-xl border border-ink-200/80 border-t-4 border-t-accent bg-white p-6 shadow-sm">
          <h1 className="text-lg font-semibold tracking-tight text-ink-900">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-ink-500">{subtitle}</p>}
          <div className="mt-5">{children}</div>
        </div>
        <p className="mt-6 text-center text-xs text-ink-400">
          {brand.productName} · {brand.name}
        </p>
      </div>
    </div>
  );
}

export function FormError({ children }: { children?: React.ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-800 ring-1 ring-brand-200">
      {children}
    </p>
  );
}
