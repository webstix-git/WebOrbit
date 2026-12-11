import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/platform/supabase";
import { clearQueryCache } from "@/platform/data/use-query";
import type { Me } from "@/platform/types";

interface AuthState {
  /** True until the first session + whoami load has finished. */
  loading: boolean;
  session: Session | null;
  me: Me | null;
  /** Set when Supabase signals a password-recovery link was opened. */
  recovery: boolean;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

async function loadMe(): Promise<Me | null> {
  const { data, error } = await supabase.rpc("whoami");
  if (error) throw error;
  return (data as Me | null) ?? null;
}

/** whoami, retried once: the first call right after sign-in can race the new token. */
async function loadMeWithRetry(): Promise<Me | null> {
  try {
    return await loadMe();
  } catch {
    await new Promise((resolve) => setTimeout(resolve, 600));
    return loadMe();
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const [recovery, setRecovery] = useState(false);
  /** True while we have a session but are still fetching who it belongs to (so we don't show "no profile" early). */
  const [loadingMe, setLoadingMe] = useState(false);

  const refresh = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    setSession(data.session);
    setMe(data.session ? await loadMeWithRetry().catch(() => null) : null);
  }, []);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- initial session load
    refresh().finally(() => setLoading(false));
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === "PASSWORD_RECOVERY") setRecovery(true);
      if (event === "SIGNED_OUT") {
        clearQueryCache();
        setSession(null);
        setMe(null);
        return;
      }
      if (
        event === "SIGNED_IN" ||
        event === "TOKEN_REFRESHED" ||
        event === "USER_UPDATED" ||
        event === "MFA_CHALLENGE_VERIFIED"
      ) {
        setSession(s);
        // Run outside the auth callback (Supabase recommends not awaiting inside it).
        // A failed reload keeps whoever we already knew; only a first load can end with no profile.
        setLoadingMe(true);
        setTimeout(
          () =>
            void loadMeWithRetry()
              .then(setMe)
              .catch(() => undefined)
              .finally(() => setLoadingMe(false)),
          0,
        );
      }
    });
    return () => sub.subscription.unsubscribe();
  }, [refresh]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    clearQueryCache();
    setRecovery(false);
  }, []);

  const value = useMemo(
    () => ({ loading: loading || (Boolean(session) && !me && loadingMe), session, me, recovery, refresh, signOut }),
    [loading, loadingMe, session, me, recovery, refresh, signOut],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}

/** The signed-in user's profile. Only use inside an area (/admin or /portal), where it is guaranteed. */
export function useMe(): Me {
  const { me } = useAuth();
  if (!me) throw new Error("useMe used outside a signed-in area");
  return me;
}
