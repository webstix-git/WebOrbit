import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { CheckCircle2, ChevronRight, FileSpreadsheet, Plus, RotateCcw, UserPlus, X } from "lucide-react";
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
import { FormField } from "@/components/ui/form-field";
import { useConfirm } from "@/components/ui/confirm";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { api } from "../api";
import { ThreadList } from "../components/messages/thread-list";
import { RowMenu } from "../components/row-menu";
import { messagesApi } from "../messages-api";
import { loadLookups, personName, placeOf, totalsOf } from "../data";
import { monthLabel, price } from "../lib/pricing";
import { schedule, shortDate, termOf, todayIn } from "../lib/project";

/**
 * One SEO project (table seo_orders): its messages, the project and investment cards, and the people on it. Both
 * companies work here; the client's people see messages that are not private. Reports are added from a message.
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
    const [e, orgs, members, reports, threads] = await Promise.all([
      api.estimate(order.estimate_id),
      api.orgsByIds(order.organization_id ? [order.organization_id] : []),
      api.members(id),
      api.reportDates([id]),
      api.lastMessages([id]),
    ]);
    return { order, lookups, e, org: orgs[0] ?? null, members, reports, threads };
  }, [id]);
  const [messageCount, setMessageCount] = useState<number | undefined>();
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [person, setPerson] = useState<string[]>([]);
  const people = useQuery(
    async () =>
      adding
        ? { staff: await api.peopleOptions(id), clients: await messagesApi.clientOptions(id) }
        : { staff: [], clients: [] },
    [adding, id],
  );

  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <PageSpinner />;
  const { order, lookups, e, org, members, reports, threads } = q.data;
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
  const messages = messageCount ?? threads.length;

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
    const picked = person;
    const invites = picked.filter((v) => v.startsWith("invite:")).length;
    const ok = await run(
      async () => {
        for (const v of picked) {
          const [kind, value] = v.split(":");
          if (kind === "invite") await messagesApi.inviteClient(id, value);
          else await api.addMember(id, value);
        }
      },
      invites
        ? `Added. ${invites === 1 ? "The new contact gets" : `${invites} new contacts get`} an email to set a password.`
        : picked.length === 1
          ? "Added."
          : `${picked.length} people added.`,
    );
    if (ok) {
      setPerson([]);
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

      <div className="mb-6 border-b border-ink-200">
        <span className="-mb-px inline-block border-b-[3px] border-brand-600 px-4 py-2.5 text-sm font-bold text-ink-900">
          Messages
        </span>
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-[1fr_320px] xl:gap-8">
        <div className="min-w-0 space-y-8">
          {completed && (
            <div
              role="status"
              className="ui-strip-ok flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
            >
              <CheckCircle2 className="size-4 shrink-0" />
              <p className="min-w-0 flex-1">
                <strong className="font-semibold">Completed {shortDate(completedOn, today)}.</strong> Messages stay
                here. Reopen it if the client renews.
              </p>
            </div>
          )}

          <section aria-labelledby="conv-h">
            <SectionHead id="conv-h" title="Messages" count={messages} />
            <ThreadList orderId={id} onCount={setMessageCount} canStart={!completed} />
          </section>

          <div className={cn("grid items-stretch gap-5", showContract && "md:grid-cols-2")}>
            <section className="ui-card p-5" aria-label="Project">
              <SideGroup title="Project" rows={facts} last />
            </section>
            {showContract && (
              <section className="ui-card flex flex-col p-5" aria-label="Investment">
                <div className="mb-2 flex items-center justify-between gap-3">
                  <h2 className="font-display text-sm font-bold text-ink-900">Investment</h2>
                  <Link
                    to="investment"
                    className="inline-flex items-center gap-0.5 text-sm font-semibold text-brand-700 hover:underline"
                  >
                    See details
                    <ChevronRight className="size-4" />
                  </Link>
                </div>
                <p className="mt-1 text-xs text-ink-500">Monthly</p>
                <p className="font-display text-3xl font-extrabold tracking-tight text-ink-900 tabular-nums">
                  {price(totals.monthly)}
                </p>
                <p className="mt-1 text-sm text-ink-600">
                  {totals.oneTime ? `+ ${price(totals.oneTime)} one time · ` : ""}
                  {e.seo_estimate_items.length} product{e.seo_estimate_items.length === 1 ? "" : "s"} · {term} months
                </p>
                <dl className="mt-auto pt-4 text-sm">
                  <div className="grid grid-cols-[6.5rem_1fr] gap-3 border-t border-ink-100 py-2">
                    <dt className="text-ink-500">Sold by</dt>
                    <dd className="font-semibold text-ink-900">
                      {personName(lookups, e.created_by)} ·{" "}
                      <Link to={`/admin/seo_projects/${e.id}`} className="text-brand-700 hover:underline">
                        {e.code}
                      </Link>
                    </dd>
                  </div>
                </dl>
              </section>
            )}
          </div>
        </div>

        <aside className={cn("ui-card p-5 xl:sticky xl:top-20", !completed && "xl:mt-9")} aria-label="People">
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
              {client} sees messages and reports, never prices or Webstix-only messages.
            </p>
          </section>
        </aside>
      </div>

      {adding && (
        <Dialog
          title="Add people"
          onClose={() => setAdding(false)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setAdding(false)}>
                Cancel
              </Button>
              <Button disabled={!person.length || busy} onClick={() => void addPerson()}>
                {person.length > 1 ? `Add ${person.length} people` : "Add to project"}
              </Button>
            </>
          }
        >
          <FormField
            label="People"
            htmlFor="add-person"
            hint="Pick as many as you like: staff of either company, or the client's contacts."
          >
            <Combobox
              multiple
              id="add-person"
              aria-label="People"
              value={person}
              onChange={setPerson}
              placeholder={people.loading ? "Loading…" : "Choose people"}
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
function SideGroup({ title, rows, last }: { title: string; rows: [string, React.ReactNode][]; last?: boolean }) {
  return (
    <section className={last ? undefined : "mb-5 border-b border-ink-100 pb-5"}>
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
