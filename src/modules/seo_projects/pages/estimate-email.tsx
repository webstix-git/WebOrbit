import { useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Check, Mail, Paperclip } from "lucide-react";
import { useMe } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { brandConfig } from "@/platform/brand/brand";
import { RecordHeader } from "@/platform/layout/detail-page";
import { ErrorNote, PageSpinner } from "@/platform/layout/states";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Input, Textarea } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";
import { api, STATUS_LABEL } from "../api";
import { loadLookups, regenerateSlides, totalsOf, when } from "../data";
import { downloadProposal } from "../download";
import { FOLLOW_UP_DAYS } from "../lib/flow";
import { emailTemplate, mailtoLink } from "../lib/email";
import { money } from "../lib/pricing";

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
    const orgs = await api.orgsByIds(e.organization_id ? [e.organization_id] : []);
    return { e, lookups, client: orgs[0]?.name ?? e.name };
  }, [id]);
  const [form, setForm] = useState<{ name: string; email: string; subject: string; body: string } | null>(null);
  const [copy, setCopy] = useState(true);
  const [opened, setOpened] = useState(false);
  const [busy, setBusy] = useState(false);

  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <PageSpinner />;
  const { e, lookups, client } = q.data;
  const back = `/admin/seo_projects/${e.id}`;
  if (e.status === "approved")
    return <ErrorNote error={`${e.code} is approved: open its project to message the client.`} />;

  const totals = totalsOf(e);
  const fill = (name: string) =>
    emailTemplate(followUp ? "follow-up" : "proposal", {
      contact: name,
      client,
      code: e.code,
      products: e.seo_estimate_items.map((i) => i.product_name),
      monthly: money(totals.monthly),
      oneTime: totals.oneTime ? money(totals.oneTime) : "",
      sentOn: when(e.updated_at, me.timezone),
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

  const fileName = `${client.replace(/[^\w .-]+/g, "").trim() || "Proposal"} - ${e.code}.pptx`;

  return (
    <div>
      <RecordHeader
        backTo={back}
        backLabel={`${client} · ${e.code}`}
        title={followUp ? "Email a follow-up" : "Email the proposal"}
        subtitle={`${STATUS_LABEL[e.status]} · ${money(totals.monthly)}/mo`}
        mode="view"
      />
      <div className="grid items-start gap-5 xl:grid-cols-[1fr_340px]">
        <Card className="p-5 sm:p-6">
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
                <FormField label="Contact name" htmlFor="mail-name" hint="Used in the greeting.">
                  <Input id="mail-name" value={f.name} onChange={(ev) => setName(ev.target.value)} />
                </FormField>
                <FormField label="Email" htmlFor="mail-to">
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
                  className="min-h-64"
                />
              </FormField>
              {!followUp && (
                <p className="inline-flex items-center gap-2 rounded-lg border border-ink-200 bg-ink-50 px-3 py-2 text-sm text-ink-700">
                  <Paperclip className="size-4 text-ink-500" />
                  {fileName}
                  <span className="text-xs text-ink-500">downloads for you to attach</span>
                </p>
              )}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink-100 pt-4">
                <Switch checked={copy} onChange={setCopy} label="Send me a copy" />
                <Button disabled={busy} onClick={() => void openEmail()}>
                  <Mail />
                  Open in my email app
                </Button>
              </div>
            </div>
          )}
        </Card>
        <Card>
          <CardHeader title="What happens next" />
          <ol className="list-decimal space-y-2 py-4 pr-5 pl-10 text-sm text-ink-700">
            <li>Your email app (Outlook, Gmail, Mail) opens with this message.</li>
            {!followUp && <li>The proposal downloads: attach it to the email.</li>}
            <li>Send it, then come back and confirm.</li>
            <li>
              {followUp ? "We remind you again" : "We remind you to follow up"} if there is no answer in{" "}
              {FOLLOW_UP_DAYS} days.
            </li>
          </ol>
        </Card>
      </div>
    </div>
  );
}
