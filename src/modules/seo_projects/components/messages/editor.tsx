import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import { Mention } from "@tiptap/extension-mention";
import type { SuggestionKeyDownProps, SuggestionProps } from "@tiptap/suggestion";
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
import { PersonAvatar } from "@/platform/auth/avatars";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";

/** Someone who can be @mentioned: on the project and allowed to see the message. */
export interface MentionPerson {
  id: string;
  name: string;
  /** Company, shown after the name */
  hint?: string;
}

interface Suggest {
  items: MentionPerson[];
  rect: DOMRect | null;
  command: (p: { id: string; label: string }) => void;
}

/**
 * Rich text for messages and comments (TipTap). Makes only what lib/sanitize.ts keeps: paragraphs, bold, italic,
 * underline, strike, headings, lists, quotes, links and @mentions. The page decides when to clear it (remount with a
 * new key). With `people`, typing @ lists them; with `onSubmit`, Ctrl/Cmd + Enter sends.
 */
export function RichTextEditor({
  value,
  onChange,
  placeholder,
  label,
  id,
  autoFocus,
  people,
  onSubmit,
  compact,
}: {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  /** Accessible name of the text area */
  label: string;
  id?: string;
  autoFocus?: boolean;
  people?: MentionPerson[];
  onSubmit?: () => void;
  /** Smaller box and toolbar, for a reply under a comment. */
  compact?: boolean;
}) {
  const [bridge] = useState(() => new Bridge());
  const [suggest, setSuggest] = useState<Suggest | null>(null);
  const [active, setActive] = useState(0);
  useEffect(() =>
    bridge.update(people ?? [], onSubmit, (s, a) => {
      setSuggest(s);
      setActive(a);
    }),
  );
  const pick = (p: MentionPerson) => suggest?.command({ id: p.id, label: p.name });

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
      mentionExtension(bridge),
    ],
    content: value,
    autofocus: autoFocus ? "end" : false,
    editorProps: {
      attributes: {
        "aria-label": label,
        role: "textbox",
        "aria-multiline": "true",
        ...(id ? { id } : {}),
        ...(compact ? { class: "ui-editor-compact" } : {}),
      },
      handleKeyDown: submitOnCtrlEnter(bridge),
    },
    onUpdate: ({ editor: e }) => onChange(e.isEmpty ? "" : e.getHTML()),
  });

  return (
    <div className={cn("ui-editor", compact && "ui-editor-sm")}>
      {editor && !compact && <Toolbar editor={editor} />}
      <EditorContent editor={editor} className="ui-prose" />
      {suggest &&
        suggest.rect &&
        suggest.items.length > 0 &&
        createPortal(
          <ul
            role="listbox"
            aria-label="Mention someone"
            className="fixed z-50 w-64 overflow-hidden rounded-xl border border-ink-200 bg-white p-1 shadow-xl"
            style={{
              left: Math.min(suggest.rect.left, window.innerWidth - 264),
              top: suggest.rect.bottom + 6,
            }}
          >
            {suggest.items.map((p, i) => (
              <li key={p.id} role="option" aria-selected={i === active}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => pick(p)}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm",
                    i === active ? "bg-brand-50 text-ink-900" : "text-ink-700",
                  )}
                >
                  <PersonAvatar id={p.id} name={p.name} size="sm" />
                  <span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>
                  {p.hint && <span className="shrink-0 truncate text-xs text-ink-500">{p.hint}</span>}
                </button>
              </li>
            ))}
          </ul>,
          document.body,
        )}
    </div>
  );
}

/** Live values the editor's callbacks read: the editor is built once, the people and handlers change. */
class Bridge {
  people: MentionPerson[] = [];
  submit: (() => void) | undefined;
  active = 0;
  s: Suggest | null = null;
  set: (s: Suggest | null, active: number) => void = () => undefined;
  update(people: MentionPerson[], submit: (() => void) | undefined, set: Bridge["set"]) {
    this.people = people;
    this.submit = submit;
    this.set = set;
  }
}

/** @mentions: typing @ lists the people (up to 6); arrows move, Enter or Tab picks, Esc closes. */
function submitOnCtrlEnter(b: Bridge) {
  return (_view: unknown, event: KeyboardEvent) => {
    const submit = b.submit;
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && submit) {
      event.preventDefault();
      submit();
      return true;
    }
    return false;
  };
}

function mentionExtension(b: Bridge) {
  const show = (s: Suggest | null, keep = false) => {
    b.s = s;
    if (!keep) b.active = 0;
    b.set(s, b.active);
  };
  const move = (n: number) => {
    const len = b.s?.items.length ?? 0;
    if (!len) return;
    b.active = (b.active + n + len) % len;
    b.set(b.s, b.active);
  };
  return Mention.configure({
    HTMLAttributes: { class: "ui-mention" },
    renderText: ({ node }) => `@${node.attrs.label ?? ""}`,
    suggestion: {
      items: ({ query }) => {
        const q = query.toLowerCase();
        return b.people.filter((p) => p.name.toLowerCase().includes(q)).slice(0, 6);
      },
      render: () => ({
        onStart: (props: SuggestionProps<MentionPerson>) =>
          show({ items: props.items, rect: props.clientRect?.() ?? null, command: props.command }),
        onUpdate: (props: SuggestionProps<MentionPerson>) =>
          show({ items: props.items, rect: props.clientRect?.() ?? null, command: props.command }),
        onKeyDown: ({ event }: SuggestionKeyDownProps) => {
          const s = b.s;
          if (!s?.items.length) return false;
          if (event.key === "ArrowDown") return (move(1), true);
          if (event.key === "ArrowUp") return (move(-1), true);
          if (event.key === "Enter" || event.key === "Tab") {
            const p = s.items[b.active];
            if (p) s.command({ id: p.id, label: p.name });
            return true;
          }
          if (event.key === "Escape") return (show(null), true);
          return false;
        },
        onExit: () => show(null),
      }),
    },
  });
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
