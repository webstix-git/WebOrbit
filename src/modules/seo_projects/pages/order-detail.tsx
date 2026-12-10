import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ExternalLink, FileSpreadsheet, Send, Trash2, UserPlus, X } from "lucide-react";
import { useMe } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { can } from "@/platform/permissions/can";
import { brandConfig } from "@/platform/brand/brand";
import { RecordHeader, ViewFields } from "@/platform/layout/detail-page";
import { ErrorNote, PageSpinner } from "@/platform/layout/states";
import { Badge } from "@/components/ui/badge";
import { Button, LinkButton } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Combobox } from "@/components/ui/combobox";
import { Input, Segmented, Textarea } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import { Tabs, useTabParam } from "@/components/ui/tabs";
import { useConfirm } from "@/components/ui/confirm";
import { useToast } from "@/components/ui/toast";
import { formatDate } from "@/lib/utils";
import { api, type Message, type OrderStatus, type Report } from "../api";
import { Investment } from "../components/investment";
import { canSeeCost, loadLookups, placeOf, totalsOf, when } from "../data";
import { money, monthLabel } from "../lib/pricing";

const TABS = ["messages", "reports", "investment"] as const;

/** Group rows by month ("December 2026"), newest month first for reports, oldest first for messages. */
function byMonth<T>(rows: T[], dateOf: (r: T) => string, timezone?: string) {
  const groups = new Map<string, T[]>();
  for (const r of rows) {
    const d = dateOf(r);
    const label = (d.length === 10 ? new Date(`${d}T00:00:00`) : new Date(d)).toLocaleDateString("en-US", {
      month: "long",
      year: "numeric",
      ...(d.length === 10 ? {} : { timeZone: timezone || undefined }),
    });
    groups.set(label, [...(groups.get(label) ?? []), r]);
  }
  return [...groups.entries()];
}

/**
 * An SEO order (the project). Both companies work here: Midwest staff on midwestportal.com and WebStix staff on
 * crm.webstix.com see the same messages, live.
 */
