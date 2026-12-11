import { useEffect, useSyncExternalStore } from "react";
import { supabase } from "@/platform/supabase";
import { Avatar } from "@/components/ui/avatar";

/**
 * Profile pictures (migration 202612110005_platform_avatars). Pictures are found by profile id through the
 * `avatars` RPC, which works across companies (Midwest staff and clients cannot read Webstix profiles), batched:
 * every avatar on a screen costs one request. Cached for the session; `forgetAvatar` after a change.
 */
const cache = new Map<string, string | null>();
const pending = new Set<string>();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;
let version = 0;

const notify = () => {
  version++;
  listeners.forEach((l) => l());
};

/** Public URL of a picture path in the avatars bucket. */
export function avatarUrl(path: string | null | undefined): string | null {
  return path ? supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl : null;
}

async function flush() {
  timer = null;
  const ids = [...pending];
  pending.clear();
  for (let i = 0; i < ids.length; i += 500) {
    const chunk = ids.slice(i, i + 500);
    const { data } = await supabase.rpc("avatars", { p_ids: chunk });
    const found = new Map(((data ?? []) as { id: string; avatar_path: string }[]).map((r) => [r.id, r.avatar_path]));
    for (const id of chunk) cache.set(id, avatarUrl(found.get(id)));
  }
  notify();
}

function request(id: string) {
  if (cache.has(id) || pending.has(id)) return;
  pending.add(id);
  timer ??= setTimeout(() => void flush(), 0);
}

/** Drop a cached picture (after it was changed) so it is looked up again. */
export function forgetAvatar(id: string) {
  cache.delete(id);
  request(id);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The picture URL of a person, or null (none, or still loading). */
export function useAvatar(id: string | null | undefined): string | null {
  const ok = !!id && UUID.test(id);
  useEffect(() => {
    if (ok) request(id);
  }, [ok, id]);
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => version,
  );
  return ok ? (cache.get(id) ?? null) : null;
}

/** A person's avatar: their picture when they have one, else initials. */
export function PersonAvatar({
  id,
  name,
  size = "md",
  className,
}: {
  id: string | null | undefined;
  name: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const src = useAvatar(id);
  return <Avatar name={name} src={src} size={size} className={className} />;
}
