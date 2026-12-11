import { Link } from "react-router-dom";
import { ChevronRight, Rocket } from "lucide-react";
import { useMe } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { ErrorNote, PageHeader, PageSpinner } from "@/platform/layout/states";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { api } from "../api";
import { when } from "../data";
import { ActivityFeed } from "../components/messages/activity";

/** Portal: the client's SEO projects (the ones they were added to) and the latest activity on them. */
export default function PortalProjects() {
  const me = useMe();
  const q = useQuery(() => api.orders(), [], { key: `seo:portal-orders:${me.id}` });
  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <PageSpinner />;
  return (
    <div className="space-y-8">
      <PageHeader title="SEO Projects" description="Your SEO projects: messages with the team and monthly reports." />
      {!q.data.length ? (
        <Card className="px-5 py-10 text-center text-sm text-ink-500">
          <Rocket className="mx-auto mb-2 size-6 text-ink-300" />
          You have not been added to an SEO project yet.
        </Card>
      ) : (
        <Card>
          <ul className="divide-y divide-ink-100">
            {q.data.map((o) => (
              <li key={o.id}>
                <Link
                  to={`/portal/seo_projects/${o.id}`}
                  className="flex items-center gap-3 px-5 py-4 hover:bg-ink-50/70"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-ink-900">{o.name || o.code}</p>
                    <p className="text-xs text-ink-500">
                      {o.code} · since {when(o.created_at, me.timezone)}
                    </p>
                  </div>
                  <Badge tone={o.status === "active" ? "green" : "neutral"}>
                    {o.status === "active" ? "Active" : "Completed"}
                  </Badge>
                  <ChevronRight className="size-4 text-ink-400" />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {q.data.length > 0 && (
        <section>
          <h2 className="mb-3 text-base font-semibold text-ink-900">Latest activity</h2>
          <ActivityFeed limit={30} compact />
        </section>
      )}
    </div>
  );
}
