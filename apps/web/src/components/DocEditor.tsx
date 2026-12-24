// What-you-see-is-what-you-get editing for agent documents (PRD, MRD draft, design doc).
// The document stays Markdown underneath: TipTap reads it and writes it back (@tiptap/markdown).
import { Markdown } from "@tiptap/markdown";
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import { Placeholder } from "@tiptap/extensions";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Bold, Heading2, Heading3, Italic, List, ListOrdered, Pilcrow, Quote, Redo2, Table2, Undo2 } from "lucide-react";

export default function DocEditor({ value, onChange, label }: { value: string; onChange: (md: string) => void; label: string }) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] }, link: false }),
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
      Placeholder.configure({ placeholder: "Write here…" }),
      Markdown,
    ],
    content: value,
    contentType: "markdown",
    autofocus: "start",
    immediatelyRender: true,
    editorProps: { attributes: { class: "doc doc-edit", "aria-label": label, role: "textbox", "aria-multiline": "true" } },
    onUpdate: ({ editor: e }) => onChange(e.getMarkdown()),
  });
  if (!editor) return null;
  return (
    <div className="editor">
      <Toolbar editor={editor} />
      <EditorContent editor={editor} />
    </div>
  );
}

function Toolbar({ editor }: { editor: Editor }) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      h2: e.isActive("heading", { level: 2 }),
      h3: e.isActive("heading", { level: 3 }),
      p: e.isActive("paragraph"),
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      ul: e.isActive("bulletList"),
      ol: e.isActive("orderedList"),
      quote: e.isActive("blockquote"),
      undo: e.can().undo(),
      redo: e.can().redo(),
    }),
  });
  const B = ({ on, label, active, disabled, children }: { on: () => void; label: string; active?: boolean; disabled?: boolean; children: React.ReactNode }) => (
    <button type="button" className="tb" aria-label={label} title={label} aria-pressed={active} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={on}>
      {children}
    </button>
  );
  const c = () => editor.chain().focus();
  return (
    <div className="toolbar" role="toolbar" aria-label="Formatting">
      <B label="Text" active={s.p} on={() => c().setParagraph().run()}>
        <Pilcrow size={16} />
      </B>
      <B label="Heading" active={s.h2} on={() => c().toggleHeading({ level: 2 }).run()}>
        <Heading2 size={16} />
      </B>
      <B label="Subheading" active={s.h3} on={() => c().toggleHeading({ level: 3 }).run()}>
        <Heading3 size={16} />
      </B>
      <span className="tb-sep" />
      <B label="Bold (⌘B)" active={s.bold} on={() => c().toggleBold().run()}>
        <Bold size={16} />
      </B>
      <B label="Italic (⌘I)" active={s.italic} on={() => c().toggleItalic().run()}>
        <Italic size={16} />
      </B>
      <span className="tb-sep" />
      <B label="Bulleted list" active={s.ul} on={() => c().toggleBulletList().run()}>
        <List size={16} />
      </B>
      <B label="Numbered list" active={s.ol} on={() => c().toggleOrderedList().run()}>
        <ListOrdered size={16} />
      </B>
      <B label="Quote" active={s.quote} on={() => c().toggleBlockquote().run()}>
        <Quote size={16} />
      </B>
      <B label="Insert table" on={() => c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}>
        <Table2 size={16} />
      </B>
      <span className="grow" />
      <B label="Undo (⌘Z)" disabled={!s.undo} on={() => c().undo().run()}>
        <Undo2 size={16} />
      </B>
      <B label="Redo (⇧⌘Z)" disabled={!s.redo} on={() => c().redo().run()}>
        <Redo2 size={16} />
      </B>
    </div>
  );
}
