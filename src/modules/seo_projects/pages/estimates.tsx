import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Clock,
  Download,
  ExternalLink,
  FilePen,
  Mail,
  Pencil,
  Plus,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { useMe } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { can } from "@/platform/permissions/can";
import { Can } from "@/platform/permissions/use-permission";
import { PageHeader } from "@/platform/layout/states";
import { Button, LinkButton } from "@/components/ui/button";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { DataTable, applyTable, type Column } from "@/components/ui/data-table";
import { useConfirm } from "@/components/ui/confirm";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { api, STATUS_LABEL, type Estimate, type EstimateStatus, type Org } from "../api";
import { loadLookups, marketName, personName, placeOf, totalsOf, when } from "../data";
import { FOLLOW_UP_DAYS, followUpDue, nextStepText } from "../lib/flow";
import { price } from "../lib/pricing";
import { clearSavedDraft, readSavedDraft } from "../lib/saved-draft";
import { RowMenu } from "../components/row-menu";
import { OrgAvatar } from "../components/org-avatar";

export const STATUS_TONE: Record<EstimateStatus, BadgeTone> = {
  draft: "neutral",
  sent: "amber",
  approved: "green",
  lost: "red",
};

/** Status as a small badge with a dot (lists and the estimate page). */
export function StatusBadge({ status }: { status: EstimateStatus }) {
  return (
    <Badge tone={STATUS_TONE[status]} className="ui-status">
      <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
      {STATUS_LABEL[status]}
    </Badge>
  );
}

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

const STATS: {
  status: EstimateStatus;
  icon: React.ComponentType<{ className?: string }>;
  chip: string;
  caption: (rows: Row[]) => string;
}[] = [
  { status: "draft", icon: Pencil, chip: "bg-ink-100 text-ink-600", caption: () => "Not sent yet" },
  {
    status: "sent",
    icon: Send,
    chip: "bg-amber-100 text-amber-700",
    caption: (rows) => {
      const n = rows.filter((r) => r.due).length;
      return n ? `${n} to follow up` : "Waiting on the client";
    },
  },
  { status: "approved", icon: Check, chip: "bg-emerald-100 text-emerald-700", caption: () => "Now projects" },
  { status: "lost", icon: X, chip: "bg-red-100 text-red-600", caption: () => "Closed without a sale" },
];

