import { useState } from "react";
import { useParams } from "react-router-dom";
import { ArrowDown, ArrowUp, Download, ImagePlus, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { useMe } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { can } from "@/platform/permissions/can";
import { RecordHeader } from "@/platform/layout/detail-page";
import { ErrorNote, PageSpinner } from "@/platform/layout/states";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Input, Textarea } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import { useConfirm } from "@/components/ui/confirm";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { api, type Slide } from "../api";
import { loadLookups, regenerateSlides } from "../data";
import { downloadProposal } from "../download";
import { PLACEHOLDERS, SLIDE_LABELS } from "../lib/slides";

/** Proposal builder: the estimate's slides (from the brand's templates), edited, reordered, then downloaded as .pptx. */
export default function ProposalPage() {
  const { id = "" } = useParams();
  const me = useMe();
  const toast = useToast();
  const confirm = useConfirm();
  const q = useQuery(async () => {
    const [e, slides, lookups] = await Promise.all([api.estimate(id), api.slides(id), loadLookups()]);
    const orgs = await api.orgsByIds(e.organization_id ? [e.organization_id] : []);
    return { e, slides, lookups, client: orgs[0]?.name ?? e.name };
  }, [id]);
  const [selected, setSelected] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);

  const slides = q.data?.slides ?? [];
  const current = slides.find((s) => s.id === selected) ?? slides[0] ?? null;

  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <PageSpinner />;
  const { e, lookups, client } = q.data;
  const canEdit = can(me, "seo_projects.edit");

  async function run(fn: () => Promise<unknown>, done?: string) {
    setBusy(true);
    try {
      await fn();
      if (done) toast.success(done);
      await q.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const move = (from: number, to: number) => {
    const ids = slides.map((s) => s.id);
    const [x] = ids.splice(from, 1);
    ids.splice(to, 0, x);
    void run(() => api.reorderSlides(ids));
  };

  async function reset() {
    const ok = await confirm({
      title: "Rebuild from templates?",
      message: "Every slide is replaced with the current templates. Your edits to these slides are lost.",
      confirmLabel: "Rebuild",
      tone: "danger",
    });
    if (ok) void run(() => regenerateSlides(e.id, me.display_name), "Slides rebuilt from the templates.");
  }

  async function removeSlide(s: Slide) {
    const ok = await confirm({
      title: `Delete "${s.title || SLIDE_LABELS[s.slide_type]}"?`,
      confirmLabel: "Delete",
      tone: "danger",
    });
    if (ok) {
      setSelected(null);
      void run(() => api.deleteSlide(s.id), "Slide deleted.");
    }
  }

  async function download() {
    if (dirty && !(await confirm({ title: "Download without your unsaved changes?", confirmLabel: "Download" })))
      return;
    setBusy(true);
    try {
      await downloadProposal(e, slides, lookups, client);
      // Downloaded to send it: offer to record that (the estimate then asks for a follow-up after 3 days).
      if (e.status === "draft" && canEdit)
        toast.info(`Proposal downloaded. Sending it to ${client}?`, {
          label: "Mark as sent",
          run: () =>
            void run(() => api.setStatus(e.id, "sent"), `${e.code} marked as sent. We will remind you to follow up.`),
        });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <RecordHeader
        backTo={`/admin/seo_projects/${e.id}`}
        backLabel={e.code}
        title={`Proposal · ${client}`}
        subtitle={`${slides.length} slides. Text uses ${PLACEHOLDERS.slice(0, 4).join(" ")} from the estimate when rebuilt.`}
        mode="view"
        busy={busy}
        extra={
          <>
            {canEdit && (
              <Button variant="outline" disabled={busy} onClick={() => void reset()}>
                <RotateCcw />
                Rebuild
              </Button>
            )}
            <Button disabled={busy || !slides.length} onClick={() => void download()}>
              <Download />
              Download .pptx
            </Button>
          </>
        }
      />
      <div className="grid items-start gap-5 lg:grid-cols-[320px_1fr]">
        <Card>
          <CardHeader
            title="Slides"
            action={
              canEdit && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      const s = await api.addSlide(e.id, slides.length);
                      setSelected(s.id);
                    }, "Slide added.")
                  }
                >
                  <Plus />
                  Add
                </Button>
              )
            }
          />
          <ol className="divide-y divide-ink-100">
            {slides.map((s, i) => (
              <li key={s.id} className={cn("flex items-center gap-2 px-3 py-2", s.id === current?.id && "bg-brand-50")}>
                <button
                  type="button"
                  className="min-w-0 flex-1 text-left"
                  onClick={() => {
                    setSelected(s.id);
                    setDirty(false);
                  }}
                >
                  <span className="block text-xs text-ink-500">
                    {i + 1}. {SLIDE_LABELS[s.slide_type]}
                  </span>
                  <span className="block truncate text-sm font-medium text-ink-900">{s.title || "Untitled"}</span>
                </button>
                {canEdit && (
                  <div className="flex shrink-0">
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="Move up"
                      disabled={busy || i === 0}
                      onClick={() => move(i, i - 1)}
                    >
                      <ArrowUp />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="Move down"
                      disabled={busy || i === slides.length - 1}
                      onClick={() => move(i, i + 1)}
                    >
                      <ArrowDown />
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ol>
          {!slides.length && (
            <p className="p-5 text-sm text-ink-500">No slides. Rebuild from the templates to start.</p>
          )}
        </Card>

        {current && (
          <SlideEditor
            key={`${current.id}:${JSON.stringify(current)}`}
            slide={current}
            canEdit={canEdit}
            busy={busy}
            uploadPath={(ext) => `${e.brand_id}/estimates/${e.id}/${crypto.randomUUID()}.${ext}`}
            onDirty={setDirty}
            onDelete={() => void removeSlide(current)}
            onSave={(d) => void run(() => api.saveSlide(d), "Slide saved.")}
          />
        )}
      </div>
    </div>
  );
}

function SlideEditor({
  slide,
  canEdit,
  busy,
  uploadPath,
  onDirty,
  onDelete,
  onSave,
}: {
  slide: Slide;
  canEdit: boolean;
  busy: boolean;
  uploadPath: (ext: string) => string;
  onDirty: (dirty: boolean) => void;
  onDelete: () => void;
  onSave: (s: Slide) => void;
}) {
  const toast = useToast();
  const [draft, setDraftState] = useState<Slide>(slide);
  const [uploading, setUploading] = useState(false);
  const preview = useQuery(() => api.signedUrl(draft.image_path), [draft.image_path]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(slide);
  const setDraft = (d: Slide) => {
    setDraftState(d);
    onDirty(JSON.stringify(d) !== JSON.stringify(slide));
  };

  async function upload(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast.error("Choose an image file.");
    setUploading(true);
    try {
      const path = await api.upload(uploadPath(file.name.split(".").pop()?.toLowerCase() || "png"), file);
      setDraft({ ...draft, image_path: path });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setUploading(false);
    }
  }

  return (
    <Card className="p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-ink-500">{SLIDE_LABELS[draft.slide_type]}</p>
        {canEdit && (
          <Button variant="ghost" size="sm" disabled={busy} onClick={onDelete}>
            <Trash2 />
            Delete slide
          </Button>
        )}
      </div>
      <div className="space-y-4">
        <FormField label="Title" htmlFor="slide-title">
          <Input
            id="slide-title"
            value={draft.title}
            disabled={!canEdit}
            onChange={(ev) => setDraft({ ...draft, title: ev.target.value })}
          />
        </FormField>
        <FormField label="Text" htmlFor="slide-body" hint="One point per line becomes a bullet on product slides.">
          <Textarea
            id="slide-body"
            value={draft.body}
            disabled={!canEdit}
            onChange={(ev) => setDraft({ ...draft, body: ev.target.value })}
            className="min-h-48"
          />
        </FormField>
        <FormField label="Image">
          <div className="flex flex-wrap items-start gap-3">
            {preview.data ? (
              <img src={preview.data} alt="" className="h-28 w-48 rounded-lg border border-ink-200 object-cover" />
            ) : (
              <div className="flex h-28 w-48 items-center justify-center rounded-lg border border-dashed border-ink-300 text-xs text-ink-500">
                No image
              </div>
            )}
            {canEdit && (
              <div className="flex flex-col gap-2">
                <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-ink-200 bg-white px-3 text-xs font-medium text-ink-800 hover:bg-ink-50">
                  <ImagePlus className="size-3.5" />
                  {uploading ? "Uploading…" : "Upload image"}
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    disabled={uploading}
                    onChange={(ev) => void upload(ev.target.files?.[0])}
                  />
                </label>
                {draft.image_path && (
                  <Button size="sm" variant="ghost" onClick={() => setDraft({ ...draft, image_path: null })}>
                    <X />
                    Remove image
                  </Button>
                )}
              </div>
            )}
          </div>
        </FormField>
      </div>
      {canEdit && (
        <div className="mt-6 flex justify-end gap-2 border-t border-ink-100 pt-4">
          <Button variant="ghost" disabled={!dirty || busy} onClick={() => setDraft(slide)}>
            Undo changes
          </Button>
          <Button disabled={!dirty || busy || uploading} onClick={() => onSave(draft)}>
            Save slide
          </Button>
        </div>
      )}
    </Card>
  );
}
