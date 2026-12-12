import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Lock } from "lucide-react";
import { useMe } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { RecordHeader } from "@/platform/layout/detail-page";
import { ErrorNote, PageSpinner } from "@/platform/layout/states";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { api } from "../api";
import { RichTextEditor } from "../components/messages/editor";
import { reportHtml, ReportPicker, saveReport, type NewReport } from "../components/report-dialog";
import { byCompany, FilePicker, PersonRow } from "../components/messages/parts";
import { isWebstixStaff, useMessagePaths } from "../components/messages/thread-list";
import { isBlank } from "../lib/html";
import { messagesApi } from "../messages-api";

const WEBSTIX = "Webstix";

/**
 * New message on an SEO project (admin or portal): title, rich text, files, who to notify. Webstix staff can
 * make it private: then only Webstix people can be notified, and nobody else will ever see it.
 */
export default function MessageNew() {
  const { id = "" } = useParams();
  const me = useMe();
  const navigate = useNavigate();
  const toast = useToast();
  const paths = useMessagePaths(id);
  const webstix = isWebstixStaff(me);
  const q = useQuery(async () => {
    const [order, members] = await Promise.all([api.order(id), api.members(id)]);
    return { order, members };
  }, [id]);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [reports, setReports] = useState<NewReport[]>([]);
  const [isPrivate, setPrivate] = useState(false);
  const [notify, setNotify] = useState<Set<string> | null>(null);
  const [busy, setBusy] = useState(false);

  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <PageSpinner />;
  const { order, members } = q.data;
  const others = members.filter((m) => m.profile_id !== me.id);
  const eligible = others.filter((m) => !isPrivate || (m.kind === "staff" && m.company === WEBSTIX));
  // Everyone on the order is ticked to start with; a private message only keeps Webstix people.
  const chosen = new Set(
    [...(notify ?? new Set(others.map((m) => m.profile_id)))].filter((p) => eligible.some((m) => m.profile_id === p)),
  );
  const toggle = (p: string) => {
    const next = new Set(chosen);
    if (next.has(p)) next.delete(p);
    else next.add(p);
    setNotify(next);
  };

  async function post() {
    if (!title.trim()) return toast.error("Give the message a title.");
    if (isBlank(body) && !files.length && !reports.length)
      return toast.error("Write something, add a report or attach a file.");
    setBusy(true);
    try {
      // Reports are saved first (the client sees them in the portal too); the message links to each.
      if (reports.length) {
        await Promise.all(reports.map((r) => saveReport(id, r)));
        setReports([]);
      }
      const threadId = await messagesApi.postThread({
        order_id: id,
        title: title.trim(),
        body: (isBlank(body) ? "" : body) + reports.map(reportHtml).join(""),
        is_private: webstix && isPrivate,
        notify: [...chosen],
      });
      if (files.length) {
        try {
          await messagesApi.attach({ id: threadId, order_id: id, brand_id: order.brand_id }, null, files);
        } catch (e) {
          toast.error(`Posted, but a file did not upload: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
      toast.success(
        chosen.size
          ? `Message posted. ${chosen.size} ${chosen.size === 1 ? "person" : "people"} notified.`
          : "Message posted.",
      );
      navigate(paths.thread(threadId), { replace: true });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <div>
      <RecordHeader
        backTo={paths.project}
        backLabel={order.name || order.code}
        title="New message"
        subtitle={`${order.name || "Project"} · ${order.code}`}
        mode="create"
        busy={busy}
        saveLabel="Post message"
        onCancel={() => navigate(paths.project)}
        onSave={() => void post()}
      />
      <div className="grid items-start gap-5 xl:grid-cols-[1fr_320px]">
        <Card className={cn("space-y-5 p-5 sm:p-6", isPrivate && "ui-private")}>
          {webstix && (
            <Switch
              checked={isPrivate}
              onChange={setPrivate}
              label={
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Lock className="size-4" />
                  Private: Webstix only
                </span>
              }
              hint="Midwest Family Support and the client never see it, its comments or its files."
            />
          )}
          <FormField label="Title" htmlFor="msg-title">
            <Input id="msg-title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} autoFocus />
          </FormField>
          <FormField label="Message">
            <RichTextEditor label="Message" value={body} onChange={setBody} placeholder="Write your message…" />
          </FormField>
          <div className="flex flex-wrap items-start gap-2">
            {me.kind === "staff" && !isPrivate && <ReportPicker orderId={id} reports={reports} onChange={setReports} />}
            <FilePicker id="msg-files" files={files} onChange={setFiles} />
          </div>
          <div className="flex justify-end border-t border-ink-100 pt-4">
            <Button disabled={busy} onClick={() => void post()}>
              Post message
            </Button>
          </div>
        </Card>

        <Card className="p-5">
          <p className="text-sm font-semibold text-ink-900">Notify</p>
          <p className="mt-0.5 text-xs text-ink-500">
            They are subscribed: they get this message and every comment on it
            {paths.portal ? "" : " (email once the email service is on)"}.
          </p>
          {!eligible.length && (
            <p className="mt-3 text-sm text-ink-500">
              {isPrivate ? "No other Webstix people on this project." : "Nobody else on this project yet."}
            </p>
          )}
          {eligible.length > 1 && (
            <div className="mt-3 flex gap-3 text-xs">
              <button
                type="button"
                className="text-brand-700 hover:underline"
                onClick={() => setNotify(new Set(eligible.map((m) => m.profile_id)))}
              >
                Select all
              </button>
              <button type="button" className="text-brand-700 hover:underline" onClick={() => setNotify(new Set())}>
                Select none
              </button>
            </div>
          )}
          <div className="mt-3 space-y-4">
            {byCompany(eligible, [WEBSTIX, "Midwest Family Support"]).map(([company, rows]) => (
              <fieldset key={company}>
                <legend className="mb-1.5 text-xs font-semibold tracking-wide text-ink-500 uppercase">{company}</legend>
                <ul className="space-y-1">
                  {rows.map((m) => (
                    <li key={m.profile_id}>
                      <label className="flex cursor-pointer items-center gap-2 text-sm text-ink-800">
                        <input
                          type="checkbox"
                          className="size-4 accent-brand-600"
                          checked={chosen.has(m.profile_id)}
                          onChange={() => toggle(m.profile_id)}
                        />
                        <PersonRow id={m.profile_id} name={m.display_name} />
                      </label>
                    </li>
                  ))}
                </ul>
              </fieldset>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
