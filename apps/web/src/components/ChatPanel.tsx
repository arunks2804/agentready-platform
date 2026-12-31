// The chat on every page: a button at the bottom right opens a side panel. Each page says which chat it is (a product,
// a design system); any other page gets the general chat, which answers questions about what exists and can start a run.
// A run stage fills the panel itself (its questions, the conversation and the box) and opens it from its own bar.
import { MessageCircle, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { useSession } from "../session";
import { PageChat } from "./Chat";
import { ChatPanelCtx, useChatPanel, type Panel, type PageChatConfig } from "./chatPanelContext";

// Roles that can change things (platform-api auth.WorkRoles); Keycloak adds its own default roles to every token.
const WORK_ROLES = ["pm", "design-lead", "tech-lead", "service-owner", "sre", "platform-admin"];

export function ChatPanelProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string | undefined>();
  const [page, setPage] = useState<PageChatConfig | null | "none">(null);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const openWith = useCallback((text: string) => (setDraft(text), setOpen(true)), []);
  const value = useMemo<Panel>(() => ({ open, draft, setOpen: (v) => (setOpen(v), v || setDraft(undefined)), openWith, register: setPage, slot }), [open, draft, openWith, slot]);
  return (
    <ChatPanelCtx.Provider value={value}>
      {children}
      <ChatPanelView page={page} setSlot={setSlot} />
    </ChatPanelCtx.Provider>
  );
}

function ChatPanelView({ page, setSlot }: { page: PageChatConfig | null | "none"; setSlot: (el: HTMLElement | null) => void }) {
  const { open, draft, setOpen } = useChatPanel();
  const { roles } = useSession();
  const { pathname } = useLocation();
  // Close when leaving the page; the conversation stays and is there next time.
  useEffect(() => setOpen(false), [pathname]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open, setOpen]);
  // Some pages open the chat by themselves the first time (New Run: describe it and the form fills in).
  const first = page && page !== "none" && page.openFirstTime ? page.thread : null;
  useEffect(() => {
    if (!first || sessionStorage.getItem(`chat-opened.${first}`)) return;
    sessionStorage.setItem(`chat-opened.${first}`, "1");
    setOpen(true);
  }, [first]); // eslint-disable-line react-hooks/exhaustive-deps
  if (page === "none") return null;
  const c: PageChatConfig = page ?? {
    thread: "general",
    title: "Chat",
    intro: "Ask about anything here: what's waiting for you, which products use a design system, how a run works. To build something new, say what it is and I'll open New Run with it filled in.",
    placeholder: "Ask anything, or describe something to build…",
    canChange: roles.some((r) => WORK_ROLES.includes(r)),
  };
  return (
    <>
      {!open && !c.own && (
        <button type="button" className="chat-fab" onClick={() => setOpen(true)} aria-label={`Open ${c.title.toLowerCase()}`} title="Chat (Esc closes)">
          <MessageCircle size={20} aria-hidden /> <span>Chat</span>
        </button>
      )}
      {open && (
        <aside className="chat-side" role="dialog" aria-modal="false" aria-label={c.title}>
          <header className="chat-side-head">
            <MessageCircle size={16} aria-hidden />
            <b className="grow">{c.title}</b>
            <button type="button" className="tb" aria-label="Close the chat" onClick={() => setOpen(false)}>
              <X size={16} />
            </button>
          </header>
          {c.own ? (
            <div className="chat-side-body chat-side-own" ref={setSlot} />
          ) : (
            <div className="chat-side-body">
              <PageChat key={`${c.thread}|${draft ?? ""}`} bare {...c} initial={draft} />
            </div>
          )}
        </aside>
      )}
    </>
  );
}
