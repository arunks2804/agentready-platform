import { useQuery } from "@tanstack/react-query";
import { CornerDownLeft, Home, Inbox, Plus, Search, Workflow, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useSession } from "../session";
import { StatusPill } from "./ui";

interface Option {
  id: string;
  group: string;
  label: string;
  Icon: LucideIcon;
  to: string;
  hint?: string;
  status?: string;
}

/** ⌘K: jump anywhere or start something, without leaving the keyboard. */
export function CommandPalette({ onClose }: { onClose: () => void }) {
  const { api, has } = useSession();
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const runs = useQuery({ queryKey: ["runs"], queryFn: api.listRuns });

  useEffect(() => input.current?.focus(), []);

  const options = useMemo(() => {
    const all: Option[] = [
      ...(has("pm") ? [{ id: "new", group: "Actions", label: "Start a new run", Icon: Plus, to: "/runs/new", hint: "C" }] : []),
      { id: "home", group: "Go to", label: "Home", Icon: Home, to: "/", hint: "G H" },
      { id: "inbox", group: "Go to", label: "Inbox", Icon: Inbox, to: "/inbox", hint: "G I" },
      { id: "runs", group: "Go to", label: "All runs", Icon: Workflow, to: "/runs", hint: "G R" },
      ...(runs.data ?? []).map((r) => ({ id: r.id, group: "Runs", label: r.title, Icon: Workflow, to: `/runs/${r.id}`, status: r.status })),
    ];
    const t = q.trim().toLowerCase();
    return t ? all.filter((o) => o.label.toLowerCase().includes(t)) : all;
  }, [q, runs.data, has]);

  const go = (o?: Option) => {
    if (!o) return;
    nav(o.to);
    onClose();
  };

  let lastGroup = "";
  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Search and commands" onMouseDown={(e) => e.stopPropagation()}>
        <div className="palette-in">
          <Search size={18} className="muted" aria-hidden />
          <input
            ref={input}
            value={q}
            placeholder="Search runs, or type a command…"
            aria-label="Search"
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={options[i] ? `opt-${options[i].id}` : undefined}
            onChange={(e) => {
              setQ(e.target.value);
              setI(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              else if (e.key === "ArrowDown") {
                e.preventDefault();
                setI((x) => Math.min(x + 1, options.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setI((x) => Math.max(x - 1, 0));
              } else if (e.key === "Enter") go(options[i]);
            }}
          />
          <kbd>Esc</kbd>
        </div>
        <ul className="palette-list" id="palette-list" role="listbox">
          {options.length === 0 && <li className="palette-group muted">Nothing matches “{q}”.</li>}
          {options.map((o, idx) => {
            const head = o.group !== lastGroup;
            lastGroup = o.group;
            return (
              <li key={o.id} role="presentation">
                {head && <div className="palette-group eyebrow">{o.group}</div>}
                <div
                  id={`opt-${o.id}`}
                  role="option"
                  aria-selected={idx === i}
                  className="palette-opt"
                  onMouseEnter={() => setI(idx)}
                  onClick={() => go(o)}
                >
                  <o.Icon aria-hidden />
                  <span className="grow">{o.label}</span>
                  {o.status && <StatusPill status={o.status} />}
                  {o.hint && <kbd>{o.hint}</kbd>}
                </div>
              </li>
            );
          })}
        </ul>
        <div className="palette-foot">
          <span>
            <kbd>↑</kbd> <kbd>↓</kbd> to move
          </span>
          <span>
            <kbd>
              <CornerDownLeft size={10} />
            </kbd>{" "}
            to open
          </span>
        </div>
      </div>
    </div>
  );
}
