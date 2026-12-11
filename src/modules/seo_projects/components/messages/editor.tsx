import { useState } from "react";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";
import { Placeholder } from "@tiptap/extensions";
import {
  Bold,
  Heading2,
  Italic,
  Link2,
  List,
  ListOrdered,
  Quote,
  Redo2,
  Strikethrough,
  Underline,
  Undo2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";

/**
 * Rich text for messages and comments (TipTap). Makes only what lib/sanitize.ts keeps: paragraphs, bold, italic,
 * underline, strike, headings, lists, quotes, links. The page decides when to clear it (remount with a new key).
 */
export function RichTextEditor({
  value,
  onChange,
  placeholder,
  label,
  id,
  autoFocus,
}: {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  /** Accessible name of the text area */
  label: string;
  id?: string;
  autoFocus?: boolean;
}) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        code: false,
        codeBlock: false,
        horizontalRule: false,
        link: { openOnClick: false, autolink: true, defaultProtocol: "https", protocols: ["http", "https", "mailto"] },
      }),
      Placeholder.configure({ placeholder: placeholder ?? "" }),
    ],
    content: value,
    autofocus: autoFocus ? "end" : false,
    editorProps: {
      attributes: { "aria-label": label, role: "textbox", "aria-multiline": "true", ...(id ? { id } : {}) },
    },
    onUpdate: ({ editor: e }) => onChange(e.isEmpty ? "" : e.getHTML()),
  });

  return (
    <div className="ui-editor">
      {editor && <Toolbar editor={editor} />}
      <EditorContent editor={editor} className="ui-prose" />
    </div>
  );
}

function Toolbar({ editor }: { editor: Editor }) {
  const [linking, setLinking] = useState<string | null>(null);
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      strike: e.isActive("strike"),
      h2: e.isActive("heading", { level: 2 }),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      quote: e.isActive("blockquote"),
      link: e.isActive("link"),
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
    }),
  });
  const chain = () => editor.chain().focus();
  const tools: { label: string; icon: typeof Bold; on: boolean; run: () => void; disabled?: boolean }[] = [
    { label: "Bold", icon: Bold, on: s.bold, run: () => chain().toggleBold().run() },
    { label: "Italic", icon: Italic, on: s.italic, run: () => chain().toggleItalic().run() },
    { label: "Underline", icon: Underline, on: s.underline, run: () => chain().toggleUnderline().run() },
    { label: "Strikethrough", icon: Strikethrough, on: s.strike, run: () => chain().toggleStrike().run() },
    { label: "Heading", icon: Heading2, on: s.h2, run: () => chain().toggleHeading({ level: 2 }).run() },
    { label: "Bulleted list", icon: List, on: s.bullet, run: () => chain().toggleBulletList().run() },
    { label: "Numbered list", icon: ListOrdered, on: s.ordered, run: () => chain().toggleOrderedList().run() },
    { label: "Quote", icon: Quote, on: s.quote, run: () => chain().toggleBlockquote().run() },
    {
      label: "Link",
      icon: Link2,
      on: s.link,
      run: () =>
        setLinking(linking === null ? ((editor.getAttributes("link").href as string | undefined) ?? "") : null),
    },
    { label: "Undo", icon: Undo2, on: false, run: () => chain().undo().run(), disabled: !s.canUndo },
    { label: "Redo", icon: Redo2, on: false, run: () => chain().redo().run(), disabled: !s.canRedo },
  ];

  function applyLink() {
    const href = (linking ?? "").trim();
    if (!href) chain().extendMarkRange("link").unsetLink().run();
    else
      chain()
        .extendMarkRange("link")
        .setLink({ href: /^(https?:|mailto:)/i.test(href) ? href : `https://${href}` })
        .run();
    setLinking(null);
  }

  return (
    <div className="border-b border-ink-100">
      <div role="toolbar" aria-label="Formatting" className="flex flex-wrap items-center gap-0.5 p-1.5">
        {tools.map((t) => (
          <button
            key={t.label}
            type="button"
            title={t.label}
            aria-label={t.label}
            aria-pressed={t.on}
            disabled={t.disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={t.run}
            className={cn(
              "inline-flex size-8 items-center justify-center rounded-md text-ink-600 hover:bg-ink-100 hover:text-ink-900 disabled:opacity-40",
              t.on && "bg-brand-50 text-brand-800",
            )}
          >
            <t.icon className="size-4" />
          </button>
        ))}
      </div>
      {linking !== null && (
        <div className="flex flex-wrap items-center gap-2 border-t border-ink-100 p-2">
          <Input
            aria-label="Link address"
            placeholder="https://"
            value={linking}
            autoFocus
            className="min-w-48 flex-1"
            onChange={(e) => setLinking(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                applyLink();
              }
              if (e.key === "Escape") setLinking(null);
            }}
          />
          <Button size="sm" onClick={applyLink}>
            {linking.trim() ? "Set link" : "Remove link"}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setLinking(null)}>
            Cancel
          </Button>
        </div>
      )}
    </div>
  );
}
