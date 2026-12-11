import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  FileBarChart,
  FileSpreadsheet,
  Info,
  Plus,
  RotateCcw,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import { useMe } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { can } from "@/platform/permissions/can";
import { brandConfig } from "@/platform/brand/brand";
import { RecordHeader } from "@/platform/layout/detail-page";
import { ErrorNote, PageSpinner } from "@/platform/layout/states";
import { Badge } from "@/components/ui/badge";
import { Button, LinkButton } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import { Tabs, useTabParam } from "@/components/ui/tabs";
import { useConfirm } from "@/components/ui/confirm";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { api, type Report } from "../api";
import { Investment } from "../components/investment";
import { byCompany, PersonRow } from "../components/messages/parts";
import { ThreadList } from "../components/messages/thread-list";
import { RowMenu } from "../components/row-menu";
import { messagesApi } from "../messages-api";
import { canSeeCost, loadLookups, personName, placeOf, totalsOf, when } from "../data";
import { ago } from "../lib/flow";
import { monthLabel, price } from "../lib/pricing";
import { monthName, reportDue, schedule, shortDate, termOf, todayIn, type ReportMonth } from "../lib/project";

const TABS = ["messages", "reports", "investment"] as const;
const WEBSTIX = "Webstix";
const MIDWEST = "Midwest Family Support";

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
  const [tab, setTab] = useTabParam(TABS);
  const showCost = canSeeCost(me);
  const [now] = useState(() => new Date());
  const today = todayIn(me.timezone, now);
  const q = useQuery(async () => {
    const [order, lookups] = await Promise.all([api.order(id), loadLookups()]);
    const [e, orgs, members, reports, threads] = await Promise.all([
      api.estimate(order.estimate_id),
      api.orgsByIds(order.organization_id ? [order.organization_id] : []),
      api.members(id),
      api.reports(id),
      api.lastMessages([id]),
    ]);
    const costs = showCost ? await api.itemCosts(e.seo_estimate_items.map((i) => i.id)) : null;
    return { order, lookups, e, org: orgs[0] ?? null, members, reports, threads, costs };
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
  const { order, lookups, e, org, members, reports, threads, costs } = q.data;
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
  const lastMessage = threads
    .map((t) => t.last_activity_at)
    .toSorted()
    .at(-1);
  const messages = messageCount ?? threads.length;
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

  const progress = completed ? (
    <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-800">
      <CheckCircle2 className="size-4" />
      Completed
    </span>
  ) : s.current ? (
    <span className="block w-36">
      <span className="text-sm font-semibold text-ink-900 tabular-nums">
        Month {s.current} of {term}
      </span>
      <span className="ui-progress mt-1.5 block h-1.5 overflow-hidden rounded-full bg-ink-200/70" aria-hidden="true">
        <span className="block h-full rounded-full bg-brand-600" style={{ width: `${(s.current / term) * 100}%` }} />
      </span>
    </span>
  ) : (
    <span className="text-sm font-semibold text-ink-900">Starts {monthLabel(e.start_month, 0, "long")}</span>
  );

  return (
    <div>
      <RecordHeader
        backTo="/admin/seo_projects/projects"
        backLabel="Projects"
        eyebrow={
          <>
            <Badge tone={completed ? "neutral" : "green"}>{completed ? "Completed" : "Active"}</Badge>
            <span>
              {order.code}
              {place ? ` · ${place}` : ` · ${brandConfig(order.brand_id).name}`}
            </span>
          </>
        }
        title={client}
        subtitle={e.domain || undefined}
        mode="view"
        extra={
          <>
            <RowMenu
              label="More for this project"
              actions={[
                { label: `View ${e.code}`, icon: FileSpreadsheet, run: () => navigate(`/admin/seo_projects/${e.id}`) },
                { label: "Monthly reports", icon: FileBarChart, run: () => setTab("reports") },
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

      <div
        className={cn(
          "ui-strip mb-5 flex flex-wrap items-center gap-x-5 gap-y-3 rounded-2xl border px-4 py-3 sm:px-5",
          completed
            ? "ui-strip-ok border-emerald-200 bg-emerald-50"
            : late.length
              ? "ui-strip-due border-amber-300 bg-amber-50"
              : "ui-card",
        )}
      >
        <div className="sm:border-r sm:border-ink-200 sm:pr-5">{progress}</div>
        <p className="min-w-0 flex-1 basis-60 text-sm text-ink-700">
          {completed ? (
            <>
              <strong className="font-semibold text-ink-900">Completed {shortDate(completedOn, today)}.</strong>{" "}
              Messages and reports stay here. Reopen it if the client renews.
            </>
          ) : late.length ? (
            <>
              <strong className="font-semibold text-ink-900">The {monthName(late[0].month)} report is late.</strong> It
              was due {shortDate(late[0].due, today)}. Add the link so {client} sees their results.
            </>
          ) : !messages ? (
            <>
              <strong className="font-semibold text-ink-900">Next: post a kickoff message.</strong> Say hello, and what
              happens in the first month.
            </>
          ) : s.next ? (
            <>
              <strong className="font-semibold text-ink-900">Next: the {monthName(s.next.month)} report</strong>, due by{" "}
              {shortDate(s.next.due, today)}.
            </>
          ) : s.current ? (
            <>
              <strong className="font-semibold text-ink-900">All reports are in.</strong>
              {lastMessage ? ` Last message ${ago(lastMessage, now.getTime())}.` : ""}
            </>
          ) : (
            <>
              <strong className="font-semibold text-ink-900">
                Work starts {monthLabel(e.start_month, 0, "long")}.
              </strong>{" "}
              The first report is due by {shortDate(reportDue(e.start_month), today)}.
            </>
          )}
        </p>
        {!completed && canWork && late.length > 0 && (
          <Button
            className="ui-gold-button bg-amber-500 text-amber-950 hover:bg-amber-400"
            disabled={busy}
            onClick={() => openReport(late[0])}
          >
            <Plus />
            Add {monthName(late[0].month)} report
          </Button>
        )}
        {!completed && !late.length && !messages && (
          <LinkButton variant="outline" to="messages/new">
            Write kickoff
          </LinkButton>
        )}
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-[1fr_340px]">
        <div className="min-w-0">
          <Tabs
            items={[
              { value: "messages", label: "Messages", count: messages },
              {
                value: "reports",
                label: (
                  <>
                    Reports
                    {late.length > 0 && (
                      <span className="size-2 rounded-full bg-amber-500" aria-label={`${late.length} late`} />
                    )}
                  </>
                ),
                count: reports.length,
              },
              { value: "investment", label: "Investment" },
            ]}
            value={tab}
            onChange={setTab}
          />

          {tab === "messages" && <ThreadList orderId={id} onCount={setMessageCount} hideNew={!completed} />}

          {tab === "reports" && (
            <section className="ui-card">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-100 px-5 py-3">
                <p className="text-sm text-ink-600">
                  One report a month, due by the 5th of the next month. {client} sees them in the portal.
                </p>
                {canWork && (
                  <Button size="sm" variant="outline" onClick={() => openReport()}>
                    <Plus />
                    Add report
                  </Button>
                )}
              </div>
              {!months.length && !otherReports.length && (
                <p className="px-5 py-10 text-center text-sm text-ink-500">
                  The first report is for {monthLabel(e.start_month, 0, "long")}.
                </p>
              )}
              <ul className="divide-y divide-ink-100">
                {months.map((m) => {
                  const shared = inMonth(m.month);
                  const isLate = m.state === "late" && !completed;
                  return (
                    <li
                      key={m.month}
                      className={cn(
                        "flex flex-wrap items-center gap-3 px-5 py-3.5",
                        isLate && "ui-late-row bg-amber-50/70",
                      )}
                    >
                      <span
                        className={cn(
                          "grid size-9 shrink-0 place-items-center rounded-xl",
                          shared.length
                            ? "bg-emerald-50 text-emerald-700"
                            : isLate
                              ? "bg-amber-200 text-amber-900"
                              : "bg-ink-100 text-ink-500",
                        )}
                      >
                        {shared.length ? <CheckCircle2 className="size-4" /> : <CalendarClock className="size-4" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-ink-900">
                          {monthLabel(m.month, 0, "long")}
                          <span className="ml-2 text-xs font-normal text-ink-500">Month {m.n}</span>
                        </p>
                        {shared.length ? (
                          shared.map((r) => (
                            <p key={r.id} className="truncate text-sm text-ink-600">
                              {r.name}
                            </p>
                          ))
                        ) : (
                          <p className={cn("text-sm", isLate ? "font-semibold text-amber-800" : "text-ink-600")}>
                            {isLate
                              ? `Late. It was due ${shortDate(m.due, today)}`
                              : `Due by ${shortDate(m.due, today)}`}
                          </p>
                        )}
                      </div>
                      {shared.length ? (
                        <div className="flex items-center gap-1">
                          {shared.map((r) => (
                            <ReportActions key={r.id} r={r} canWork={canWork} onDelete={() => void removeReport(r)} />
                          ))}
                        </div>
                      ) : (
                        canWork &&
                        !completed && (
                          <Button size="sm" variant={isLate ? "primary" : "outline"} onClick={() => openReport(m)}>
                            Add link
                          </Button>
                        )
                      )}
                    </li>
                  );
                })}
                {otherReports.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                    <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
                      <FileBarChart className="size-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-ink-900">{r.name}</p>
                      <p className="text-sm text-ink-600">{when(r.report_date, "UTC")}</p>
                    </div>
                    <ReportActions r={r} canWork={canWork} onDelete={() => void removeReport(r)} />
                  </li>
                ))}
              </ul>
            </section>
          )}

          {tab === "investment" && <Investment items={e.seo_estimate_items} startMonth={e.start_month} costs={costs} />}
        </div>

        <div className="space-y-5 xl:sticky xl:top-20">
          <section className="ui-card p-5" aria-label="Project">
            <h2 className="mb-3 font-display text-lg font-bold text-ink-900">Project</h2>
            <dl className="divide-y divide-ink-100 text-sm">
              {(
                [
                  ["Started", when(e.approved_at ?? order.created_at, me.timezone)],
                  ["Work starts", monthLabel(e.start_month, 0, "long")],
                  ["Contract", `${term} month${term === 1 ? "" : "s"}`],
                  ["Ends", monthLabel(s.end, 0, "long")],
                  ["Per month", `${price(totals.monthly)}/mo`],
                  ...(totals.oneTime ? [["One time", price(totals.oneTime)]] : []),
                  [
                    "Sold by",
                    <>
                      {personName(lookups, e.created_by)} ·{" "}
                      <Link to={`/admin/seo_projects/${e.id}`} className="font-semibold text-brand-700 hover:underline">
                        {e.code}
                      </Link>
                    </>,
                  ],
                ] as [string, React.ReactNode][]
              ).map(([k, v]) => (
                <div key={k} className="flex items-baseline justify-between gap-3 py-2 first:pt-0 last:pb-0">
                  <dt className="text-ink-500">{k}</dt>
                  <dd className="text-right font-medium text-ink-900 tabular-nums">{v}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="ui-card" aria-label="People">
            <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-2">
              <h2 className="font-display text-lg font-bold text-ink-900">People</h2>
              {canWork && (
                <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
                  <UserPlus />
                  Add
                </Button>
              )}
            </div>
            <div className="divide-y divide-ink-100">
              {byCompany(members, [WEBSTIX, MIDWEST]).map(([company, rows]) => (
                <section key={company} className="py-2">
                  <p className="px-5 pt-1 pb-1 text-xs font-semibold text-ink-500">{company}</p>
                  <ul>
                    {rows.map((m) => (
                      <li
                        key={m.id}
                        className="flex items-center justify-between gap-2 px-5 py-1.5 text-sm text-ink-800"
                      >
                        <PersonRow id={m.profile_id} name={m.display_name} />
                        {canWork && (
                          <Button
                            size="icon"
                            variant="ghost"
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
                  </ul>
                </section>
              ))}
              {!members.length && <p className="px-5 py-3 text-sm text-ink-500">Nobody added yet.</p>}
            </div>
            <p className="flex gap-2 border-t border-ink-100 px-5 py-3 text-xs text-ink-500">
              <Info className="mt-px size-3.5 shrink-0" />
              {client}&rsquo;s people see the messages and the reports. Never prices or private messages.
            </p>
          </section>
        </div>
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
