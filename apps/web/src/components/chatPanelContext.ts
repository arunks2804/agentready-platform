// Which chat the current page has, and opening the chat panel from anywhere (see ChatPanel.tsx).
import { createContext, useContext, useEffect, useRef } from "react";
import type { ChatEntry } from "../api/client";
import type { EntryContext } from "./Chat";

export interface PageChatConfig {
  thread: string;
  title: string;
  intro: string;
  placeholder: string;
  canChange: boolean;
  ctx?: Partial<EntryContext>;
  /** called with each reply, such as New Run filling in its form */
  onReply?: (e: ChatEntry) => void;
  noModes?: boolean;
  /** open the panel by itself the first time someone visits the page */
  openFirstTime?: boolean;
  /** the page fills the panel itself (a run stage: its questions, conversation and box), and has its own open button */
  own?: boolean;
}

export interface Panel {
  open: boolean;
  draft?: string; // text to start the box with, then cleared
  setOpen: (v: boolean) => void;
  /** open the panel with this text in the box, ready to send */
  openWith: (text: string) => void;
  register: (c: PageChatConfig | null | "none") => void;
  /** where a page that fills the panel itself renders into, while the panel is open */
  slot: HTMLElement | null;
}

export const ChatPanelCtx = createContext<Panel | null>(null);

export function useChatPanel(): Panel {
  const c = useContext(ChatPanelCtx);
  if (!c) return { open: false, setOpen: () => {}, openWith: () => {}, register: () => {}, slot: null }; // outside the app (tests of one component)
  return c;
}

/** Say which chat this page has: a config, or "none" when the page shows its own chat box. */
export function usePageChat(c: PageChatConfig | "none" | null) {
  const { register } = useChatPanel();
  const latest = useRef(c);
  useEffect(() => {
    latest.current = c;
  });
  const key = c === null || c === "none" ? String(c) : `${c.thread}|${c.title}|${c.intro}|${c.placeholder}|${c.canChange}|${c.noModes}|${c.openFirstTime}|${c.own}|${!!c.onReply}|${JSON.stringify(c.ctx ?? {})}`;
  useEffect(() => {
    const cur = latest.current;
    // The reply handler is read when called, so it always sees the page's latest state.
    register(cur && cur !== "none" && cur.onReply ? { ...cur, onReply: (e) => (latest.current as PageChatConfig | null)?.onReply?.(e) } : cur);
    return () => register(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-register only when the config's values change
  }, [key, register]);
}
