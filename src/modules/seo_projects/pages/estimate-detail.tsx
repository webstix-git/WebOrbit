import { useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  Check,
  Clock,
  Copy,
  Download,
  FileText,
  Mail,
  Pencil,
  Presentation,
  RotateCcw,
  Rocket,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { useMe } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { can } from "@/platform/permissions/can";
import { RecordHeader } from "@/platform/layout/detail-page";
import { ErrorNote, PageSpinner } from "@/platform/layout/states";
import { Button, LinkButton } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { api, STATUS_LABEL, type EstimateStatus } from "../api";
import { Investment, SectionHead } from "../components/investment";
import { EstimateSummary } from "../components/estimate-summary";
import { RowMenu, type MenuAction } from "../components/row-menu";
import { canSeeCost, loadLookups, personName, placeOf, regenerateSlides, totalsOf, when } from "../data";
import { downloadProposal } from "../download";
import { daysSince, FOLLOW_UP_DAYS, followUpDue } from "../lib/flow";
import { monthLabel, price } from "../lib/pricing";
import { SLIDE_LABELS } from "../lib/slides";
import { StatusBadge } from "./estimates";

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
    const [orgs, costs, slides] = await Promise.all([
      api.orgsByIds(e.organization_id ? [e.organization_id] : []),
      showCost ? api.itemCosts(e.seo_estimate_items.map((i) => i.id)) : Promise.resolve(null),
      api.slides(e.id),
    ]);
    return { e, lookups, org: orgs[0] ?? null, costs, slides };
  }, [id]);

  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <PageSpinner />;
  const { e, lookups, org, costs, slides } = q.data;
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

  const place = placeOf(lookups, e.brand_id, e.market_id);
  const campaign = lookups.campaigns.find((c) => c.id === e.campaign_id)?.name;
  const owner = e.created_by === me.id ? "You" : personName(lookups, e.created_by);
  const menu: MenuAction[] = [
    { label: "Open proposal slides", icon: Presentation, run: () => navigate("proposal") },
    { label: "Download .pptx", icon: Download, run: () => void download() },
    ...(can(me, "seo_projects.create") ? [{ label: "Duplicate", icon: Copy, run: () => void duplicate() }] : []),
    ...(canEdit && e.status !== "draft" ? [{ label: "Edit", icon: Pencil, run: () => navigate("edit") }] : []),
    ...(canDelete ? [{ label: "Delete", icon: Trash2, danger: true, run: () => void remove() }] : []),
  ];
  // Activity from the estimate's own dates (the full history is in the audit log).
  const activity: { what: string; who?: string; at: string }[] = [
    ...(approved && e.approved_at ? [{ what: "Client approved", at: e.approved_at }] : []),
    ...(e.status === "sent" ? [{ what: "Marked as sent", at: e.updated_at }] : []),
    ...(e.status === "lost" ? [{ what: "Marked as lost", at: e.updated_at }] : []),
    ...(e.status === "draft" && e.updated_at.slice(0, 16) !== e.created_at.slice(0, 16)
      ? [{ what: "Last changed", at: e.updated_at }]
      : []),
    { what: "Created the estimate", who: owner, at: e.created_at },
  ];

  return (
    <div>
      <RecordHeader
        backTo="/admin/seo_projects"
        backLabel="Estimates"
        eyebrow={
          <>
            <StatusBadge status={e.status} />
            <span>
              {e.code} · {place}
            </span>
          </>
        }
        title={client}
        subtitle={e.domain || (org ? undefined : "No client yet")}
        mode="view"
        busy={busy}
        extra={
          <>
            <RowMenu label="More actions" actions={menu} />
            {e.status === "draft" && canEdit && (
              <>
                <Button variant="outline" disabled={busy} onClick={() => navigate("edit")}>
                  <Pencil />
                  Edit
                </Button>
                <Button
                  variant="outline"
                  disabled={busy}
                  className="hidden sm:inline-flex"
                  onClick={() => void download()}
                >
                  <Download />
                  Download .pptx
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
                  <Button variant="outline" disabled={busy} onClick={() => moveTo("lost", `${e.code} marked as lost.`)}>
                    <X />
                    Mark lost
                  </Button>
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
          </>
        }
      />

      <NextStep status={e.status} due={due && canEdit} className="mb-5">
        {due && canEdit ? (
          <>
            <p className="min-w-56 flex-1 text-sm text-ink-700">
              <strong className="font-semibold text-ink-900">No answer yet.</strong> Last contact {waited} days ago.
              Time to follow up with {client}.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="ghost" disabled={busy} onClick={followedUp}>
                I followed up another way
              </Button>
              <LinkButton to="email?followup=1" className="ui-gold">
                <Send />
                Email a follow-up
              </LinkButton>
            </div>
          </>
        ) : (
          <>
            <p className="min-w-56 flex-1 text-sm text-ink-700">
              <strong className="font-semibold text-ink-900">Next: </strong>
              {e.status === "draft" && `email the proposal to ${client}. It is marked as sent when you confirm.`}
              {e.status === "sent" &&
                `waiting for ${client}. Sent ${waited === 0 ? "today" : `${waited} day${waited === 1 ? "" : "s"} ago`}; we remind you after ${FOLLOW_UP_DAYS} days.`}
              {approved &&
                `the project is running${e.approved_at ? `. Approved ${when(e.approved_at, me.timezone)}` : ""}.`}
              {e.status === "lost" && "nothing. Reopen it as a draft if the client comes back."}
            </p>
            {e.status === "draft" && canEdit && (
              <Button variant="ghost" disabled={busy} onClick={() => moveTo("sent", `${e.code} marked as sent.`)}>
                Already sent? Mark as sent
              </Button>
            )}
            {e.status === "sent" && canEdit && (
              <LinkButton variant="ghost" to="email">
                <Mail />
                Email again
              </LinkButton>
            )}
          </>
        )}
      </NextStep>

      <div className="grid items-start gap-5 xl:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-5">
          <section className="ui-card p-5">
            <SectionHead
              icon={Presentation}
              title="Proposal"
              description={
                slides.length
                  ? `${slides.length} slides, built from this estimate`
                  : "The slides are built from this estimate when you open or download them."
              }
              action={
                <LinkButton variant="outline" size="sm" to="proposal">
                  {slides.length ? "Edit slides" : "Build slides"}
                </LinkButton>
              }
            />
            {slides.length > 0 && (
              <ol className="flex gap-3 overflow-x-auto pb-1">
                {slides.map((s, i) => (
                  <li key={s.id} className="shrink-0">
                    <Link
                      to="proposal"
                      className={cn(
                        "ui-slide flex aspect-video w-44 flex-col justify-between rounded-xl border p-3 text-left",
                        i === 0
                          ? "ui-slide-cover border-transparent bg-brand-900 text-white"
                          : "border-ink-200 bg-white text-ink-900 hover:border-brand-300",
                      )}
                    >
                      <span className={cn("text-[11px]", i === 0 ? "text-amber-300" : "text-ink-500")}>
                        {i + 1}. {SLIDE_LABELS[s.slide_type]}
                      </span>
                      <span className="line-clamp-2 text-[13px] leading-tight font-semibold">{s.title}</span>
                    </Link>
                  </li>
                ))}
              </ol>
            )}
          </section>
          <Investment items={e.seo_estimate_items} startMonth={e.start_month} costs={costs} />
        </div>

        <div className="space-y-5 xl:sticky xl:top-28">
          <EstimateSummary
            monthly={totals.monthly}
            lines={[
              { label: "Products", value: e.seo_estimate_items.length },
              ...(totals.oneTime > 0 ? [{ label: "One time", value: price(totals.oneTime) }] : []),
              { label: "Contract total", value: price(totals.contractTotal), strong: true },
            ]}
          />

          <section className="ui-card p-5">
            <SectionHead icon={FileText} title="Details" />
            <dl className="grid grid-cols-2 gap-x-4 gap-y-4 text-sm">
              {!org && (
                <Fact label="Client" wide>
                  No client yet · {e.name}
                </Fact>
              )}
              <Fact label="Market">{place}</Fact>
              <Fact label="Campaign">{campaign ?? "—"}</Fact>
              <Fact label="Owner">{owner}</Fact>
              <Fact label="Created">{when(e.created_at, me.timezone)}</Fact>
              <Fact label="Starts">{monthLabel(e.start_month, 0, "long")}</Fact>
              {e.domain && <Fact label="Website">{e.domain}</Fact>}
              {e.notes && (
                <Fact label="Notes, staff only" wide>
                  {e.notes}
                </Fact>
              )}
            </dl>
          </section>

          <section className="ui-card p-5">
            <SectionHead icon={Clock} title="Activity" />
            <ol className="divide-y divide-ink-100">
              {activity.map((a) => (
                <li key={a.what} className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div>
                    <p className="text-sm font-semibold text-ink-900">{a.what}</p>
                    {a.who && <p className="text-xs text-ink-500">{a.who}</p>}
                  </div>
                  <p className="shrink-0 text-xs text-ink-500">{when(a.at, me.timezone)}</p>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
}

/** One fact in the Details card: small label over the value. */
function Fact({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={cn("min-w-0", wide && "col-span-2")}>
      <dt className="ui-fact-label text-xs font-semibold text-ink-500">{label}</dt>
      <dd className="mt-0.5 break-words text-ink-900">{children}</dd>
    </div>
  );
}

const JOURNEY: { status: EstimateStatus; label: string }[] = [
  { status: "draft", label: "Draft" },
  { status: "sent", label: "Sent" },
  { status: "approved", label: "Approved" },
];

/** One strip: where the estimate is on Draft → Sent → Approved, then what is next and its action. */
function NextStep({
  status,
  due,
  className,
  children,
}: {
  status: EstimateStatus;
  due: boolean;
  className?: string;
  children: ReactNode;
}) {
  const at = status === "lost" ? 1 : JOURNEY.findIndex((j) => j.status === status);
  return (
    <div
      className={cn(
        "ui-strip flex flex-wrap items-center gap-x-5 gap-y-3 rounded-2xl border px-4 py-3 sm:px-5",
        due ? "ui-strip-due border-amber-300 bg-amber-50" : "ui-card",
        className,
      )}
    >
      <ol
        className="flex items-center gap-2 text-sm sm:border-r sm:border-ink-200 sm:pr-5"
        aria-label="Estimate progress"
      >
        {JOURNEY.map((j, i) => {
          const done = i < at || (i === at && status === "approved");
          const here = i === at && status !== "approved";
          const lostHere = status === "lost" && i === 2;
          return (
            <li key={j.status} className="flex items-center gap-2">
              {i > 0 && <span className={cn("h-0.5 w-5 rounded", i <= at ? "bg-ink-700" : "bg-ink-200")} />}
              <span
                aria-current={here ? "step" : undefined}
                className={cn(
                  "inline-flex items-center gap-1.5",
                  done && "text-ink-700",
                  here && "font-semibold text-ink-900",
                  lostHere && "font-semibold text-red-700",
                  !done && !here && !lostHere && "text-ink-500",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "size-2.5 rounded-full",
                    done && "bg-emerald-600",
                    here && "bg-brand-600 ring-4 ring-brand-200",
                    lostHere && "bg-red-500",
                    !done && !here && !lostHere && "bg-ink-300",
                  )}
                />
                {lostHere ? "Lost" : j.label}
              </span>
            </li>
          );
        })}
      </ol>
      {children}
    </div>
  );
}
