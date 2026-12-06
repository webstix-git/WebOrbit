import { Link } from "react-router-dom";
import { ShieldOff } from "lucide-react";

export function PageSpinner() {
  return (
    <div className="flex justify-center py-20" aria-busy="true">
      <span className="h-6 w-6 animate-spin rounded-full border-2 border-ink-200 border-t-brand-600" />
    </div>
  );
}

export function NoAccess() {
  return (
    <div className="mx-auto max-w-md py-20 text-center">
      <ShieldOff className="mx-auto size-8 text-ink-400" />
      <h1 className="mt-3 text-lg font-semibold text-ink-900">You don't have access to this page</h1>
      <p className="mt-1 text-sm text-ink-500">Ask an administrator if you think you should.</p>
      <Link to="/" className="mt-4 inline-block text-sm font-medium text-brand-700 hover:underline">
        Go to home
      </Link>
    </div>
  );
}

export function ErrorNote({ error }: { error?: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-800 ring-1 ring-brand-200">
      {error}
    </p>
  );
}

/**
 * Standard page header used by every module page (UI standard 1): title on the left, the
 * page's main action (e.g. "New client") always at the top right, after any other actions.
 */
export function PageHeader({
  title,
  description,
  actions,
  primaryAction,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  primaryAction?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-ink-900">{title}</h1>
        {description && <p className="mt-1 text-sm text-ink-500">{description}</p>}
      </div>
      {(actions || primaryAction) && (
        <div className="ml-auto flex items-center gap-2">
          {actions}
          {primaryAction}
        </div>
      )}
    </div>
  );
}
