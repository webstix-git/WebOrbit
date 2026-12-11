import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { BellRing, FilePen, Plus } from "lucide-react";
import { useMe } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { can } from "@/platform/permissions/can";
import { Can } from "@/platform/permissions/use-permission";
import { PageHeader } from "@/platform/layout/states";
import { Button, LinkButton } from "@/components/ui/button";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { DataTable, type Column, type FilterDef } from "@/components/ui/data-table";
import { useConfirm } from "@/components/ui/confirm";
import { cn } from "@/lib/utils";
import { api, STATUS_LABEL, type Estimate, type EstimateStatus, type Org } from "../api";
import { loadLookups, personName, placeOf, totalsOf, when } from "../data";
import { daysSince, followUpDue, nextStepText } from "../lib/flow";
import { money } from "../lib/pricing";
import { clearSavedDraft, readSavedDraft } from "../lib/saved-draft";

export const STATUS_TONE: Record<EstimateStatus, BadgeTone> = {
  draft: "neutral",
  sent: "blue",
  approved: "green",
  lost: "red",
};

interface Row extends Estimate {
  client: string;
  place: string;
  campaign: string;
  author: string;
  monthly: number;
  oneTime: number;
  next: string;
  due: boolean;
}

const STATS: { status: EstimateStatus; label: string }[] = [
  { status: "draft", label: "Drafts" },
  { status: "sent", label: "Waiting on client" },
  { status: "approved", label: "Approved" },
  { status: "lost", label: "Lost" },
];

/**
 * Estimates: what needs me (follow-ups, an unfinished estimate), then the pipeline by status (the cards
 * filter the table), then every estimate with what is next for it.
 */
