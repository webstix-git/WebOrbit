import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { CheckCircle2, Clock, ExternalLink, FileSpreadsheet, Plus, RotateCcw, Trash2, UserPlus, X } from "lucide-react";
import { PersonAvatar } from "@/platform/auth/avatars";
import { useMe } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { can } from "@/platform/permissions/can";
import { brandConfig } from "@/platform/brand/brand";
import { RecordHeader } from "@/platform/layout/detail-page";
import { ErrorNote, PageSpinner } from "@/platform/layout/states";
import { Button, LinkButton } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import { useConfirm } from "@/components/ui/confirm";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { api, type Report, type ReportView } from "../api";
import { Investment } from "../components/investment";
import { ThreadList } from "../components/messages/thread-list";
import { RowMenu } from "../components/row-menu";
import { messagesApi } from "../messages-api";
import { canSeeCost, loadLookups, personName, placeOf, totalsOf, when } from "../data";
import { monthLabel, price } from "../lib/pricing";
import { monthName, reportDue, schedule, shortDate, termOf, todayIn, type ReportMonth } from "../lib/project";

const isLink = (s: string) => /^https:\/\/[^\s.]+\.[^\s]+$/i.test(s.trim());

/**
 * One SEO project (table seo_orders): messages, monthly reports and what was sold, with the people on it. Both
 * companies work here; the client's people see messages that are not private, and the reports, in the portal.
 */
