"use client";

/**
 * Rich text editor for content (Tiptap). Deliberately small toolbar: headings, bold, italic, lists,
 * undo/redo. Returns HTML on change. Nothing saves this HTML yet; when content editing lands, the API
 * must sanitise it before storing (KNOWN_ISSUES) and the website must never render it unsanitised.
 */
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Bold, Heading2, Italic, List, ListOrdered, Redo2, Undo2 } from "lucide-react";
import type { ReactNode } from "react";

export function RichTextEditor({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (html: string) => void }) {
  const editor = useEditor({
    extensions: [StarterKit.configure({ heading: { levels: [2] } })],
    content: value,
    immediatelyRender: false, // server-rendered page: create the editor in the browser only
    editorProps: { attributes: { class: "rte-content px-4 py-3 text-[15px] text-ink", "aria-labelledby": `${id}-label`, role: "textbox", "aria-multiline": "true" } },
    onUpdate: ({ editor: e }) => onChange(e.getHTML()),
  });

  const btn = (labelText: string, icon: ReactNode, run: () => void, active?: boolean) => (
    <button type="button" aria-label={labelText} title={labelText} aria-pressed={active} onClick={run} disabled={!editor} className={`inline-flex size-9 items-center justify-center rounded-[10px] text-navy hover:bg-navy/5 ${active ? "bg-navy/10" : ""}`}>
      {icon}
    </button>
  );

  return (
    <div className="grid gap-1.5" data-testid="rich-text-editor">
      <span id={`${id}-label`} className="text-sm font-semibold text-ink">
        {label}
      </span>
      <div className="overflow-hidden rounded-[14px] border border-[rgba(2,63,117,.18)] bg-white focus-within:outline focus-within:outline-2 focus-within:outline-navy">
        <div className="flex flex-wrap gap-1 border-b border-line bg-[#f6f9fc] px-2 py-1.5" role="toolbar" aria-label={`${label} formatting`}>
          {btn("Heading", <Heading2 className="size-4" aria-hidden />, () => editor?.chain().focus().toggleHeading({ level: 2 }).run(), editor?.isActive("heading", { level: 2 }))}
          {btn("Bold", <Bold className="size-4" aria-hidden />, () => editor?.chain().focus().toggleBold().run(), editor?.isActive("bold"))}
          {btn("Italic", <Italic className="size-4" aria-hidden />, () => editor?.chain().focus().toggleItalic().run(), editor?.isActive("italic"))}
          {btn("Bulleted list", <List className="size-4" aria-hidden />, () => editor?.chain().focus().toggleBulletList().run(), editor?.isActive("bulletList"))}
          {btn("Numbered list", <ListOrdered className="size-4" aria-hidden />, () => editor?.chain().focus().toggleOrderedList().run(), editor?.isActive("orderedList"))}
          <span className="mx-1 w-px self-stretch bg-line" aria-hidden />
          {btn("Undo", <Undo2 className="size-4" aria-hidden />, () => editor?.chain().focus().undo().run())}
          {btn("Redo", <Redo2 className="size-4" aria-hidden />, () => editor?.chain().focus().redo().run())}
        </div>
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
