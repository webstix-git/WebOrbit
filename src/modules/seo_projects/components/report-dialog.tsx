import { useState } from "react";
import { FileText, X } from "lucide-react";
import { useMe } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import { api } from "../api";
import { monthLabel } from "../lib/pricing";
import { schedule, termOf, todayIn } from "../lib/project";

export const isReportLink = (s: string) => /^https:\/\/[^\s.]+\.[^\s]+$/i.test(s.trim());

/** A monthly report on its way to a project: month (the first day), name and link. */
export interface NewReport {
  month: string;
  name: string;
  url: string;
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The report as a line in a message: the client reads the message and opens the report from it. */
export const reportHtml = (r: NewReport) =>
  `<p>📄 <a href="${escapeHtml(r.url.trim())}" target="_blank" rel="noreferrer">${escapeHtml(r.name.trim())}</a></p>`;

/** Saves a report to a project (shared with its client in the portal). */
export const saveReport = (orderId: string, r: NewReport) =>
  api.addReport(orderId, { name: r.name.trim(), report_date: r.month.slice(0, 10), url: r.url.trim() });

/**
 * The "Add monthly report" window: month, name and link. Used in the message composers and in SEO Reports; the
 * caller decides what to do with the report (`onSave`).
 */
export function ReportDialog({
  orderId,
  month,
  busy,
  onSave,
  onClose,
}: {
  orderId: string;
  /** Month to start on (first day); the next one due when left out. */
  month?: string;
  busy?: boolean;
  onSave: (r: NewReport) => void | Promise<void>;
  onClose: () => void;
}) {
  const me = useMe();
  const q = useQuery(async () => {
    const order = await api.order(orderId);
    const [e, reports] = await Promise.all([api.estimate(order.estimate_id), api.reportDates([orderId])]);
    const s = schedule({
      start: e.start_month,
      term: termOf(e.seo_estimate_items),
      today: todayIn(me.timezone),
      reportDates: reports.map((r) => r.report_date),
      completedOn: order.status === "completed" ? order.updated_at.slice(0, 10) : null,
    });
    return { start: e.start_month, s };
  }, [orderId]);
  const [r, setR] = useState<(NewReport & { tried: boolean }) | null>(null);
  const data = q.data;
  const cur =
    r ??
    (data
      ? (() => {
          const m = month ?? data.s.next?.month ?? data.s.months.at(-1)?.month ?? data.start;
          return { month: m, name: `${monthLabel(m, 0, "long")} SEO report`, url: "", tried: false };
        })()
      : null);

  function submit() {
    if (!cur) return;
    if (!cur.name.trim() || !isReportLink(cur.url)) return setR({ ...cur, tried: true });
    void onSave({ month: cur.month, name: cur.name, url: cur.url });
  }

  return (
    <Dialog
      title="Add monthly report"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy || !cur} onClick={submit}>
            Add report
          </Button>
        </>
      }
    >
      {!cur ? (
        <p className="text-sm text-ink-500">{q.error ? "Could not load this project." : "Loading…"}</p>
      ) : (
        <>
          <FormField label="Month" htmlFor="rep-month">
            <Combobox
              id="rep-month"
              aria-label="Month"
              value={cur.month}
              onChange={(v) =>
                v &&
                setR({
                  ...cur,
                  month: v,
                  name:
                    cur.name === `${monthLabel(cur.month, 0, "long")} SEO report`
                      ? `${monthLabel(v, 0, "long")} SEO report`
                      : cur.name,
                })
              }
              options={(data!.s.months.length ? data!.s.months : [{ month: data!.start, n: 1, state: "due" as const }])
                .toReversed()
                .map((m) => ({
                  value: m.month,
                  label: monthLabel(m.month, 0, "long"),
                  hint: `Month ${m.n}${m.state === "shared" ? " · shared" : ""}`,
                }))}
            />
          </FormField>
          <FormField
            label="Name"
            htmlFor="rep-name"
            hint={cur.tried && !cur.name.trim() ? <Err>Give the report a name.</Err> : undefined}
          >
            <Input id="rep-name" value={cur.name} onChange={(ev) => setR({ ...cur, name: ev.target.value })} />
          </FormField>
          <FormField
            label="Link"
            htmlFor="rep-url"
            hint={
              cur.tried && !isReportLink(cur.url) ? (
                <Err>Paste a link that starts with https://</Err>
              ) : (
                "The report in Looker Studio, Google Drive or similar. Check that the client can open it."
              )
            }
          >
            <Input
              id="rep-url"
              inputMode="url"
              placeholder="https://"
              value={cur.url}
              onChange={(ev) => setR({ ...cur, url: ev.target.value })}
            />
          </FormField>
        </>
      )}
    </Dialog>
  );
}

function Err({ children }: { children: React.ReactNode }) {
  return (
    <span role="alert" className="font-medium text-red-700">
      {children}
    </span>
  );
}

/**
 * "Add report" in a composer, next to "Attach files": opens the report window and keeps the reports it collects
 * until the message is posted. Staff only.
 */
export function ReportPicker({
  orderId,
  reports,
  onChange,
}: {
  orderId: string;
  reports: NewReport[];
  onChange: (r: NewReport[]) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-2">
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <FileText />
        Add report
      </Button>
      {reports.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {reports.map((r, i) => (
            <li
              key={`${r.month}-${i}`}
              className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-brand-200 bg-brand-50 py-1 pr-1 pl-2.5 text-sm text-brand-800"
            >
              <FileText className="size-3.5 shrink-0" />
              <span className="truncate">{r.name}</span>
              <Button
                size="icon"
                variant="ghost"
                className="size-6"
                aria-label={`Remove ${r.name}`}
                onClick={() => onChange(reports.filter((_, j) => j !== i))}
              >
                <X />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {open && (
        <ReportDialog
          orderId={orderId}
          onClose={() => setOpen(false)}
          onSave={(r) => {
            onChange([...reports, r]);
            setOpen(false);
          }}
        />
      )}
    </div>
  );
}
