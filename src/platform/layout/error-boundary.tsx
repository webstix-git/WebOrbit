import { Component, type ErrorInfo, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Without this, any error while showing a page leaves a blank window.
 *
 * - A page file that no longer exists (a new version was deployed while the app was open) reloads the app once, so
 *   the person gets the new version instead of a blank page.
 * - Anything else shows "Something went wrong" with Reload. Moving to another page clears it.
 */
const RELOADED_AT = "weborbit:chunk-reload";

export function isStaleChunkError(error: unknown): boolean {
  const msg = error instanceof Error ? `${error.name} ${error.message}` : String(error);
  return /dynamically imported module|Importing a module script failed|module script|Unable to preload|ChunkLoadError|Loading chunk .* failed/i.test(
    msg,
  );
}

/** Reload once for a stale page file; not again within a minute, so a real outage can't loop. */
export function reloadForNewVersion(): boolean {
  const last = Number(sessionStorage.getItem(RELOADED_AT) ?? 0);
  if (Date.now() - last < 60_000) return false;
  sessionStorage.setItem(RELOADED_AT, String(Date.now()));
  window.location.reload();
  return true;
}

class Boundary extends Component<
  { resetKey: string; full?: boolean; children: ReactNode },
  { error: unknown; reloading: boolean; key: string }
> {
  state = { error: null as unknown, reloading: false, key: this.props.resetKey };

  static getDerivedStateFromError(error: unknown) {
    return { error };
  }

  // Moving to another page clears the error.
  static getDerivedStateFromProps(props: { resetKey: string }, state: { key: string }) {
    return props.resetKey === state.key ? null : { error: null, reloading: false, key: props.resetKey };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error(error, info.componentStack);
    if (isStaleChunkError(error) && reloadForNewVersion()) this.setState({ reloading: true });
  }

  render() {
    const { error, reloading } = this.state;
    if (!error) return this.props.children;
    const stale = isStaleChunkError(error);
    return (
      <div
        role="alert"
        className={`mx-auto flex max-w-md flex-col items-center gap-3 px-6 text-center ${this.props.full ? "min-h-dvh justify-center" : "py-20"}`}
      >
        <h1 className="text-lg font-semibold text-ink-900">
          {reloading ? "Loading the latest version…" : stale ? "A new version is available" : "Something went wrong"}
        </h1>
        {!reloading && (
          <>
            <p className="text-sm text-ink-600">
              {stale
                ? "WebOrbit was updated while this page was open. Reload to continue; nothing you saved is lost."
                : "This page could not be shown. Reload to try again; if it keeps happening, tell the WebOrbit team what you were doing."}
            </p>
            {!stale && error instanceof Error && (
              <p className="max-w-full break-words text-xs text-ink-500">{error.message}</p>
            )}
            <Button onClick={() => window.location.reload()}>
              <RotateCw />
              Reload
            </Button>
          </>
        )}
      </div>
    );
  }
}

/** Around the whole app (full = full-height screen) and around each module page (keeps the menu visible). */
export function ErrorBoundary({ full, children }: { full?: boolean; children: ReactNode }) {
  const { pathname } = useLocation();
  return (
    <Boundary resetKey={pathname} full={full}>
      {children}
    </Boundary>
  );
}