export default function OrderDetail() {
  const { id = "" } = useParams();
  const me = useMe();
  const toast = useToast();
  const confirm = useConfirm();
  const [tab, setTab] = useTabParam(TABS);
  const showCost = canSeeCost(me);
  const q = useQuery(async () => {
    const [order, lookups] = await Promise.all([api.order(id), loadLookups()]);
    const [e, orgs, members, reports] = await Promise.all([
      api.estimate(order.estimate_id),
      api.orgsByIds(order.organization_id ? [order.organization_id] : []),
      api.members(id),
      api.reports(id),
    ]);
    const costs = showCost ? await api.itemCosts(e.seo_estimate_items.map((i) => i.id)) : null;
    return { order, lookups, e, org: orgs[0] ?? null, members, reports, costs };
  }, [id]);
  const msgs = useQuery(() => api.messages(id), [id]);
  const messages = msgs.data ?? [];
  const reloadMessages = msgs.reload;
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [person, setPerson] = useState("");
  const [report, setReport] = useState(() => ({
    name: "",
    report_date: new Date().toISOString().slice(0, 10),
    url: "",
  }));
  const people = useQuery(() => (adding ? api.peopleOptions(id) : Promise.resolve([])), [adding, id]);

  useEffect(() => api.watchMessages(id, () => void reloadMessages()), [id, reloadMessages]);

  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <PageSpinner />;
  const { order, lookups, e, org, members, reports, costs } = q.data;
  const canWork = can(me, "seo_projects.edit") || members.some((m) => m.profile_id === me.id);
  const client = org?.name ?? e.name;
  const totals = totalsOf(e);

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

  async function send() {
    const body = text.trim();
    if (!body) return;
    setBusy(true);
    try {
      await api.postMessage(id, body);
      setText("");
      await reloadMessages();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function removeMessage(m: Message) {
    if (!(await confirm({ title: "Delete this message?", confirmLabel: "Delete", tone: "danger" }))) return;
    try {
      await api.deleteMessage(m.id);
      await reloadMessages();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  }

  async function addReport() {
    if (!report.name.trim() || !/^https?:\/\//i.test(report.url.trim()))
      return toast.error("Give the report a name and a link starting with https://");
    const ok = await run(
      () => api.addReport(id, { ...report, name: report.name.trim(), url: report.url.trim() }),
      "Report link added.",
    );
    if (ok) setReport({ ...report, name: "", url: "" });
  }

  async function removeReport(r: Report) {
    if (await confirm({ title: `Delete "${r.name}"?`, confirmLabel: "Delete", tone: "danger" }))
      void run(() => api.deleteReport(r.id), "Report link deleted.");
  }

  async function setStatus(status: OrderStatus) {
    if (status !== order.status)
      void run(() => api.setOrderStatus(order.id, status), status === "completed" ? "Marked completed." : "Reopened.");
  }

  return (
    <div>
      <RecordHeader
        backTo="/admin/seo_projects/orders"
        backLabel="Orders"
        title={client}
        subtitle={`${order.code} · ${placeOf(lookups, order.brand_id, order.market_id)} · ${brandConfig(order.brand_id).name}`}
        badges={
          <Badge tone={order.status === "active" ? "green" : "neutral"}>
            {order.status === "active" ? "Active" : "Completed"}
          </Badge>
        }
        mode="view"
        extra={
          <LinkButton variant="outline" to={`/admin/seo_projects/${e.id}`}>
            <FileSpreadsheet />
            {e.code}
          </LinkButton>
        }
      />
      <div className="grid items-start gap-5 xl:grid-cols-[1fr_340px]">
        <div className="min-w-0">
          <Tabs
            items={[
              { value: "messages", label: "Messages", count: messages.length },
              { value: "reports", label: "Reports", count: reports.length },
              { value: "investment", label: "Investment" },
            ]}
            value={tab}
            onChange={setTab}
          />

          {tab === "messages" && (
            <Card>
              <div className="space-y-6 p-5">
                {!messages.length && (
                  <p className="text-sm text-ink-500">No messages yet. Replies show here for both teams.</p>
                )}
                {byMonth(messages, (m) => m.created_at, me.timezone).map(([month, rows]) => (
                  <section key={month}>
                    <h3 className="mb-3 text-xs font-semibold tracking-wide text-ink-500 uppercase">{month}</h3>
                    <ul className="space-y-3">
                      {rows.map((m) => (
                        <li key={m.id} className="group rounded-xl border border-ink-100 bg-ink-50/60 p-3">
                          <div className="flex items-baseline justify-between gap-2">
                            <p className="text-sm font-semibold text-ink-900">{m.author_name}</p>
                            <div className="flex items-center gap-1">
                              <span className="text-xs text-ink-500">{when(m.created_at, me.timezone, true)}</span>
                              {m.author_id === me.id && (
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  aria-label="Delete message"
                                  onClick={() => void removeMessage(m)}
                                >
                                  <Trash2 />
                                </Button>
                              )}
                            </div>
                          </div>
                          <p className="mt-1 text-sm whitespace-pre-line text-ink-800">{m.body}</p>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
              {canWork && (
                <div className="flex flex-col gap-2 border-t border-ink-100 p-4 sm:flex-row sm:items-end">
                  <Textarea
                    aria-label="Message"
                    placeholder="Write a message to the team"
                    value={text}
                    onChange={(ev) => setText(ev.target.value)}
                    onKeyDown={(ev) => {
                      if (ev.key === "Enter" && (ev.metaKey || ev.ctrlKey)) void send();
                    }}
                    className="min-h-20 flex-1"
                  />
                  <Button disabled={busy || !text.trim()} onClick={() => void send()}>
                    <Send />
                    Send
                  </Button>
                </div>
              )}
            </Card>
          )}

          {tab === "reports" && (
            <Card>
              {canWork && (
                <div className="grid gap-3 border-b border-ink-100 p-4 sm:grid-cols-[1fr_160px_1fr_auto] sm:items-end">
                  <FormField label="Report name" htmlFor="rep-name">
                    <Input
                      id="rep-name"
                      value={report.name}
                      onChange={(ev) => setReport({ ...report, name: ev.target.value })}
                    />
                  </FormField>
                  <FormField label="Date" htmlFor="rep-date">
                    <Input
                      id="rep-date"
                      type="date"
                      value={report.report_date}
                      onChange={(ev) => ev.target.value && setReport({ ...report, report_date: ev.target.value })}
                    />
                  </FormField>
                  <FormField label="Link" htmlFor="rep-url">
                    <Input
                      id="rep-url"
                      placeholder="https://"
                      value={report.url}
                      onChange={(ev) => setReport({ ...report, url: ev.target.value })}
                    />
                  </FormField>
                  <Button disabled={busy} onClick={() => void addReport()}>
                    Add report
                  </Button>
                </div>
              )}
              <div className="space-y-5 p-5">
                {!reports.length && <p className="text-sm text-ink-500">No report links yet.</p>}
                {byMonth(reports, (r) => r.report_date).map(([month, rows]) => (
                  <section key={month}>
                    <h3 className="mb-2 text-xs font-semibold tracking-wide text-ink-500 uppercase">{month}</h3>
                    <ul className="divide-y divide-ink-100 rounded-xl border border-ink-100">
                      {rows.map((r) => (
                        <li key={r.id} className="flex items-center justify-between gap-3 px-3 py-2">
                          <a
                            href={r.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex min-w-0 items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline"
                          >
                            <span className="truncate">{r.name}</span>
                            <ExternalLink className="size-3.5 shrink-0" />
                          </a>
                          <div className="flex shrink-0 items-center gap-1">
                            <span className="text-xs text-ink-500">{formatDate(r.report_date)}</span>
                            {canWork && (
                              <Button
                                size="icon"
                                variant="ghost"
                                aria-label={`Delete ${r.name}`}
                                onClick={() => void removeReport(r)}
                              >
                                <Trash2 />
                              </Button>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            </Card>
          )}

          {tab === "investment" && <Investment items={e.seo_estimate_items} startMonth={e.start_month} costs={costs} />}
        </div>

        <div className="space-y-5 xl:sticky xl:top-20">
          <Card>
            <CardHeader title="Order" />
            <div className="space-y-4 p-5">
              <ViewFields
                className="sm:grid-cols-1"
                items={[
                  { label: "Client", value: client },
                  { label: "Start", value: monthLabel(e.start_month, 0, "long") },
                  { label: "Per month", value: money(totals.monthly) },
                  { label: "One-time", value: money(totals.oneTime), hidden: !totals.oneTime },
                  { label: "Ordered", value: when(order.created_at, me.timezone) },
                ]}
              />
              {can(me, "seo_projects.edit") && (
                <Segmented
                  value={order.status}
                  onChange={(v) => void setStatus(v)}
                  options={[
                    { value: "active", label: "Active" },
                    { value: "completed", label: "Completed" },
                  ]}
                />
              )}
            </div>
          </Card>
          <Card>
            <CardHeader
              title="People"
              description="Staff of either company working on this order."
              action={
                canWork &&
                !adding && (
                  <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
                    <UserPlus />
                    Add person
                  </Button>
                )
              }
            />
            {adding && (
              <div className="flex gap-2 border-b border-ink-100 p-3">
                <Combobox
                  aria-label="Person"
                  className="flex-1"
                  value={person}
                  onChange={setPerson}
                  placeholder={people.loading ? "Loading…" : "Choose a person"}
                  options={(people.data ?? [])
                    .filter((p) => !members.some((m) => m.profile_id === p.id))
                    .map((p) => ({ value: p.id, label: p.display_name, hint: brandConfig(p.brand_id).name }))}
                />
                <Button
                  disabled={!person || busy}
                  onClick={() =>
                    void run(() => api.addMember(id, person), "Added.").then((ok) => {
                      if (ok) {
                        setPerson("");
                        setAdding(false);
                      }
                    })
                  }
                >
                  Add to order
                </Button>
                <Button size="icon" variant="ghost" aria-label="Cancel" onClick={() => setAdding(false)}>
                  <X />
                </Button>
              </div>
            )}
            <ul className="divide-y divide-ink-100">
              {members.map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-2 px-5 py-2.5 text-sm text-ink-800">
                  {m.display_name}
                  {canWork && (
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Remove ${m.display_name}`}
                      onClick={() =>
                        void confirm({
                          title: `Remove ${m.display_name} from this order?`,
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
              {!members.length && <li className="px-5 py-3 text-sm text-ink-500">Nobody added yet.</li>}
            </ul>
          </Card>
          <p className="px-1 text-xs text-ink-500">
            Messages appear live for everyone on this order. Email notifications come with the email service.{" "}
            <Link to="/admin/seo_projects/orders" className="underline">
              All orders
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
