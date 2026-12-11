import { useState } from "react";
import { CheckCircle2, ImagePlus, Upload } from "lucide-react";
import { useMe } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { allBrands, brandConfig } from "@/platform/brand/brand";
import { PageHeader, ErrorNote, PageSpinner } from "@/platform/layout/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Input, Segmented, Textarea } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { api, type Template } from "../api";
import { ARTWORK_PAGES } from "../lib/pptx";
import { PLACEHOLDERS, SLIDE_LABELS } from "../lib/slides";

const ARTWORK = Array.from({ length: ARTWORK_PAGES }, (_, i) => `base-${i + 1}.png`);

/** The slides every new proposal starts from (per company), and the company's proposal artwork. */
export default function ProposalSettings() {
  const me = useMe();
  const toast = useToast();
  const q = useQuery(() => api.templates(), []);
  const brands = [...new Set((q.data ?? []).map((t) => t.brand_id))];
  const [brand, setBrand] = useState(me.brand_id);
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const art = useQuery(() => api.artworkNames(brand), [brand]);

  const templates = (q.data ?? []).filter((t) => t.brand_id === brand);
  const current = templates.find((t) => t.id === selected) ?? templates[0] ?? null;

  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <PageSpinner />;
  const have = new Set(art.data ?? []);
  const complete = ARTWORK.every((n) => have.has(n));

  async function uploadArtwork(files: FileList | null) {
    const list = [...(files ?? [])];
    const wrong = list.filter((f) => !ARTWORK.includes(f.name));
    if (wrong.length)
      return toast.error(`Name the files base-1.png … base-${ARTWORK_PAGES}.png (not ${wrong[0].name}).`);
    setBusy(true);
    try {
      for (const f of list) await api.upload(`${brand}/artwork/${f.name}`, f);
      toast.success(`${list.length} artwork page${list.length === 1 ? "" : "s"} uploaded.`);
      await art.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Proposal settings"
        description="The slides each new proposal starts with, and the artwork the PowerPoint is drawn on."
        primaryAction={
          brands.length > 1 && (
            <Segmented
              value={brand}
              onChange={(v) => {
                setBrand(v);
                setSelected(null);
              }}
              options={allBrands.filter((b) => brands.includes(b.id)).map((b) => ({ value: b.id, label: b.name }))}
            />
          )
        }
      />
      <Card className="mb-5">
        <CardHeader
          title="Artwork"
          description={
            complete
              ? `All ${ARTWORK_PAGES} pages are in: ${brandConfig(brand).name} proposals use the designed layout.`
              : `Upload base-1.png … base-${ARTWORK_PAGES}.png (1920 × 1080). Until all are in, proposals use a plain ${brandConfig(brand).name} layout.`
          }
          action={
            <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-ink-200 bg-white px-3 text-xs font-medium text-ink-800 hover:bg-ink-50">
              <Upload className="size-3.5" />
              Upload pages
              <input
                type="file"
                accept="image/png"
                multiple
                className="sr-only"
                disabled={busy}
                onChange={(e) => void uploadArtwork(e.target.files)}
              />
            </label>
          }
        />
        <div className="flex flex-wrap gap-1.5 p-4">
          {ARTWORK.map((n, i) => (
            <Badge key={n} tone={have.has(n) ? "green" : "neutral"}>
              {have.has(n) && <CheckCircle2 className="size-3" />}
              {i + 1}
            </Badge>
          ))}
        </div>
      </Card>
      <div className="grid items-start gap-5 lg:grid-cols-[300px_1fr]">
        <Card>
          <CardHeader title="Template slides" />
          <ol className="divide-y divide-ink-100">
            {templates.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => setSelected(t.id)}
                  className={cn(
                    "flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left",
                    t.id === current?.id && "bg-brand-50",
                  )}
                >
                  <span className="min-w-0">
                    <span className="block text-xs text-ink-500">{SLIDE_LABELS[t.slide_type]}</span>
                    <span className="block truncate text-sm font-medium text-ink-900">{t.title || t.label}</span>
                  </span>
                  {!t.is_enabled && <Badge>Off</Badge>}
                </button>
              </li>
            ))}
          </ol>
        </Card>
        {current && (
          <TemplateEditor
            key={`${current.id}:${JSON.stringify(current)}`}
            template={current}
            onSaved={() => void q.reload()}
          />
        )}
      </div>
    </div>
  );
}

function TemplateEditor({ template, onSaved }: { template: Template; onSaved: () => void }) {
  const toast = useToast();
  const [draft, setDraft] = useState<Template>(template);
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(template);

  async function save() {
    setBusy(true);
    try {
      await api.saveTemplate(draft);
      toast.success("Template saved. New and rebuilt proposals use it.");
      onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function uploadImage(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast.error("Choose an image file.");
    setBusy(true);
    try {
      const ext = file.name.split(".").pop()?.toLowerCase() || "png";
      const path = await api.upload(
        `${draft.brand_id}/templates/${draft.slide_type}-${crypto.randomUUID()}.${ext}`,
        file,
      );
      setDraft({ ...draft, image_path: path });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="p-5 sm:p-6">
      <p className="mb-4 text-sm text-ink-500">
        {SLIDE_LABELS[draft.slide_type]}. Placeholders:{" "}
        <span className="font-mono text-xs">{PLACEHOLDERS.join(" ")}</span>
      </p>
      <div className="space-y-4">
        <Switch
          checked={draft.is_enabled}
          onChange={(v) => setDraft({ ...draft, is_enabled: v })}
          label="Include in new proposals"
        />
        <FormField label="Title" htmlFor="t-title">
          <Input id="t-title" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
        </FormField>
        <FormField label="Text" htmlFor="t-body">
          <Textarea
            id="t-body"
            value={draft.body}
            onChange={(e) => setDraft({ ...draft, body: e.target.value })}
            className="min-h-48"
          />
        </FormField>
        <FormField label="Image">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm text-ink-600">
              {draft.image_path ? draft.image_path.split("/").pop() : "No image"}
            </span>
            <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-ink-200 bg-white px-3 text-xs font-medium text-ink-800 hover:bg-ink-50">
              <ImagePlus className="size-3.5" />
              Upload
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                disabled={busy}
                onChange={(e) => void uploadImage(e.target.files?.[0])}
              />
            </label>
            {draft.image_path && (
              <Button size="sm" variant="ghost" onClick={() => setDraft({ ...draft, image_path: null })}>
                Remove
              </Button>
            )}
          </div>
        </FormField>
      </div>
      <div className="mt-6 flex justify-end gap-2 border-t border-ink-100 pt-4">
        <Button variant="ghost" disabled={!dirty || busy} onClick={() => setDraft(template)}>
          Undo changes
        </Button>
        <Button disabled={!dirty || busy} onClick={() => void save()}>
          Save template
        </Button>
      </div>
    </Card>
  );
}