/** A spreadsheet-safe CSV cell. */
const cell = (v: string | number) => {
  const s = String(v);
  return /[",\n]/.test(s) || /^[=+\-@]/.test(s) ? `"${s.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"` : s;
};

/**
 * Estimates: what needs me (follow-ups, an unfinished estimate), then the pipeline by status (the cards
 * filter the table), then every estimate with what is next for it.
 */
export default function EstimatesPage() {
  const me = useMe();
  const confirm = useConfirm();
  const toast = useToast();
  const navigate = useNavigate();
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
      author: e.created_by === me.id ? "You" : personName(lookups, e.created_by),
      monthly: t.monthly,
      oneTime: t.oneTime,
      next: nextStepText(e.status, e.status === "approved" ? (e.approved_at ?? e.updated_at) : e.updated_at, now, {
        createdAt: e.created_at,
        projectCode: e.seo_orders?.code,
      }),
      due: followUpDue(e.status, e.updated_at, now),
    };
  });
  const places = [...new Set(rows.map((r) => r.place))].toSorted();
  const hasMarkets = rows.some((r) => r.market_id);
  const campaigns = new Set(rows.map((r) => r.campaign));
  const canEdit = can(me, "seo_projects.edit");
  const canDelete = can(me, "seo_projects.delete");
  const followUps = canEdit ? rows.filter((r) => r.due) : [];
  // A rep who works one market sees it named; everyone else sees all of theirs.
  const oneMarket = !me.is_super_admin && me.markets.length === 1 ? marketName(lookups, me.markets[0]) : null;

  function setFilter(key: string, value: string) {
    setParams((p) => {
      if (!value || p.get(key) === value) p.delete(key);
      else p.set(key, value);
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

  async function remove(r: Row) {
    const ok = await confirm({
      title: `Delete ${r.code}?`,
      message: `The estimate for ${r.client} and its proposal slides are deleted. This cannot be undone.`,
      confirmLabel: "Delete estimate",
      tone: "danger",
    });
    if (!ok) return;
    try {
      await api.deleteEstimate(r.id);
      toast.success(`${r.code} deleted.`);
      q.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  }

  const columns: Column<Row>[] = [
    {
      key: "name",
      header: "Client",
      sortValue: (r) => r.client,
      render: (r) => (
        <span className="flex items-center gap-3">
          <OrgAvatar name={r.client} />
          <span className="min-w-0">
            <Link to={r.id} className="block truncate font-semibold text-ink-900 hover:underline">
              {r.client}
            </Link>
            <span className="block text-xs text-ink-500">
              {r.code} · {r.author}
            </span>
          </span>
        </span>
      ),
    },
    { key: "place", header: "Market", hidden: !hasMarkets, sortValue: (r) => r.place, render: (r) => r.place },
    {
      key: "campaign",
      header: "Campaign",
      hidden: campaigns.size < 2,
      sortValue: (r) => r.campaign,
      render: (r) => r.campaign,
    },
    {
      key: "status",
      header: "Status",
      sortValue: (r) => r.status,
      render: (r) => <StatusBadge status={r.status} />,
    },
    {
      key: "next",
      header: "What is next",
      // Follow-ups first, oldest first.
      sortValue: (r) => (r.due ? `0${r.updated_at}` : `1${r.status}`),
      render: (r) => (
        <span className={cn("text-[13px]", r.due ? "ui-due font-semibold text-amber-800" : "text-ink-500")}>
          {r.next}
        </span>
      ),
    },
    {
      key: "created",
      header: "Created",
      hidden: true,
      sortValue: (r) => r.created_at,
      render: (r) => when(r.created_at, me.timezone),
    },
    {
      key: "monthly",
      header: "Value",
      align: "right",
      sortValue: (r) => r.monthly,
      render: (r) => (
        <span className="tabular-nums">
          <span className="font-semibold text-ink-900">{price(r.monthly)}/mo</span>
          {r.oneTime > 0 && <span className="block text-xs text-ink-500">+ {price(r.oneTime)} one time</span>}
        </span>
      ),
    },
    {
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      className: "w-14",
      render: (r) => (
        <RowMenu
          label={`More for ${r.code}`}
          actions={[
            { label: "Open", icon: ExternalLink, run: () => navigate(r.id) },
            ...(canEdit && r.status !== "approved"
              ? [{ label: "Edit", icon: Pencil, run: () => navigate(`${r.id}/edit`) }]
              : []),
            ...(canEdit && (r.status === "draft" || r.status === "sent")
              ? [
                  {
                    label: r.due ? "Email a follow-up" : "Email proposal",
                    icon: Mail,
                    run: () => navigate(r.due ? `${r.id}/email?followup=1` : `${r.id}/email`),
                  },
                ]
              : []),
            ...(canDelete && r.status !== "approved"
              ? [{ label: "Delete", icon: Trash2, danger: true, run: () => void remove(r) }]
              : []),
          ]}
        />
      ),
    },
  ];
  // Filters live in the URL: ?status=draft|sent|approved|lost|followup, ?mine=1, ?client=<id>, ?market=<name>.
  const status = params.get("status") ?? "";
  const mine = !!params.get("mine");
  const client = params.get("client") ?? "";
  const market = params.get("market") ?? "";
  const shown = rows.filter(
    (r) =>
      (!status || (status === "followup" ? r.due : r.status === status)) &&
      (!mine || r.created_by === me.id) &&
      (!client || r.organization_id === client) &&
      (!market || r.place === market),
  );
  const statusLabel =
    status === "followup" ? "Needs a follow-up" : status ? STATUS_LABEL[status as EstimateStatus] : "All statuses";
  const statusOptions: [string, string, number][] = [
    ["", "All statuses", rows.length],
    ...(followUps.length ? [["followup", "Needs a follow-up", followUps.length] as [string, string, number]] : []),
    ...(Object.keys(STATUS_LABEL) as EstimateStatus[]).map(
      (k) => [k, STATUS_LABEL[k], rows.filter((r) => r.status === k).length] as [string, string, number],
    ),
  ];
  const clientName = client ? (rows.find((r) => r.organization_id === client)?.client ?? "This client") : "";

  function exportCsv() {
    const list = applyTable(shown, { columns, sort: { key: "created", dir: "desc" } });
    const head = ["Estimate", "Client", "Market", "Campaign", "Status", "What is next", "Monthly", "One time"];
    head.push("Created by", "Created");
    const lines = list.map((r) =>
      [
        r.code,
        r.client,
        r.place,
        r.campaign,
        STATUS_LABEL[r.status],
        r.next,
        r.monthly,
        r.oneTime,
        r.author,
        r.created_at.slice(0, 10),
      ]
        .map(cell)
        .join(","),
    );
    const blob = new Blob([[head.join(","), ...lines].join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `estimates-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <div>
      <PageHeader
        title="Estimates"
        description={
          oneMarket ? `Your ${oneMarket} estimates, and what to do next.` : "Estimates, and what to do next."
        }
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
        <section className="ui-attention mb-5 rounded-2xl border border-amber-200 bg-amber-50/70 p-4 sm:p-5">
          <h2 className="mb-3 flex items-center gap-2 font-semibold text-ink-900">
            <AlertTriangle className="size-4" />
            Needs your attention
          </h2>
          <ul className="space-y-3">
            {followUps.length > 0 && (
              <li className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <span className="ui-attention-icon grid size-9 shrink-0 place-items-center rounded-xl bg-amber-200 text-amber-900">
                  <Clock className="size-4" />
                </span>
                <p className="min-w-0 flex-1 text-sm text-ink-700">
                  <strong className="font-semibold text-ink-900">
                    {followUps.length} {followUps.length === 1 ? "estimate needs" : "estimates need"} a follow-up.
                  </strong>{" "}
                  No answer in {FOLLOW_UP_DAYS} days or more.
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  className="ui-soft-button"
                  onClick={() => setFilter("status", status === "followup" ? "" : "followup")}
                >
                  {status === "followup" ? "Show all estimates" : "Show them"}
                </Button>
              </li>
            )}
            {saved && (
              <li className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white text-ink-600 ring-1 ring-ink-200">
                  <FilePen className="size-4" />
                </span>
                <p className="min-w-0 flex-1 text-sm text-ink-700">
                  <strong className="font-semibold text-ink-900">
                    Unfinished estimate{saved.label ? ` for ${saved.label}` : ""}.
                  </strong>{" "}
                  Started {when(saved.savedAt, me.timezone, true)} on this device.
                </p>
                <div className="flex gap-2">
                  <Button variant="ghost" size="sm" onClick={() => void discardSaved()}>
                    Discard
                  </Button>
                  <LinkButton variant="outline" size="sm" to={`new?step=${saved.step + 1}`}>
                    Resume
                  </LinkButton>
                </div>
              </li>
            )}
          </ul>
        </section>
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
              onClick={() => setFilter("status", s.status)}
              className={cn(
                "ui-card ui-stat p-4 text-left transition sm:p-5",
                active ? "border-brand-500 ring-2 ring-brand-500/25" : "hover:border-brand-300",
              )}
            >
              <span className="flex items-center gap-2.5">
                <span className={cn("grid size-8 place-items-center rounded-lg", s.chip)}>
                  <s.icon className="size-4" />
                </span>
                <span className="font-semibold text-ink-900">{STATUS_LABEL[s.status]}</span>
              </span>
              <span className="mt-3 flex items-baseline gap-1.5">
                <span className="text-3xl font-bold tracking-tight text-ink-900 tabular-nums">{these.length}</span>
                <span className="text-sm font-medium text-ink-600 tabular-nums">
                  {price(these.reduce((n, r) => n + r.monthly, 0))}/mo
                </span>
              </span>
              <span className="mt-1 hidden text-sm text-ink-500 sm:block">{s.caption(these)}</span>
            </button>
          );
        })}
      </div>

      <div className="ui-table-tools mb-4 flex flex-wrap items-center gap-2">
        <RowMenu
          label="Show estimates by status"
          align="left"
          trigger={
            <>
              {statusLabel} · {shown.length}
              <ChevronDown className="text-ink-500" />
            </>
          }
          actions={statusOptions.map(([value, label, n]) => ({
            label: `${label} · ${n}`,
            checked: status === value,
            run: () => setFilter("status", value),
          }))}
        />
        {status && (
          <button
            type="button"
            className="text-sm font-semibold text-brand-700 hover:underline"
            onClick={() => setFilter("status", "")}
          >
            Show all
          </button>
        )}
        {client && (
          <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 py-1 pr-1 pl-3 text-sm text-brand-800">
            {clientName}
            <button
              type="button"
              aria-label={`Show every client, not only ${clientName}`}
              className="grid size-6 place-items-center rounded-full hover:bg-brand-100"
              onClick={() => setFilter("client", "")}
            >
              <X className="size-3.5" />
            </button>
          </span>
        )}
        {places.length > 1 && (
          <RowMenu
            label="Show estimates by market"
            align="left"
            trigger={
              <>
                {market || "All markets"}
                <ChevronDown className="text-ink-500" />
              </>
            }
            actions={[["", "All markets"], ...places.map((p) => [p, p])].map(([value, label]) => ({
              label,
              checked: market === value,
              run: () => setFilter("market", value),
            }))}
          />
        )}
        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            aria-pressed={mine}
            onClick={() => setFilter("mine", mine ? "" : "1")}
            className={cn(
              "ui-pill h-9 rounded-full border px-4 text-sm font-semibold transition",
              mine
                ? "border-brand-600 bg-brand-600 text-white"
                : "border-ink-200 bg-white text-ink-800 hover:bg-ink-50",
            )}
          >
            Only mine
          </button>
          {shown.length > 0 && (
            <Button variant="ghost" className="hidden text-brand-700 sm:inline-flex" onClick={exportCsv}>
              <Download />
              Export
            </Button>
          )}
        </div>
      </div>

      <DataTable
        rows={shown}
        columns={columns}
        rowKey={(r) => r.id}
        rowHref={(r) => r.id}
        stackOnPhone
        defaultSort={{ key: "created", dir: "desc" }}
        loading={q.loading}
        error={q.error}
        emptyText={
          rows.length === 0
            ? "No estimates yet. Start one with New estimate."
            : client
              ? "No estimates for this client yet. Start one with New estimate."
              : "No estimates match. Show all to see every estimate."
        }
      />
    </div>
  );
}
