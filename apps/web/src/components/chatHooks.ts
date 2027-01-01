// The chat's data: a page's thread, and sending to it one message at a time.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import type { ChatEntry, ChatSend } from "../api/client";
import { useSession } from "../session";
import { stageNameIn } from "../stages";

/** A stage's name in the run's flow (lean calls the MRD Research), with the story for a story's own stages. */
export const stageLabel = (n: number, flow?: string | null, story?: string | null) => stageNameIn(flow, n) + (story ? ` · ${story}` : "");

export const chatKey = (thread: string) => ["chat", thread];

export function useChat(thread: string) {
  const { api } = useSession();
  return useQuery({ queryKey: chatKey(thread), queryFn: () => api.getChat(thread) });
}

/** Sends messages one at a time: what you type while the agent works waits its turn. */
export function useChatSend(thread: string, onReply?: (e: ChatEntry) => void) {
  const { api } = useSession();
  const qc = useQueryClient();
  const queue = useRef<ChatSend[]>([]);
  const [queued, setQueued] = useState(0);
  const send = useMutation({
    mutationFn: (b: ChatSend) => api.sendChat(thread, b),
    onSuccess: (e) => {
      qc.invalidateQueries({ queryKey: chatKey(thread) });
      onReply?.(e);
    },
  });
  // Once a message is answered, the next one waiting goes.
  const go = (b: ChatSend) =>
    send.mutate(b, {
      onSettled: () => {
        const n = queue.current.shift();
        setQueued(queue.current.length);
        if (n) go(n);
      },
    });
  const push = (b: ChatSend) => {
    if (send.isPending) {
      queue.current.push(b);
      setQueued(queue.current.length);
    } else go(b);
  };
  return { push, pending: send.isPending, queued, error: send.error };
}
