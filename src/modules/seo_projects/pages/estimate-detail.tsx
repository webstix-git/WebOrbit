import { useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  BellRing,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Mail,
  Pencil,
  Presentation,
  RotateCcw,
  Rocket,
  Send,
  ThumbsDown,
} from "lucide-react";
import { useMe } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { can } from "@/platform/permissions/can";
import { RecordHeader, ViewFields } from "@/platform/layout/detail-page";
import { ErrorNote, PageSpinner } from "@/platform/layout/states";
import { Badge } from "@/components/ui/badge";
import { Button, LinkButton } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { SummaryPanel } from "@/components/ui/summary-panel";
import { useConfirm } from "@/components/ui/confirm";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { api, STATUS_LABEL, type EstimateStatus } from "../api";
import { Investment } from "../components/investment";
import { canSeeCost, loadLookups, personName, placeOf, regenerateSlides, totalsOf, when } from "../data";
import { downloadProposal } from "../download";
import { daysSince, FOLLOW_UP_DAYS, followUpDue, nextStepText } from "../lib/flow";
import { money, monthLabel } from "../lib/pricing";
import { STATUS_TONE } from "./estimates";

/**
 * One estimate, read-only, with the one thing to do next (send → follow up → approved, or reopen).
 * Edit reopens the wizard; Approve turns it into a project and locks it.
 */
