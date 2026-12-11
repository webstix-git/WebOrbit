import { useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Check, Mail, Presentation, Send, Sparkles } from "lucide-react";
import { useMe } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { brandConfig } from "@/platform/brand/brand";
import { RecordHeader } from "@/platform/layout/detail-page";
import { ErrorNote, PageSpinner } from "@/platform/layout/states";
import { Button, LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Textarea } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";
import { api } from "../api";
import { SectionHead } from "../components/investment";
import { loadLookups, regenerateSlides, totalsOf, when } from "../data";
import { downloadProposal } from "../download";
import { ago, FOLLOW_UP_DAYS } from "../lib/flow";
import { emailTemplate, mailtoLink } from "../lib/email";
import { monthLabel, price } from "../lib/pricing";

/**
 * Email the proposal (or a follow-up) from the rep's own email program. The app cannot send email yet, so this
 * fills in a message, opens it in Outlook/Gmail/Mail, downloads the proposal to attach, then asks whether it was
 * sent. Nothing is stored except the status change.
 */
export default function EstimateEmail() {
  const { id = "" } = useParams();
  const [params] = useSearchParams();
  const followUp = params.get("followup") === "1";
  const me = useMe();
  const navigate = useNavigate();
  const toast = useToast();
  const q = useQuery(async () => {
    const [e, lookups] = await Promise.all([api.estimate(id), loadLookups()]);
    const [orgs, slides] = await Promise.all([
      api.orgsByIds(e.organization_id ? [e.organization_id] : []),
      api.slides(e.id),
    ]);
    return { e, lookups, client: orgs[0]?.name ?? e.name, slideCount: slides.length, now: Date.now() };
  }, [id]);
  const [form, setForm] = useState<{ name: string; email: string; subject: string; body: string } | null>(null);
  const [copy, setCopy] = useState(true);
  const [opened, setOpened] = useState(false);
  const [busy, setBusy] = useState(false);

  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <PageSpinner />;
  const { e, lookups, client, slideCount, now } = q.data;
  const back = `/admin/seo_projects/${e.id}`;
  if (e.status === "approved")
    return <ErrorNote error={`${e.code} is approved: open its project to message the client.`} />;

  const totals = totalsOf(e);
  const remindOn = when(new Date(now + FOLLOW_UP_DAYS * 86_400_000).toISOString(), me.timezone);
  const start = monthLabel(e.start_month, 0, "long");
  const fill = (name: string) =>
    emailTemplate(followUp ? "follow-up" : "proposal", {
      contact: name,
      client,
      products: e.seo_estimate_items.map((i) => i.product_name),
      monthly: price(totals.monthly),
      oneTime: totals.oneTime ? price(totals.oneTime) : "",
      months: Math.max(
        0,
        ...e.seo_estimate_items.filter((i) => i.billing_type === "monthly").map((i) => i.term_months),
      ),
      start,
      sentAgo: ago(e.updated_at),
      remindOn,
      rep: me.display_name,
      company: brandConfig(e.brand_id).name,
    });
  const f = form ?? { name: "", email: "", ...fill("") };
  // Typing a name updates the greeting until the rep edits the message themselves.
  const setName = (name: string) =>
    setForm(f.body === fill(f.name).body ? { ...f, name, body: fill(name).body } : { ...f, name });

  async function openEmail() {
    if (!/^\S+@\S+\.\S+$/.test(f.email.trim())) return toast.error("Enter the client's email address.");
    setBusy(true);
    try {
      if (!followUp) {
        let slides = await api.slides(e.id);
        if (!slides.length) {
          await regenerateSlides(e.id, me.display_name);
          slides = await api.slides(e.id);
        }
        await downloadProposal(e, slides, lookups, client);
      }
      window.location.href = mailtoLink({
        to: f.name.trim() ? `${f.name.trim()} <${f.email.trim()}>` : f.email.trim(),
        bcc: copy ? me.email : "",
        subject: f.subject,
        body: f.body,
      });
      setOpened(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function confirmSent() {
    const before = e.status;
    setBusy(true);
    try {
      // Sent again (follow-up) restarts the reminder clock.
      await api.setStatus(e.id, "sent");
      navigate(back);
      if (followUp) toast.success(`Follow-up noted. We will remind you again in ${FOLLOW_UP_DAYS} days.`);
      else
        toast.success(`${e.code} marked as sent to ${client}.`, {
          label: "Undo",
          run: () => void api.setStatus(e.id, before).then(() => navigate(back, { replace: true })),
        });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  const fileName = `SEO proposal - ${client.replace(/[^\w .&'-]+/g, "").trim() || e.code}.pptx`;
  const resend = !followUp && e.status === "sent";
  const steps = followUp
    ? [
        "Your email app (Outlook, Gmail, Mail) opens with this note.",
        `Send it, then confirm here. The follow-up is logged on ${e.code}.`,
        `If there is still no answer, we remind you on ${remindOn}.`,
      ]
    : [
        `Your email app (Outlook, Gmail, Mail) opens with this message, and the proposal downloads for you to attach.`,
        resend
          ? `Send it, then confirm here. ${e.code} was sent before; this restarts the reminder.`
          : `Send it, then confirm here. ${e.code} moves to Sent.`,
        `If there is no answer, we remind you on ${remindOn}.`,
      ];

  return (
    <div className="pb-24 sm:pb-0">
      <RecordHeader
        backTo={back}
        backLabel={e.code}
        title={followUp ? "Email a follow-up" : resend ? "Email the proposal again" : "Email the proposal"}
        subtitle={`${client} · ${start} start · ${price(totals.monthly)}/mo`}
        mode="view"
      />
      <div className="grid items-start gap-5 xl:grid-cols-[1fr_360px]">
        <Card className="min-w-0 p-5 sm:p-6">
          {opened ? (
            <div className="space-y-4 py-4 text-center">
              <span className="mx-auto grid size-12 place-items-center rounded-full bg-brand-50 text-brand-700">
                <Mail className="size-6" />
              </span>
              <h2 className="text-lg font-semibold text-ink-900">Did you send it?</h2>
              <p className="mx-auto max-w-md text-sm text-ink-600">
                {followUp
                  ? "Your email app opened with the follow-up. Once it is sent, note it here."
                  : `Your email app opened with the message, and ${fileName} was downloaded. Attach it, send the email, then confirm here.`}
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                <Button variant="ghost" disabled={busy} onClick={() => setOpened(false)}>
                  Not yet, back to the message
                </Button>
                <Button disabled={busy} onClick={() => void confirmSent()}>
                  <Check />
                  {followUp ? "Yes, I followed up" : "Yes, mark as sent"}
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="To: name" htmlFor="mail-name">
                  <Input id="mail-name" autoComplete="off" value={f.name} onChange={(ev) => setName(ev.target.value)} />
                </FormField>
                <FormField label="To: email" htmlFor="mail-to">
                  <Input
                    id="mail-to"
                    type="email"
                    autoComplete="off"
                    placeholder="name@business.com"
                    value={f.email}
                    onChange={(ev) => setForm({ ...f, email: ev.target.value })}
                  />
                </FormField>
              </div>
              <FormField label="Subject" htmlFor="mail-subject">
                <Input
                  id="mail-subject"
                  value={f.subject}
                  onChange={(ev) => setForm({ ...f, subject: ev.target.value })}
                />
              </FormField>
              <FormField label="Message" htmlFor="mail-body">
                <Textarea
                  id="mail-body"
                  value={f.body}
                  onChange={(ev) => setForm({ ...f, body: ev.target.value })}
                  className="min-h-64 leading-relaxed"
                />
              </FormField>
              {!followUp && (
                <div>
                  <p className="mb-1.5 text-xs font-medium text-ink-700">Attached</p>
                  <div className="flex items-center gap-3 rounded-xl border border-ink-200 bg-white px-3 py-2.5">
                    <span className="ui-section-icon grid size-9 shrink-0 place-items-center rounded-lg border border-ink-200 bg-white text-ink-600">
                      <Presentation className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-ink-900">{fileName}</span>
                      <span className="block text-xs text-ink-500">
                        {slideCount ? `${slideCount} slides, built from ${e.code}` : `Built from ${e.code}`}
                      </span>
                    </span>
                    <LinkButton variant="ghost" size="sm" to={`${back}/proposal`}>
                      Preview
                    </LinkButton>
                  </div>
                </div>
              )}
              <div className="min-w-0 break-words">
                <Switch checked={copy} onChange={setCopy} label={`Send me a copy (${me.email})`} />
              </div>
              {/* Phones: Cancel / Open stay in reach at the bottom of the screen. */}
              <div className="ui-action-bar fixed inset-x-0 bottom-0 z-20 flex items-center justify-between gap-3 border-t border-ink-200 bg-white/95 px-4 py-3 backdrop-blur sm:static sm:z-auto sm:border-ink-100 sm:bg-transparent sm:px-0 sm:pt-4 sm:pb-0 sm:backdrop-blur-none">
                <Button variant="ghost" disabled={busy} onClick={() => navigate(back)}>
                  Cancel
                </Button>
                <Button disabled={busy} onClick={() => void openEmail()}>
                  <Send />
                  Open in my email app
                </Button>
              </div>
            </div>
          )}
        </Card>
        <Card className="p-5">
          <SectionHead icon={Sparkles} title="What happens next" />
          <ol className="space-y-3">
            {steps.map((t, i) => (
              <li key={t} className="flex gap-3 text-sm text-ink-700">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700">
                  {i + 1}
                </span>
                <span className="pt-0.5">{t}</span>
              </li>
            ))}
          </ol>
          <p className="mt-4 text-xs text-ink-500">Replies go to your inbox, not this app.</p>
        </Card>
      </div>
    </div>
  );
}
