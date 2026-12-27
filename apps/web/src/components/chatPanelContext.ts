// Which chat the current page has, and opening the chat panel from anywhere (see ChatPanel.tsx).
import { createContext, useContext, useEffect } from "react";
import type { EntryContext } from "./Chat";

export interface PageChatConfig {
  thread: string;
  title: string;
  intro: string;
  placeholder: string;
  canChange: boolean;
  ctx?: Partial<EntryContext>;
}

export interface Panel {
  open: boolean;
  draft?: string; // text to start the box with, then cleared
  setOpen: (v: boolean) => void;
  /** open the panel with this text in the box, ready to send */
  openWith: (text: string) => void;
  register: (c: PageChatConfig | null | "none") => void;
}

export const ChatPanelCtx = createContext<Panel | null>(null);

export function useChatPanel(): Panel {
  const c = useContext(ChatPanelCtx);
  if (!c) return { open: false, setOpen: () => {}, openWith: () => {}, register: () => {} }; // outside the app (tests of one component)
  return c;
}

/** Say which chat this page has: a config, or "none" when the page shows its own chat box. */
export function usePageChat(c: PageChatConfig | "none" | null) {
  const { register } = useChatPanel();
  const key = c === null || c === "none" ? String(c) : `${c.thread}|${c.title}|${c.intro}|${c.placeholder}|${c.canChange}|${JSON.stringify(c.ctx ?? {})}`;
  useEffect(() => {
    register(c);
    return () => register(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-register only when the config's values change
  }, [key, register]);
}