export default function EstimateDetail() {
  const { id = "" } = useParams();
  const me = useMe();
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const showCost = canSeeCost(me);
  const [busy, setBusy] = useState(false);
  const q = useQuery(async () => {
    const [e, lookups] = await Promise.all([api.estimate(id), loadLookups()]);
    const [orgs, costs] = await Promise.all([
      api.orgsByIds(e.organization_id ? [e.organization_id] : []),
      showCost ? api.itemCosts(e.seo_estimate_items.map((i) => i.id)) : Promise.resolve(null),
    ]);
    return { e, lookups, org: orgs[0] ?? null, costs };
  }, [id]);

  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <PageSpinner />;
  const { e, lookups, org, costs } = q.data;
  const approved = e.status === "approved";
  const canEdit = !approved && can(me, "seo_projects.edit");
  const canDelete = !approved && can(me, "seo_projects.delete");
  const canApprove = can(me, "seo_projects.approve");
  const totals = totalsOf(e);
  const client = org?.name ?? e.name;
  const due = followUpDue(e.status, e.updated_at);
  const waited = daysSince(e.updated_at);

  async function run(fn: () => Promise<unknown>, after?: () => void) {
    setBusy(true);
    try {
      await fn();
      after?.();
      await q.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  /** Change status with an Undo on the toast (back to the status it had). */
  function moveTo(status: EstimateStatus, message: string) {
    const before = e.status;
    void run(
      () => api.setStatus(e.id, status),
      () =>
        toast.success(message, {
          label: "Undo",
          run: () =>
            void run(
              () => api.setStatus(e.id, before),
              () => toast.info(`${e.code} is ${STATUS_LABEL[before].toLowerCase()} again.`),
            ),
        }),
    );
  }

  async function download() {
    setBusy(true);
    try {
      let slides = await api.slides(e.id);
      if (!slides.length) {
        await regenerateSlides(e.id, me.display_name);
        slides = await api.slides(e.id);
      }
      await downloadProposal(e, slides, lookups, client);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
      setBusy(false);
      return;
    }
    setBusy(false);
  }

  async function approve() {
    const ok = await confirm({
      title: `${client} approved ${e.code}?`,
      message: "This starts the SEO project and locks the estimate. It cannot be edited or deleted afterwards.",
      confirmLabel: "Yes, start the project",
    });
    if (!ok) return;
    await run(
      () => api.setStatus(e.id, "approved"),
      () => toast.success(`${e.code} approved. The project is ready.`),
    );
  }

  function followedUp() {
    // Marking it sent again restarts the reminder clock (updated_at); the audit log keeps the history.
    void run(
      () => api.setStatus(e.id, "sent"),
      () => toast.success(`Follow-up noted. We will remind you again in ${FOLLOW_UP_DAYS} days.`),
    );
  }

  async function remove() {
    const ok = await confirm({
      title: `Delete ${e.code}?`,
      message: "The estimate and its proposal slides are removed. This cannot be undone.",
      confirmLabel: "Delete estimate",
      tone: "danger",
    });
    if (!ok) return;
    setBusy(true);
    try {
      await api.deleteEstimate(e.id);
      toast.success(`${e.code} deleted.`);
      navigate("/admin/seo_projects");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  async function duplicate() {
    setBusy(true);
    try {
      const copy = await api.saveEstimate({
        brand_id: e.brand_id,
        market_id: e.market_id,
        organization_id: e.organization_id,
        name: e.organization_id ? "" : `${e.name} (copy)`,
        domain: e.domain ?? "",
        campaign_id: e.campaign_id,
        start_month: e.start_month,
        notes: e.notes ?? "",
        items: e.seo_estimate_items
          .filter((i) => i.product_id)
          .map((i) => ({ product_id: i.product_id!, term_months: i.term_months, start_offset: i.start_offset })),
      });
      await regenerateSlides(copy, me.display_name);
      toast.success("Copied as a new draft, at today's prices.");
      navigate(`/admin/seo_projects/${copy}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  return (
    <div>
      <RecordHeader
        backTo="/admin/seo_projects"
        backLabel="Estimates"
        title={client}
        subtitle={`${e.code} · ${placeOf(lookups, e.brand_id, e.market_id)}`}
        badges={<Badge tone={STATUS_TONE[e.status]}>{STATUS_LABEL[e.status]}</Badge>}
        mode="view"
        busy={busy}
        canDelete={canDelete}
        onDelete={() => void remove()}
        extra={
          <>
            <LinkButton variant="outline" to="proposal">
              <Presentation />
              Proposal
            </LinkButton>
            {can(me, "seo_projects.create") && (
              <Button variant="outline" disabled={busy} onClick={() => void duplicate()}>
                <Copy />
                Duplicate
              </Button>
            )}
            {canEdit && (
              <Button variant="outline" disabled={busy} onClick={() => navigate("edit")}>
                <Pencil />
                Edit
              </Button>
            )}
          </>
        }
      />

      <NextStep
        status={e.status}
        updatedAt={e.updated_at}
        className="mb-5"
        note={
          e.status === "approved" && e.approved_at
            ? `Approved ${when(e.approved_at, me.timezone)}.`
            : e.status === "draft"
              ? "Email the proposal to the client; it is marked as sent when you confirm."
              : undefined
        }
      >
        {e.status === "draft" && canEdit && (
          <>
            <Button variant="ghost" disabled={busy} onClick={() => moveTo("sent", `${e.code} marked as sent.`)}>
              <Send />
              Already sent? Mark as sent
            </Button>
            <Button variant="outline" disabled={busy} onClick={() => void download()}>
              <Download />
              Download
            </Button>
            <LinkButton to="email">
              <Mail />
              Email proposal
            </LinkButton>
          </>
        )}
        {e.status === "sent" && (
          <>
            {canEdit && (
              <Button variant="ghost" disabled={busy} onClick={() => moveTo("lost", `${e.code} marked as lost.`)}>
                <ThumbsDown />
                Client said no
              </Button>
            )}
            {canEdit && (
              <LinkButton variant="outline" to="email">
                <Mail />
                Email again
              </LinkButton>
            )}
            {canApprove && (
              <Button disabled={busy} onClick={() => void approve()}>
                <Check />
                Client approved
              </Button>
            )}
          </>
        )}
        {approved && e.seo_orders && (
          <LinkButton to={`/admin/seo_projects/projects/${e.seo_orders.id}`}>
            <Rocket />
            Open project {e.seo_orders.code}
          </LinkButton>
        )}
        {e.status === "lost" && canEdit && (
          <Button disabled={busy} onClick={() => moveTo("draft", `${e.code} reopened as a draft.`)}>
            <RotateCcw />
            Reopen as draft
          </Button>
        )}
      </NextStep>

      {due && canEdit && (
        <Card className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3 border-amber-300 bg-amber-50 p-4">
          <BellRing className="size-5 shrink-0 text-amber-800" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-amber-900">Time to follow up with {client}</p>
            <p className="text-sm text-amber-900/80">
              The proposal went out {waited} days ago and there is no answer yet. Email them from here, or call and note
              it.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" disabled={busy} onClick={followedUp}>
              I followed up another way
            </Button>
            <LinkButton variant="outline" to="email?followup=1">
              <Mail />
              Email a follow-up
            </LinkButton>
          </div>
        </Card>
      )}

      <div className="grid items-start gap-5 xl:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-5">
          <Card>
            <CardHeader title="Details" />
            <div className="p-5">
              <ViewFields
                items={[
                  {
                    label: "Client",
                    value: org ? client : <span className="text-ink-500">No client · {e.name}</span>,
                  },
                  { label: "Domain", value: e.domain },
                  { label: "Market", value: placeOf(lookups, e.brand_id, e.market_id) },
                  { label: "Campaign", value: lookups.campaigns.find((c) => c.id === e.campaign_id)?.name },
                  { label: "Start month", value: monthLabel(e.start_month, 0, "long") },
                  { label: "Created by", value: personName(lookups, e.created_by) },
                  { label: "Created", value: when(e.created_at, me.timezone) },
                  { label: "Notes (staff only)", value: e.notes, wide: true },
                ]}
              />
            </div>
          </Card>
          <Investment items={e.seo_estimate_items} startMonth={e.start_month} costs={costs} />
        </div>
        <SummaryPanel
          className="xl:sticky xl:top-20"
          title="Summary"
          lines={[
            { label: "Products", value: e.seo_estimate_items.length },
            ...(totals.oneTime ? [{ label: "One-time", value: money(totals.oneTime) }] : []),
            { label: "Contract total", value: money(totals.contractTotal) },
          ]}
          totalLabel="Per month"
          total={money(totals.monthly)}
          footer={
            canEdit ? (
              <Link to="edit" className="text-sm font-medium text-brand-700 hover:underline">
                Change products or terms
              </Link>
            ) : undefined
          }
        />
      </div>
    </div>
  );
}

const JOURNEY: { status: EstimateStatus; label: string }[] = [
  { status: "draft", label: "Draft" },
  { status: "sent", label: "Sent" },
  { status: "approved", label: "Approved" },
];

/** Where the estimate is on Draft → Sent → Approved, what is next, and the button(s) for it. */
function NextStep({
  status,
  updatedAt,
  note,
  className,
  children,
}: {
  status: EstimateStatus;
  updatedAt: string;
  note?: string;
  className?: string;
  children: ReactNode;
}) {
  const at = status === "lost" ? 1 : JOURNEY.findIndex((j) => j.status === status);
  return (
    <Card className={cn("p-4 sm:p-5", className)}>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
        <ol className="flex items-center gap-2" aria-label="Estimate progress">
          {JOURNEY.map((j, i) => {
            const done = i < at || (i === at && status === "approved");
            const here = i === at && status !== "approved";
            const lostHere = status === "lost" && i === 2;
            return (
              <li key={j.status} className="flex items-center gap-2">
                {i > 0 && <span className={cn("h-0.5 w-5 rounded", i <= at ? "bg-brand-300" : "bg-ink-200")} />}
                <span
                  aria-current={here ? "step" : undefined}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium",
                    done && "bg-emerald-50 text-emerald-800",
                    here && "bg-brand-600 text-white",
                    lostHere && "bg-red-50 text-red-700 line-through",
                    !done && !here && !lostHere && "text-ink-500 ring-1 ring-ink-200",
                  )}
                >
                  {done && <CheckCircle2 className="size-3.5" />}
                  {lostHere ? "Lost" : j.label}
                </span>
              </li>
            );
          })}
        </ol>
        <div className="min-w-48 flex-1">
          <p className="text-sm font-semibold text-ink-900">{nextStepText(status, updatedAt)}</p>
          {note && <p className="text-xs text-ink-500">{note}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">{children}</div>
      </div>
    </Card>
  );
}