export default function ProjectPage() {
  const { id = "" } = useParams();
  const me = useMe();
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const showContract = me.kind === "staff";
  const [now] = useState(() => new Date());
  const today = todayIn(me.timezone, now);
  const q = useQuery(async () => {
    const [order, lookups] = await Promise.all([api.order(id), loadLookups()]);
    const [e, orgs, members, reports, threads, views] = await Promise.all([
      api.estimate(order.estimate_id),
      api.orgsByIds(order.organization_id ? [order.organization_id] : []),
      api.members(id),
      api.reports(id),
      api.lastMessages([id]),
      api.reportViews(id).catch(() => []),
    ]);
    const costs = canSeeCost(me) ? await api.itemCosts(e.seo_estimate_items.map((i) => i.id)) : null;
    return { order, lookups, e, org: orgs[0] ?? null, members, reports, threads, costs, views };
  }, [id]);
  const [messageCount, setMessageCount] = useState<number | undefined>();
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [person, setPerson] = useState("");
  const [report, setReport] = useState<{ month: string; name: string; url: string; tried: boolean } | null>(null);
  const people = useQuery(
    async () =>
      adding
        ? { staff: await api.peopleOptions(id), clients: await messagesApi.clientOptions(id) }
        : { staff: [], clients: [] },
    [adding, id],
  );

  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <PageSpinner />;
  const { order, lookups, e, org, members, reports, threads, costs, views } = q.data;
  const canEdit = can(me, "seo_projects.edit");
  const canWork = canEdit || members.some((m) => m.profile_id === me.id);
  const client = org?.name ?? order.name ?? e.name;
  const place = placeOf(lookups, order.brand_id, order.market_id);
  const totals = totalsOf(e);
  const term = termOf(e.seo_estimate_items);
  const completed = order.status === "completed";
  const completedOn = order.updated_at.slice(0, 10);
  const s = schedule({
    start: e.start_month,
    term,
    today,
    reportDates: reports.map((r) => r.report_date),
    completedOn: completed ? completedOn : null,
  });
  const late = completed ? [] : s.late;
  const messages = messageCount ?? threads.length;
  const hasClient = members.some((m) => m.kind === "client");
  const months = s.months.toReversed();
  const inMonth = (m: string) => reports.filter((r) => r.report_date.slice(0, 7) === m.slice(0, 7));
  const otherReports = reports.filter((r) => !s.months.some((m) => m.month.slice(0, 7) === r.report_date.slice(0, 7)));

  async function run(fn: () => Promise<unknown>, done?: string) {
    setBusy(true);
    try {
      await fn();
      if (done) toast.success(done);
      await q.reload();
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const openReport = (m?: ReportMonth) => {
    const month = m?.month ?? s.next?.month ?? s.months.at(-1)?.month ?? e.start_month;
    setReport({ month, name: `${monthLabel(month, 0, "long")} SEO report`, url: "", tried: false });
  };

  async function saveReport() {
    if (!report) return;
    if (!report.name.trim() || !isLink(report.url)) return setReport({ ...report, tried: true });
    const ok = await run(
      () =>
        api.addReport(id, { name: report.name.trim(), report_date: report.month.slice(0, 10), url: report.url.trim() }),
      `${monthName(report.month)} report added. ${client} can open it in the portal.`,
    );
    if (ok) setReport(null);
  }

  async function removeReport(r: Report) {
    if (
      await confirm({
        title: `Delete "${r.name}"?`,
        message: `${client} will no longer see it. The report itself is not touched.`,
        confirmLabel: "Delete",
        tone: "danger",
      })
    )
      void run(() => api.deleteReport(r.id), "Report link deleted.");
  }

  async function complete() {
    if (
      await confirm({
        title: `Mark ${client} completed?`,
        message: "Messages and reports stay on the project. You can reopen it if the client renews.",
        confirmLabel: "Mark completed",
      })
    )
      void run(() => api.setOrderStatus(order.id, "completed"), "Marked completed.");
  }
  const reopen = () => void run(() => api.setOrderStatus(order.id, "active"), "Reopened. Reports are due again.");

  /** "staff:<profile>", "client:<profile>" or "invite:<contact>" (a client contact without a login yet). */
  async function addPerson() {
    const [kind, value] = person.split(":");
    const ok = await run(
      () => (kind === "invite" ? messagesApi.inviteClient(id, value) : api.addMember(id, value)),
      kind === "invite" ? "Invited to the portal and added. They get an email to set a password." : "Added.",
    );
    if (ok) {
      setPerson("");
      setAdding(false);
    }
  }

  const facts: [string, React.ReactNode][] = [
    [
      "Status",
      <span key="s" className={cn("inline-flex items-center gap-1.5", completed ? "text-ink-700" : "text-emerald-700")}>
        <span className={cn("size-2 rounded-full", completed ? "bg-ink-400" : "bg-emerald-600")} aria-hidden />
        {completed ? `Completed ${shortDate(completedOn, today)}` : "Active"}
      </span>,
    ],
    [
      "Progress",
      completed ? (
        `${term} months`
      ) : s.current ? (
        <span key="p" className="block">
          Month {s.current} of {term}
          <span className="ui-progress mt-1.5 block h-1.5 overflow-hidden rounded-full bg-ink-200/80" aria-hidden>
            <span
              className="block h-full rounded-full bg-brand-600"
              style={{ width: `${(s.current / term) * 100}%` }}
            />
          </span>
        </span>
      ) : (
        `Starts ${monthLabel(e.start_month, 0, "long")}`
      ),
    ],
    ["Dates", `${monthLabel(e.start_month, 0, "short")} – ${monthLabel(s.end, 0, "short")}`],
    ...(place ? [["Market", place] as [string, React.ReactNode]] : []),
    ["Code", order.code],
  ];
  const contract: [string, React.ReactNode][] = [
    ["Monthly", price(totals.monthly)],
    ...(totals.oneTime ? [["One time", price(totals.oneTime)] as [string, React.ReactNode]] : []),
    [
      "Sold by",
      <>
        {personName(lookups, e.created_by)} ·{" "}
        <Link to={`/admin/seo_projects/${e.id}`} className="font-semibold text-brand-700 hover:underline">
          {e.code}
        </Link>
      </>,
    ],
  ];
  contract.push([
    "Breakdown",
    <a
      key="b"
      href="#investment"
      onClick={(ev) => {
        ev.preventDefault();
        document.getElementById("investment")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }}
      className="font-semibold text-brand-700 hover:underline"
    >
      See investment
    </a>,
  ]);
  /** Months with a report, the late ones, and the one due next: newest first. */
  const reportMonths = months.filter(
    (m) => inMonth(m.month).length || (!completed && (m.state === "late" || m.month === s.next?.month)),
  );

  return (
    <div>
      <RecordHeader
        backTo="/admin/seo_projects/projects"
        backLabel="Projects"
        title={client}
        subtitle={e.domain || undefined}
        mode="view"
        extra={
          <>
            <RowMenu
              label="More for this project"
              actions={[
                { label: `View ${e.code}`, icon: FileSpreadsheet, run: () => navigate(`/admin/seo_projects/${e.id}`) },
                ...(canEdit
                  ? completed
                    ? [{ label: "Reopen project", icon: RotateCcw, run: reopen }]
                    : [{ label: "Mark completed", icon: CheckCircle2, run: () => void complete() }]
                  : []),
              ]}
            />
            {completed && canEdit ? (
              <Button disabled={busy} onClick={reopen}>
                <RotateCcw />
                Reopen
              </Button>
            ) : (
              <LinkButton to="messages/new">
                <Plus />
                New message
              </LinkButton>
            )}
          </>
        }
      />

      <div className="grid items-start gap-6 xl:grid-cols-[1fr_320px] xl:gap-8">
        <div className="min-w-0 space-y-8">
          {(late.length > 0 || completed) && (
            <div
              role="status"
              className={cn(
                "flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border px-4 py-3 text-sm",
                completed
                  ? "ui-strip-ok border-emerald-200 bg-emerald-50 text-emerald-900"
                  : "ui-strip-due border-amber-300 bg-amber-50 text-amber-900",
              )}
            >
              {completed ? <CheckCircle2 className="size-4 shrink-0" /> : <Clock className="size-4 shrink-0" />}
              <p className="min-w-0 flex-1 basis-56">
                {completed ? (
                  <>
                    <strong className="font-semibold">Completed {shortDate(completedOn, today)}.</strong> Messages and
                    reports stay here. Reopen it if the client renews.
                  </>
                ) : (
                  <>
                    <strong className="font-semibold">The {monthName(late[0].month)} report is late.</strong> It was due{" "}
                    {shortDate(late[0].due, today)}.
                  </>
                )}
              </p>
              {!completed && canWork && (
                <Button className="ui-gold-button" disabled={busy} onClick={() => openReport(late[0])}>
                  <Plus />
                  Add {monthName(late[0].month)} report
                </Button>
              )}
            </div>
          )}

          <section aria-labelledby="conv-h">
            <SectionHead id="conv-h" title="Conversations" count={messages} />
            <ThreadList orderId={id} onCount={setMessageCount} canStart={!completed} />
          </section>

          <section aria-labelledby="rep-h">
            <SectionHead
              id="rep-h"
              title="Monthly reports"
              count={`${s.months.filter((m) => inMonth(m.month).length).length} of ${term}`}
              action={
                canWork &&
                !completed && (
                  <button
                    type="button"
                    onClick={() => openReport()}
                    className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline"
                  >
                    <Plus className="size-4" />
                    Add report
                  </button>
                )
              }
            />
            <div className="ui-card overflow-hidden">
              {!reportMonths.length && !otherReports.length && (
                <p className="px-5 py-8 text-center text-sm text-ink-500">
                  The first report is for {monthLabel(e.start_month, 0, "long")}, due by{" "}
                  {shortDate(reportDue(e.start_month), today)}.
                </p>
              )}
              <ul className="divide-y divide-ink-100">
                {reportMonths.map((m) => {
                  const shared = inMonth(m.month);
                  const isLate = !shared.length && m.state === "late" && !completed;
                  return (
                    <li
                      key={m.month}
                      className={cn(
                        "flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5",
                        isLate && "bg-amber-50/70",
                      )}
                    >
                      <p className="min-w-0 flex-1 basis-full font-semibold text-ink-900 sm:basis-0">
                        {monthLabel(m.month, 0, "long")} report
                        {shared.length > 1 && (
                          <span className="ml-2 text-xs font-normal text-ink-500">{shared.length} links</span>
                        )}
                      </p>
                      {shared.length ? (
                        <>
                          <span className="mr-auto text-xs sm:mr-0 sm:text-right">
                            <span className="block font-semibold text-emerald-700">
                              Shared {shortDate(todayIn(me.timezone, new Date(shared[0].created_at)), today)}
                              {shared[0].shared_by_name && ` by ${shared[0].shared_by_name}`}
                            </span>
                            {hasClient && (
                              <Opened
                                views={views.filter((v) => v.report_id === shared[0].id)}
                                tz={me.timezone}
                                today={today}
                              />
                            )}
                          </span>
                          {shared.map((r) => (
                            <ReportActions key={r.id} r={r} canWork={canWork} onDelete={() => void removeReport(r)} />
                          ))}
                        </>
                      ) : (
                        <>
                          <span
                            className={cn(
                              "mr-auto text-xs font-semibold sm:mr-0",
                              isLate ? "text-amber-800" : "text-ink-500",
                            )}
                          >
                            {isLate ? `Late · was due ${shortDate(m.due, today)}` : `Due by ${shortDate(m.due, today)}`}
                          </span>
                          {canWork && (
                            <Button size="sm" variant={isLate ? "primary" : "outline"} onClick={() => openReport(m)}>
                              Add link
                            </Button>
                          )}
                        </>
                      )}
                    </li>
                  );
                })}
                {otherReports.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5">
                    <p className="min-w-0 flex-1 basis-full truncate font-semibold text-ink-900 sm:basis-0">{r.name}</p>
                    <span className="mr-auto text-xs text-ink-500 sm:mr-0">{when(r.report_date, "UTC")}</span>
                    <ReportActions r={r} canWork={canWork} onDelete={() => void removeReport(r)} />
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {showContract && (
            <section id="investment" aria-label="Investment" className="scroll-mt-24 space-y-5">
              <Investment items={e.seo_estimate_items} startMonth={e.start_month} costs={costs} />
            </section>
          )}
        </div>

        <aside className="ui-card p-5 xl:sticky xl:top-20" aria-label="Project details">
          <SideGroup title="Project" rows={facts} />
          {showContract && <SideGroup title="Contract" rows={contract} />}
          <section>
            <div className="mb-2 flex items-center justify-between gap-3">
              <h2 className="font-display text-sm font-bold text-ink-900">People</h2>
              {canWork && (
                <button
                  type="button"
                  onClick={() => setAdding(true)}
                  className="inline-flex items-center gap-1 rounded-lg text-sm font-semibold text-brand-700 hover:underline"
                >
                  <UserPlus className="size-4" />
                  Add member
                </button>
              )}
            </div>
            <ul>
              {members.map((m) => (
                <li key={m.id} className="group flex items-center gap-3 py-1.5">
                  <PersonAvatar id={m.profile_id} name={m.display_name || "?"} size="sm" />
                  <div className="min-w-0 flex-1 leading-tight">
                    <p className="truncate text-sm font-semibold text-ink-900">{m.display_name}</p>
                    <p className="truncate text-xs text-ink-500">{m.company}</p>
                  </div>
                  {canWork && (
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-8 opacity-60 group-hover:opacity-100 focus-visible:opacity-100"
                      aria-label={`Remove ${m.display_name}`}
                      onClick={() =>
                        void confirm({
                          title: `Remove ${m.display_name} from this project?`,
                          message:
                            m.kind === "client"
                              ? "They will no longer see this project in the portal."
                              : "They stop getting its messages.",
                          confirmLabel: "Remove",
                          tone: "danger",
                        }).then((ok) => ok && void run(() => api.removeMember(m.id), "Removed."))
                      }
                    >
                      <X />
                    </Button>
                  )}
                </li>
              ))}
              {!members.length && <li className="py-1.5 text-sm text-ink-500">Nobody added yet.</li>}
            </ul>
            <p className="mt-3 text-xs leading-relaxed text-ink-500">
              {client} sees conversations and reports, never prices or Webstix-only messages.
            </p>
          </section>
        </aside>
      </div>

      {report && (
        <Dialog
          title="Add monthly report"
          onClose={() => setReport(null)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setReport(null)}>
                Cancel
              </Button>
              <Button disabled={busy} onClick={() => void saveReport()}>
                Add report
              </Button>
            </>
          }
        >
          <FormField label="Month" htmlFor="rep-month">
            <Combobox
              id="rep-month"
              aria-label="Month"
              value={report.month}
              onChange={(v) =>
                v &&
                setReport({
                  ...report,
                  month: v,
                  name:
                    report.name === `${monthLabel(report.month, 0, "long")} SEO report`
                      ? `${monthLabel(v, 0, "long")} SEO report`
                      : report.name,
                })
              }
              options={(s.months.length ? s.months : [{ month: e.start_month, n: 1 }]).toReversed().map((m) => ({
                value: m.month,
                label: monthLabel(m.month, 0, "long"),
                hint: `Month ${m.n}${inMonth(m.month).length ? " · shared" : ""}`,
              }))}
            />
          </FormField>
          <FormField
            label="Name"
            htmlFor="rep-name"
            hint={report.tried && !report.name.trim() ? <FieldError>Give the report a name.</FieldError> : undefined}
          >
            <Input
              id="rep-name"
              value={report.name}
              onChange={(ev) => setReport({ ...report, name: ev.target.value })}
            />
          </FormField>
          <FormField
            label="Link"
            htmlFor="rep-url"
            hint={
              report.tried && !isLink(report.url) ? (
                <FieldError>Paste a link that starts with https://</FieldError>
              ) : (
                "The report in Looker Studio, Google Drive or similar. Check that the client can open it."
              )
            }
          >
            <Input
              id="rep-url"
              inputMode="url"
              placeholder="https://"
              value={report.url}
              onChange={(ev) => setReport({ ...report, url: ev.target.value })}
            />
          </FormField>
        </Dialog>
      )}

      {adding && (
        <Dialog
          title="Add a person"
          onClose={() => setAdding(false)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setAdding(false)}>
                Cancel
              </Button>
              <Button disabled={!person || busy} onClick={() => void addPerson()}>
                {person.startsWith("invite:") ? "Invite and add" : "Add to project"}
              </Button>
            </>
          }
        >
          <FormField
            label="Person"
            htmlFor="add-person"
            hint="Staff of either company, or one of the client's contacts."
          >
            <Combobox
              id="add-person"
              aria-label="Person"
              value={person}
              onChange={setPerson}
              placeholder={people.loading ? "Loading…" : "Choose a person"}
              options={[
                ...(people.data?.staff ?? [])
                  .filter((p) => !members.some((m) => m.profile_id === p.id))
                  .map((p) => ({ value: `staff:${p.id}`, label: p.display_name, hint: brandConfig(p.brand_id).name })),
                ...(people.data?.clients ?? [])
                  .filter((c) => !c.profile_id || !members.some((m) => m.profile_id === c.profile_id))
                  .filter((c) => c.profile_id || c.email)
                  .map((c) => ({
                    value: c.profile_id ? `client:${c.profile_id}` : `invite:${c.contact_id}`,
                    label: c.name || c.email || "Contact",
                    hint: c.profile_id
                      ? `${client}${c.invited ? " · invited" : ""}`
                      : `${client} · invite to the portal`,
                  })),
              ]}
            />
          </FormField>
        </Dialog>
      )}
    </div>
  );
}

/** Open a shared report, or delete its link. */
function ReportActions({ r, canWork, onDelete }: { r: Report; canWork: boolean; onDelete: () => void }) {
  return (
    <span className="flex items-center gap-1">
      <a
        href={r.url}
        target="_blank"
        rel="noreferrer"
        className="ui-open-report inline-flex h-8 items-center gap-1.5 rounded-lg border border-ink-200 bg-white px-3 text-sm font-semibold text-ink-800 hover:bg-ink-50"
      >
        Open report
        <ExternalLink className="size-3.5" />
      </a>
      {canWork && (
        <RowMenu
          label={`More for ${r.name}`}
          actions={[{ label: "Delete link", icon: Trash2, danger: true, run: onDelete }]}
        />
      )}
    </span>
  );
}

function FieldError({ children }: { children: React.ReactNode }) {
  return (
    <span role="alert" className="font-medium text-red-700">
      {children}
    </span>
  );
}

function SectionHead({
  id,
  title,
  count,
  action,
}: {
  id: string;
  title: string;
  count?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3 px-1">
      <h2 id={id} className="font-display text-base font-bold text-ink-900">
        {title}
        {count !== undefined && <span className="ml-2 font-semibold text-ink-400 tabular-nums">{count}</span>}
      </h2>
      {action}
    </div>
  );
}

/** A titled block of label/value rows in the side card, with a line under it. */
function SideGroup({ title, rows }: { title: string; rows: [string, React.ReactNode][] }) {
  return (
    <section className="mb-5 border-b border-ink-100 pb-5">
      <h2 className="mb-2 font-display text-sm font-bold text-ink-900">{title}</h2>
      <dl className="space-y-1 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="grid grid-cols-[6.5rem_1fr] gap-3 py-1">
            <dt className="text-ink-500">{k}</dt>
            <dd className="min-w-0 font-semibold text-ink-900 tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** "Opened by Dr. Kim Lee · Dec 4": the evidence that the client saw the report (staff only). */
function Opened({ views, tz, today }: { views: ReportView[]; tz: string; today: string }) {
  if (!views.length) return <span className="block text-ink-500">Not opened yet</span>;
  const first = views[0];
  return (
    <span className="block text-ink-600">
      Opened by {first.display_name || "the client"}
      {views.length > 1 && ` +${views.length - 1}`} · {shortDate(todayIn(tz, new Date(first.first_opened_at)), today)}
    </span>
  );
}
