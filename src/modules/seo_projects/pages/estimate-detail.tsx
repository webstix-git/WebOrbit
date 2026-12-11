import { useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  Check,
  ChevronRight,
  Clock,
  Copy,
  Download,
  FileText,
  Pencil,
  Presentation,
  RotateCcw,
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
import { RadioGroup } from "@/components/ui/radio-group";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { api, STATUS_LABEL, type EstimateStatus } from "../api";
import { Investment, SectionHead } from "../components/investment";
import { EstimateSummary } from "../components/estimate-summary";
import { RowMenu, type MenuAction } from "../components/row-menu";
import { loadLookups, personName, placeOf, regenerateSlides, totalsOf, when } from "../data";
import { downloadProposal } from "../download";
import { ago, daysSince, FOLLOW_UP_DAYS, followUpDue } from "../lib/flow";
import { price } from "../lib/pricing";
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
  const [busy, setBusy] = useState(false);
  const q = useQuery(async () => {
    const [e, lookups] = await Promise.all([api.estimate(id), loadLookups()]);
    const [orgs, slides] = await Promise.all([
      api.orgsByIds(e.organization_id ? [e.organization_id] : []),
      api.slides(e.id),
    ]);
    return { e, lookups, org: orgs[0] ?? null, slides };
  }, [id]);

  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <PageSpinner />;
  const { e, lookups, org, slides } = q.data;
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
  function moveTo(status: EstimateStatus, message: string, reason?: string) {
    const before = e.status;
    const beforeReason = e.lost_reason ?? undefined;
    void run(
      () => api.setStatus(e.id, status, reason),
      () =>
        toast.success(message, {
          label: "Undo",
          run: () =>
            void run(
              () => api.setStatus(e.id, before, beforeReason),
              () => toast.info(`${e.code} is ${STATUS_LABEL[before].toLowerCase()} again.`),
            ),
        }),
    );
  }

  /** Download the proposal; from a draft it then counts as sent (the rep emails the file themselves). */
  async function download(markSent = false) {
    setBusy(true);
    try {
      let slides = await api.slides(e.id);
      if (!slides.length) {
        await regenerateSlides(e.id, me.display_name);
        slides = await api.slides(e.id);
      }
      await downloadProposal(e, slides, lookups, client);
      if (markSent) await api.setStatus(e.id, "sent");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
      setBusy(false);
      return;
    }
    setBusy(false);
    if (markSent) {
      toast.success(`${e.code} downloaded and marked as sent.`);
      q.reload();
    }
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

  async function markLost() {
    const picked = { reason: LOST_REASONS[0] as string };
    const ok = await confirm({
      title: `Mark ${e.code} as lost?`,
      message: (
        <div className="space-y-3">
          <p>Pick the closest reason. You can reopen it later.</p>
          <LostReasonPicker onChange={(r) => (picked.reason = r)} />
        </div>
      ),
      confirmLabel: "Mark lost",
    });
    if (ok) moveTo("lost", `${e.code} marked as lost.`, picked.reason);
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
        contact_name: e.contact_name ?? "",
        contact_email: e.contact_email ?? "",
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
  const who = (id: string | null) => (id === me.id ? "You" : personName(lookups, id));
  const owner = who(e.created_by);
  const prj = e.seo_orders;

  // The actions of each status (the prototype's plan): a few buttons, the rest in "⋯".
  const A = {
    download: { label: "Download .pptx", icon: Download, run: () => void download() },
    edit: { label: "Edit", icon: Pencil, run: () => navigate("edit") },
    lost: { label: "Mark lost", icon: X, run: () => void markLost() },
    sent: { label: "Already sent? Mark as sent", icon: Send, run: () => moveTo("sent", `${e.code} marked as sent.`) },
    duplicate: { label: "Duplicate", icon: Copy, run: () => void duplicate() },
    remove: { label: "Delete", icon: Trash2, danger: true, run: () => void remove() },
  } satisfies Record<string, MenuAction>;
  const canCreate = can(me, "seo_projects.create");
  /** Shown as buttons on a wide screen (they join the ⋯ menu on a phone). */
  const secondary: MenuAction[] =
    e.status === "draft" ? only(canEdit, A.edit) : e.status === "sent" ? only(canEdit, A.lost) : [A.download];
  const menu: MenuAction[] =
    e.status === "draft"
      ? [...only(canEdit, A.sent), ...only(canCreate, A.duplicate), ...only(canDelete, A.remove)]
      : e.status === "sent"
        ? [...only(canEdit, A.edit), A.download, ...only(canCreate, A.duplicate), ...only(canDelete, A.remove)]
        : e.status === "approved"
          ? only(canCreate, A.duplicate)
          : [...only(canCreate, A.duplicate), ...only(canDelete, A.remove)];

  const primary =
    e.status === "draft" && canEdit ? (
      <Button disabled={busy} onClick={() => void download(true)}>
        <Download />
        Download proposal to send
      </Button>
    ) : e.status === "sent" && canApprove ? (
      <Button disabled={busy} onClick={() => void approve()}>
        <Check />
        Client approved
      </Button>
    ) : approved && prj ? (
      <LinkButton to={`/admin/seo_projects/projects/${prj.id}`}>
        Open {prj.code}
        <ChevronRight />
      </LinkButton>
    ) : e.status === "lost" && canEdit ? (
      <Button disabled={busy} onClick={() => moveTo("draft", `${e.code} reopened as a draft.`)}>
        <RotateCcw />
        Reopen as draft
      </Button>
    ) : null;

  // Activity from the estimate's own dates (the full history is in the audit log).
  const activity: { what: string; who?: string; at: string }[] = [
    ...(approved && e.approved_at
      ? [{ what: prj ? `Approved. ${prj.code} created` : "Approved", who: who(e.updated_by), at: e.approved_at }]
      : []),
    ...(e.status === "sent" ? [{ what: "Marked as sent", who: who(e.updated_by), at: e.updated_at }] : []),
    ...(e.status === "lost"
      ? [
          {
            what: e.lost_reason ? `Marked lost: ${e.lost_reason}` : "Marked lost",
            who: who(e.updated_by),
            at: e.updated_at,
          },
        ]
      : []),
    ...(e.status === "draft" && e.updated_at.slice(0, 16) !== e.created_at.slice(0, 16)
      ? [{ what: "Last changed", who: who(e.updated_by), at: e.updated_at }]
      : []),
    { what: "Created the estimate", who: owner, at: e.created_at },
  ];
  const remindOn = new Date(new Date(e.updated_at).getTime() + FOLLOW_UP_DAYS * 86_400_000).toISOString();

  return (
    <div className="pb-24 sm:pb-0">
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
          <div className="hidden items-center gap-2 sm:flex">
            <RowMenu label="More actions" actions={menu} />
            {secondary.map((a) => (
              <Button key={a.label} variant="outline" disabled={busy} onClick={a.run}>
                {a.icon && <a.icon />}
                {a.label}
              </Button>
            ))}
            {primary}
          </div>
        }
      />

      {/* Phone: the actions sit in a bar at the bottom, in reach of a thumb. */}
      <div className="ui-action-bar fixed inset-x-0 bottom-0 z-20 flex items-center gap-2 border-t border-ink-200 bg-white/95 px-4 py-3 backdrop-blur sm:hidden">
        <RowMenu label="More actions" actions={[...secondary, ...menu]} align="left" up />
        <div className="flex flex-1 justify-end [&>*]:w-full">{primary}</div>
      </div>

      <NextStep status={e.status} due={due && canEdit} className="mb-5">
        <p className="min-w-56 flex-1 text-sm text-ink-700">
          {due && canEdit ? (
            <>
              <strong className="font-semibold text-ink-900">No answer yet.</strong> Last contact {waited} days ago.
              Time to follow up with {client}.
            </>
          ) : e.status === "draft" ? (
            <>
              <strong className="font-semibold text-ink-900">Next:</strong> check the slides, then download the proposal
              and email it to {e.contact_name ? `${e.contact_name} at ${client}` : client}. It moves to Sent when you
              download it.
            </>
          ) : e.status === "sent" ? (
            <>
              <strong className="font-semibold text-ink-900">Waiting on {client}.</strong> Sent {ago(e.updated_at)}. If
              there is no answer, we remind you on {when(remindOn, me.timezone)}.
            </>
          ) : approved ? (
            <>
              <strong className="font-semibold text-emerald-900">Approved {ago(e.approved_at)}.</strong>{" "}
              {prj ? `${prj.code} was created and this estimate is locked.` : "This estimate is locked."}
            </>
          ) : (
            <>
              <strong className="font-semibold text-red-800">Lost:</strong> {e.lost_reason || "no reason given"}. Reopen
              it if the client comes back.
            </>
          )}
        </p>
        {due && canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" className="ui-gold" disabled={busy} onClick={followedUp}>
              <Check />I followed up
            </Button>
          </div>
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
                e.status === "draft" && canEdit ? (
                  <LinkButton variant="outline" size="sm" to="proposal">
                    {slides.length ? "Edit slides" : "Build slides"}
                  </LinkButton>
                ) : (
                  <LinkButton variant="outline" size="sm" to="proposal">
                    View slides
                  </LinkButton>
                )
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
                          : "border-ink-200 bg-white text-ink-900",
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
          <Investment items={e.seo_estimate_items} startMonth={e.start_month} />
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
              <Fact label="Contact" wide>
                {e.contact_name || e.contact_email ? (
                  <>
                    {e.contact_name}{" "}
                    {e.contact_email && <span className="text-xs font-medium text-ink-600">{e.contact_email}</span>}
                  </>
                ) : (
                  <span className="text-ink-500">No contact yet</span>
                )}
              </Fact>
              <Fact label="Market">{place}</Fact>
              <Fact label="Campaign">{campaign ?? "—"}</Fact>
              <Fact label="Owner">{owner}</Fact>
              <Fact label="Created">{when(e.created_at, me.timezone)}</Fact>
              {e.domain && <Fact label="Website">{e.domain}</Fact>}
              <Fact label="Notes, staff only" wide>
                {e.notes || <span className="text-ink-500">None</span>}
              </Fact>
            </dl>
          </section>

          <section className="ui-card p-5">
            <SectionHead icon={Clock} title="Activity" />
            <ol className="divide-y divide-ink-100">
              {activity.map((a) => (
                <li key={a.what + a.at} className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div>
                    <p className="ui-event-title text-sm font-semibold text-ink-900">{a.what}</p>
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

/** The reasons offered when an estimate is marked lost (the prototype's list). */
const LOST_REASONS = ["Price too high", "Went with another agency", "Decided to wait", "No response", "Other"] as const;

/** The reason list inside the Mark lost dialog; it keeps its own choice and reports each change. */
function LostReasonPicker({ onChange }: { onChange: (reason: string) => void }) {
  const [value, setValue] = useState<string>(LOST_REASONS[0]);
  return (
    <RadioGroup
      name="Reason"
      inline={false}
      value={value}
      onChange={(v) => {
        setValue(v);
        onChange(v);
      }}
      options={LOST_REASONS.map((r) => ({ value: r, label: r }))}
    />
  );
}

/** The actions, when the person may use them. */
function only(ok: boolean, ...xs: MenuAction[]): MenuAction[] {
  return ok ? xs : [];
}

/** One fact in the Details card: small label over the value. */
function Fact({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={cn("min-w-0", wide && "col-span-2")}>
      <dt className="ui-fact-label text-xs font-semibold text-ink-500">{label}</dt>
      <dd className="mt-0.5 font-semibold break-words text-ink-900">{children}</dd>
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
  const at = status === "lost" ? 2 : JOURNEY.findIndex((j) => j.status === status);
  return (
    <div
      className={cn(
        "ui-strip flex flex-wrap items-center gap-x-5 gap-y-3 rounded-2xl border px-4 py-3 sm:px-5",
        due
          ? "ui-strip-due border-amber-300 bg-amber-50"
          : status === "approved"
            ? "ui-strip-ok border-emerald-200 bg-emerald-50"
            : status === "lost"
              ? "ui-strip-bad border-red-200 bg-red-50"
              : "ui-card",
        className,
      )}
    >
      <ol
        className="flex items-center gap-2 text-sm sm:border-r sm:border-ink-200 sm:pr-5"
        aria-label="Estimate progress"
      >
        {JOURNEY.map((j, i) => {
          const done = i < at || (i === at && status === "approved");
          const here = i === at && status !== "approved" && status !== "lost";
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
