import { PersonAvatar } from "@/platform/auth/avatars";
import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, LogOut, Eye, UserRound, LayoutGrid } from "lucide-react";
import { useAuth, useMe } from "@/platform/auth/session";
import type { Area } from "@/platform/types";
import { supabase } from "@/platform/supabase";
import { useQuery } from "@/platform/data/use-query";

export function UserMenu({ area }: { area: Area }) {
  const me = useMe();
  const { signOut } = useAuth();
  const [open, setOpen] = useState(false);
  // "Sales rep, La Crosse": the role, and the market when the person works in one.
  const oneMarket = me.markets.length === 1 ? me.markets[0] : null;
  const market = useQuery(
    async () =>
      oneMarket
        ? ((await supabase.from("markets").select("name").eq("id", oneMarket).maybeSingle()).data?.name ?? "")
        : "",
    [oneMarket],
    { key: oneMarket ? `market-name:${oneMarket}` : undefined },
  ).data;
  const roleName = me.roles.find((r) => r.area === area)?.name;
  const role = roleName && market ? `${roleName}, ${market}` : roleName;
  const item =
    "flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-ink-700 hover:bg-ink-50 [&_svg]:size-4 [&_svg]:text-ink-400";
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="ui-user-chip flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-ink-100"
        aria-expanded={open}
      >
        <PersonAvatar id={me.id} name={me.display_name} size="md" className="ui-user-avatar" />
        <span className="hidden text-left leading-tight sm:block">
          <span className="block text-sm font-medium text-ink-800">{me.display_name}</span>
          {role && <span className="block text-xs text-ink-500">{role}</span>}
        </span>
        <ChevronDown className="size-4 text-ink-500" />
      </button>
      {open && (
        <>
          <button
            type="button"
            aria-label="Close menu"
            className="fixed inset-0 z-10 cursor-default"
            onClick={() => setOpen(false)}
          />
          <div
            className="absolute right-0 z-20 mt-1 w-60 rounded-lg border border-ink-200 bg-white p-1 shadow-lg"
            onClick={() => setOpen(false)}
          >
            <div className="border-b border-ink-100 px-3 py-2">
              <p className="truncate text-sm font-medium text-ink-900">{me.display_name}</p>
              <p className="truncate text-xs text-ink-500">{me.email}</p>
            </div>
            <Link to={`/${area}/home/profile`} className={item}>
              <UserRound />
              My profile
            </Link>
            {me.kind === "staff" && area === "admin" && (
              <Link to="/portal" className={item}>
                <Eye />
                Preview customer area
              </Link>
            )}
            {me.kind === "staff" && area === "portal" && (
              <Link to="/admin" className={item}>
                <LayoutGrid />
                Back to staff area
              </Link>
            )}
            <button type="button" className={item} onClick={() => void signOut()}>
              <LogOut />
              Sign out
            </button>
          </div>
        </>
      )}
    </div>
  );
}