export default function EstimatesPage() {
  const me = useMe();
  const confirm = useConfirm();
  const [params, setParams] = useSearchParams();
  const [saved, setSaved] = useState(() => readSavedDraft(me.id));
  const q = useQuery(
    async () => {
      const [estimates, lookups] = await Promise.all([api.estimates(), loadLookups()]);
      const orgs = await api.orgsByIds([
        ...new Set(estimates.map((e) => e.organization_id).filter((x): x is string => !!x)),
      ]);
      return { estimates, lookups, orgs };
    },
    [],
    { key: `seo:estimates:${me.id}` },
  );
  const { estimates = [], lookups, orgs = [] as Org[] } = q.data ?? {};
  const [now] = useState(() => Date.now());
  const rows: Row[] = estimates.map((e) => {
    const t = totalsOf(e);
    return {
      ...e,
      client: orgs.find((o) => o.id === e.organization_id)?.name ?? e.name,
      place: placeOf(lookups, e.brand_id, e.market_id),
      campaign: lookups?.campaigns.find((c) => c.id === e.campaign_id)?.name ?? "—",
      author: personName(lookups, e.created_by),
      monthly: t.monthly,
      oneTime: t.oneTime,
      next: nextStepText(e.status, e.updated_at, now),
      due: followUpDue(e.status, e.updated_at, now),
    };
  });
  const places = [...new Set(rows.map((r) => r.place))].toSorted();
  const campaigns = new Set(rows.map((r) => r.campaign));
  // My follow-ups first, then the oldest.
  const followUps = rows
    .filter((r) => r.due && can(me, "seo_projects.edit"))
    .toSorted(
      (a, b) =>
        Number(b.created_by === me.id) - Number(a.created_by === me.id) || a.updated_at.localeCompare(b.updated_at),
    );
  const status = params.get("status") ?? "";
  const clientOptions = [...new Map(rows.filter((r) => r.organization_id).map((r) => [r.organization_id!, r.client]))]
    .map(([value, label]) => ({ value, label }))
    .toSorted((a, b) => a.label.localeCompare(b.label));

  function filterStatus(s: EstimateStatus) {
    setParams((p) => {
      if (p.get("status") === s) p.delete("status");
      else p.set("status", s);
      p.delete("page");
      return p;
    });
  }

  async function discardSaved() {
    if (!(await confirm({ title: "Discard the unfinished estimate?", confirmLabel: "Discard", tone: "danger" })))
      return;
    clearSavedDraft(me.id);
    setSaved(null);
  }

  const columns: Column<Row>[] = [
    {
      key: "name",
      header: "Client / estimate",
      sortValue: (r) => r.client,
      render: (r) => (
        <>
          <Link to={r.id} className="font-medium text-ink-900 hover:underline">
            {r.client}
          </Link>
          <span className="block text-xs text-ink-500">
            {r.code}
            {r.client !== r.name ? ` · ${r.name}` : ""}
          </span>
        </>
      ),
    },
    {
      key: "status",
      header: "Status · what is next",
      // Follow-ups first, then by status.
      sortValue: (r) => (r.due ? `0${r.updated_at}` : `1${r.status}`),
      render: (r) => (
        <>
          <Badge tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Badge>
          <span className={cn("mt-1 block text-xs", r.due ? "font-medium text-amber-800" : "text-ink-500")}>
            {r.due && <BellRing className="mr-1 inline size-3 align-[-2px]" />}
            {r.next}
          </span>
        </>
      ),
    },
    { key: "place", header: "Market", hidden: places.length < 2, sortValue: (r) => r.place, render: (r) => r.place },
    {
      key: "campaign",
      header: "Campaign",
      hidden: campaigns.size < 2,
      sortValue: (r) => r.campaign,
      render: (r) => r.campaign,
    },
    { key: "author", header: "Created by", sortValue: (r) => r.author, render: (r) => r.author },
    {
      key: "created",
      header: "Created",
      sortValue: (r) => r.created_at,
      render: (r) => when(r.created_at, me.timezone),
    },
    {
      key: "monthly",
      header: "Monthly",
      align: "right",
      sortValue: (r) => r.monthly,
      render: (r) => (
        <span className="tabular-nums">
          {money(r.monthly)}
          {r.oneTime > 0 && <span className="block text-xs text-ink-500">+ {money(r.oneTime)} one-time</span>}
        </span>
      ),
    },
  ];
  const filters: FilterDef<Row>[] = [
    { key: "mine", label: "Only mine", match: (r) => r.created_by === me.id },
    {
      // Also set by the top-bar search ("Find a client or estimate" → a client).
      key: "client",
      label: "Client",
      options: clientOptions,
      match: (r, v) => r.organization_id === v,
    },
    {
      key: "status",
      label: "Status",
      options: (Object.keys(STATUS_LABEL) as EstimateStatus[]).map((s) => ({ value: s, label: STATUS_LABEL[s] })),
      match: (r, v) => r.status === v,
    },
    {
      key: "market",
      label: "Market",
      hidden: places.length < 2,
      options: places.map((p) => ({ value: p, label: p })),
      match: (r, v) => r.place === v,
    },
  ];

  return (
    <div>
      <PageHeader
        title="Estimates"
        description={`${estimates.length} estimate${estimates.length === 1 ? "" : "s"}`}
        primaryAction={
          <Can perm="seo_projects.create">
            <LinkButton to="new">
              <Plus />
              New estimate
            </LinkButton>
          </Can>
        }
      />

      {(followUps.length > 0 || saved) && (
        <Card className="mb-5 border-amber-200 bg-amber-50/70 p-4 sm:p-5">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-amber-900">
            <BellRing className="size-4" />
            Needs you
          </h2>
          <ul className="divide-y divide-amber-200/70">
            {saved && (
              <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5 first:pt-0 last:pb-0">
                <FilePen className="size-4 shrink-0 text-amber-800" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-ink-900">
                    Unfinished estimate{saved.label ? `: ${saved.label}` : ""}
                  </p>
                  <p className="text-xs text-ink-600">
                    Started {when(saved.savedAt, me.timezone, true)} on this device
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button variant="ghost" size="sm" onClick={() => void discardSaved()}>
                    Discard
                  </Button>
                  <LinkButton size="sm" to={`new?step=${saved.step + 1}`}>
                    Resume
                  </LinkButton>
                </div>
              </li>
            )}
            {followUps.slice(0, 5).map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5 first:pt-0 last:pb-0">
                <BellRing className="size-4 shrink-0 text-amber-800" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-ink-900">
                    Follow up with {r.client} <span className="font-normal text-ink-500">· {r.code}</span>
                  </p>
                  <p className="text-xs text-ink-600">
                    Proposal sent {daysSince(r.updated_at, now)} days ago, no answer yet
                    {r.created_by !== me.id ? ` · ${r.author}'s estimate` : ""}
                  </p>
                </div>
                <LinkButton variant="outline" size="sm" to={r.id}>
                  Open
                </LinkButton>
              </li>
            ))}
          </ul>
          {followUps.length > 5 && (
            <p className="mt-3 text-xs text-amber-900">And {followUps.length - 5} more: sort the table by “Status”.</p>
          )}
        </Card>
      )}

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {STATS.map((s) => {
          const these = rows.filter((r) => r.status === s.status);
          const active = status === s.status;
          return (
            <button
              key={s.status}
              type="button"
              aria-pressed={active}
              onClick={() => filterStatus(s.status)}
              className={cn(
                "ui-card p-4 text-left transition-colors",
                active ? "border-brand-500 ring-2 ring-brand-500/20" : "hover:border-brand-300",
              )}
            >
              <span className="block text-xs font-medium text-ink-600">{s.label}</span>
              <span className="mt-1 block text-2xl font-semibold tabular-nums text-ink-900">{these.length}</span>
              <span className="block text-xs tabular-nums text-ink-500">
                {money(these.reduce((n, r) => n + r.monthly, 0))}/mo
              </span>
            </button>
          );
        })}
      </div>

      <DataTable
        rows={rows}
        columns={columns}
        filters={filters}
        rowKey={(r) => r.id}
        rowHref={(r) => r.id}
        defaultSort={{ key: "created", dir: "desc" }}
        loading={q.loading}
        error={q.error}
        emptyText={
          params.get("client")
            ? "No estimates for this client yet. Start one with New estimate."
            : status
              ? `No ${STATUS_LABEL[status as EstimateStatus]?.toLowerCase() ?? ""} estimates.`
              : "No estimates yet. Start one with New estimate."
        }
      />
    </div>
  );
}
