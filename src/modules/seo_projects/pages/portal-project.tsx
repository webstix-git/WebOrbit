import { useState } from "react";
import { useParams } from "react-router-dom";
import { ExternalLink } from "lucide-react";
import { useQuery } from "@/platform/data/use-query";
import { RecordHeader } from "@/platform/layout/detail-page";
import { ErrorNote, PageSpinner } from "@/platform/layout/states";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { Tabs, useTabParam } from "@/components/ui/tabs";
import { formatDate } from "@/lib/utils";
import { api } from "../api";
import { byCompany, PersonRow } from "../components/messages/parts";
import { ThreadList } from "../components/messages/thread-list";

const TABS = ["messages", "reports"] as const;

/** Portal: one SEO project. Public messages (talk to the team) and report links; no pricing. */
export default function PortalProject() {
  const { id = "" } = useParams();
  const [tab, setTab] = useTabParam(TABS);
  const [messageCount, setMessageCount] = useState<number | undefined>();
  const q = useQuery(async () => {
    const [order, members, reports] = await Promise.all([api.order(id), api.members(id), api.reports(id)]);
    return { order, members, reports };
  }, [id]);
  if (q.error) return <ErrorNote error="This project does not exist or is not shared with you." />;
  if (!q.data) return <PageSpinner />;
  const { order, members, reports } = q.data;
  return (
    <div>
      <RecordHeader
        backTo="/portal/seo_projects"
        backLabel="SEO Projects"
        title={order.name || order.code}
        subtitle={order.code}
        badges={
          <Badge tone={order.status === "active" ? "green" : "neutral"}>
            {order.status === "active" ? "Active" : "Completed"}
          </Badge>
        }
        mode="view"
      />
      <div className="grid items-start gap-5 lg:grid-cols-[1fr_280px]">
        <div className="min-w-0">
          <Tabs
            items={[
              { value: "messages", label: "Messages", count: messageCount },
              { value: "reports", label: "Reports", count: reports.length },
            ]}
            value={tab}
            onChange={setTab}
          />
          {tab === "messages" && <ThreadList orderId={id} onCount={setMessageCount} />}
          {tab === "reports" && (
            <Card>
              <ul className="divide-y divide-ink-100">
                {reports.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-3 px-5 py-3">
                    <a
                      href={r.url}
                      onClick={() => api.reportOpened(r.id)}
                      onAuxClick={() => api.reportOpened(r.id)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-w-0 items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline"
                    >
                      <span className="truncate">{r.name}</span>
                      <ExternalLink className="size-3.5 shrink-0" />
                    </a>
                    <span className="shrink-0 text-xs text-ink-500">{formatDate(r.report_date)}</span>
                  </li>
                ))}
                {!reports.length && <li className="px-5 py-4 text-sm text-ink-500">No reports yet.</li>}
              </ul>
            </Card>
          )}
        </div>
        <Card>
          <CardHeader title="People on this project" />
          <div className="space-y-4 p-5">
            {byCompany(members, ["Webstix", "Midwest Family Support"]).map(([company, rows]) => (
              <div key={company}>
                <p className="mb-1 text-xs font-semibold tracking-wide text-ink-500 uppercase">{company}</p>
                <ul className="space-y-1.5 text-sm text-ink-800">
                  {rows.map((m) => (
                    <li key={m.id}>
                      <PersonRow id={m.profile_id} name={m.display_name} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
