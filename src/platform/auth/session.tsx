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

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const [recovery, setRecovery] = useState(false);

  const refresh = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    setSession(data.session);
    setMe(data.session ? await loadMe().catch(() => null) : null);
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
        setTimeout(
          () =>
            void loadMe()
              .then(setMe)
              .catch(() => setMe(null)),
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
    () => ({ loading, session, me, recovery, refresh, signOut }),
    [loading, session, me, recovery, refresh, signOut],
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
