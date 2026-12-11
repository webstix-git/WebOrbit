import { useEffect, useRef, useState } from "react";
import { Trash2, Upload } from "lucide-react";
import { supabase } from "@/platform/supabase";
import { useMe } from "@/platform/auth/session";
import { forgetAvatar, PersonAvatar } from "@/platform/auth/avatars";
import { Card, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { useToast } from "@/components/ui/toast";

const TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
};
const MAX = 2 * 1024 * 1024;

/** My profile → Picture: shown next to your name in messages, lists and the portal. */
export function AvatarCard() {
  const me = useMe();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [has, setHas] = useState<boolean | null>(null);
  const toast = useToast();
  const confirm = useConfirm();

  useEffect(() => {
    void supabase
      .from("profiles")
      .select("avatar_path")
      .eq("id", me.id)
      .single()
      .then(({ data }) => setHas(!!data?.avatar_path));
  }, [me.id]);

  async function setPath(path: string | null) {
    const { data: old } = await supabase.from("profiles").select("avatar_path").eq("id", me.id).single();
    const { error } = await supabase.from("profiles").update({ avatar_path: path }).eq("id", me.id);
    if (error) throw error;
    if (old?.avatar_path && old.avatar_path !== path) await supabase.storage.from("avatars").remove([old.avatar_path]);
    forgetAvatar(me.id);
    setHas(!!path);
  }

  async function upload(file: File) {
    const ext = TYPES[file.type];
    if (!ext) return toast.error("Use a PNG, JPEG, GIF or WebP picture.");
    if (file.size > MAX) return toast.error("Pictures can be up to 2 MB.");
    setBusy(true);
    try {
      const path = `${me.id}/${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}.${ext}`;
      const { error } = await supabase.storage.from("avatars").upload(path, file, { contentType: file.type });
      if (error) throw error;
      await setPath(path);
      toast.success("Picture saved.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save the picture.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (
      !(await confirm({
        title: "Remove your picture?",
        message: "Your initials are shown instead.",
        confirmLabel: "Remove",
      }))
    )
      return;
    setBusy(true);
    try {
      await setPath(null);
      toast.success("Picture removed.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not remove the picture.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title="Picture"
        description="Shown next to your name, so people recognise you. PNG, JPEG, GIF or WebP, up to 2 MB."
      />
      <div className="flex flex-wrap items-center gap-4 p-5">
        <PersonAvatar id={me.id} name={me.display_name} size="lg" className="size-16 text-base" />
        <input
          ref={input}
          id="avatar-file"
          type="file"
          accept="image/png,image/jpeg,image/gif,image/webp"
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void upload(f);
          }}
        />
        <Button variant="outline" disabled={busy} onClick={() => input.current?.click()}>
          <Upload />
          {has ? "Change picture" : "Upload picture"}
        </Button>
        {has && (
          <Button variant="ghost" disabled={busy} onClick={() => void remove()}>
            <Trash2 />
            Remove
          </Button>
        )}
      </div>
    </Card>
  );
}
