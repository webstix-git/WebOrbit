import { Link, useLocation } from "react-router-dom";
import { Inbox } from "lucide-react";
import { useMe } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { ErrorNote, PageSpinner } from "@/platform/layout/states";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { messagesApi, type ActivityItem } from "../../messages-api";

const KIND: Record<ActivityItem["kind"], { label: string; tone: BadgeTone }> = {
  message: { label: "Message", tone: "brand" },
  comment: { label: "Comment", tone: "blue" },
  file: { label: "File", tone: "violet" },
};

/** "Today", "Yesterday" or "Nov 17" in the viewer's time zone. */
export function dayLabel(iso: string, timezone: string, now = new Date()): string {
  const day = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: timezone || undefined });
  const d = new Date(iso);
  if (day(d) === day(now)) return "Today";
  if (day(d) === day(new Date(now.getTime() - 86_400_000))) return "Yesterday";
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
    timeZone: timezone || undefined,
  });
}

/** Latest messages, comments and files across every project I can see, grouped by project. */
export function ActivityFeed({ limit = 60, compact }: { limit?: number; compact?: boolean }) {
  const me = useMe();
  const portal = useLocation().pathname.startsWith("/portal");
  const q = useQuery(() => messagesApi.activity(limit), [limit]);
  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <PageSpinner />;
  const href = (i: ActivityItem) =>
    portal
      ? `/portal/seo_projects/${i.order_id}/messages/${i.thread_id}`
      : `/admin/seo_projects/projects/${i.order_id}/messages/${i.thread_id}`;

  // Projects in order of their newest activity; items newest first within each.
  const groups = new Map<string, ActivityItem[]>();
  for (const i of q.data) groups.set(i.order_id, [...(groups.get(i.order_id) ?? []), i]);

  if (!groups.size)
    return (
      <Card className="px-5 py-10 text-center text-sm text-ink-500">
        <Inbox className="mx-auto mb-2 size-6 text-ink-300" />
        No messages yet.
      </Card>
    );
  return (
    <div className="space-y-5">
      {[...groups.values()].map((items) => (
        <Card key={items[0].order_id}>
          <div className="border-b border-ink-100 px-5 py-3">
            <Link
              to={
                portal
                  ? `/portal/seo_projects/${items[0].order_id}`
                  : `/admin/seo_projects/projects/${items[0].order_id}`
              }
              className="font-semibold text-ink-900 hover:underline"
            >
              {items[0].order_name || items[0].order_code}
            </Link>
            <span className="text-sm text-ink-500"> · {items[0].order_code}</span>
          </div>
          <ul className="divide-y divide-ink-100">
            {items.slice(0, compact ? 5 : undefined).map((i) => {
              const label = dayLabel(i.at, me.timezone);
              return (
                <li
                  key={`${i.kind}-${i.id}`}
                  className={cn(
                    "flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-2.5",
                    i.is_private && "ui-private",
                  )}
                >
                  <Badge tone={KIND[i.kind].tone} className="w-20 justify-center">
                    {KIND[i.kind].label}
                  </Badge>
                  <Link
                    to={href(i)}
                    className="min-w-0 flex-1 truncate text-sm font-medium text-brand-700 hover:underline"
                  >
                    {i.text}
                    {i.kind === "file" && <span className="font-normal text-ink-500"> · {i.thread_title}</span>}
                  </Link>
                  {i.who && (
                    <span className="text-xs text-ink-500">
                      {i.who}
                      {i.company && ` · ${i.company}`}
                    </span>
                  )}
                  <span
                    className={cn(
                      "w-20 text-right text-xs",
                      label === "Today" ? "font-semibold text-amber-700" : "text-ink-500",
                    )}
                  >
                    {label}
                  </span>
                </li>
              );
            })}
          </ul>
        </Card>
      ))}
    </div>
  );
}
