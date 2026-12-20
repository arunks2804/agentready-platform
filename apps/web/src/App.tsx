import { useQuery } from "@tanstack/react-query";
import { Bot, Boxes, ChartNoAxesColumn, Home, Inbox, Layers, Plus, Search, Settings, Workflow } from "lucide-react";
import { useEffect, useState } from "react";
import { NavLink, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { CommandPalette } from "./components/CommandPalette";
import { Avatar } from "./components/ui";
import { HomePage } from "./pages/HomePage";
import { InboxPage } from "./pages/InboxPage";
import { NewRunPage } from "./pages/NewRunPage";
import { RunDetailPage } from "./pages/RunDetailPage";
import { RunsPage } from "./pages/RunsPage";
import { typing } from "./keys";
import { useSession } from "./session";
import { ToastProvider } from "./toast";

const LATER = [
  { label: "Backlog", Icon: Layers },
  { label: "Services", Icon: Boxes },
  { label: "Agents", Icon: Bot },
  { label: "Insights", Icon: ChartNoAxesColumn },
  { label: "Settings", Icon: Settings },
];

export function App() {
  const { api, user, roles, has, demo } = useSession();
  const nav = useNavigate();
  const [palette, setPalette] = useState(false);
  const inbox = useQuery({ queryKey: ["inbox"], queryFn: api.inbox, refetchInterval: 4000 });
  const mine = (inbox.data ?? []).filter((a) => has(a.role)).length;

  useEffect(() => {
    let g = false;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((p) => !p);
        return;
      }
      if (typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (g) {
        g = false;
        const to = { h: "/", i: "/inbox", r: "/runs" }[e.key];
        if (to) nav(to);
        return;
      }
      if (e.key === "g") g = true;
      else if (e.key === "c" && has("pm")) nav("/runs/new");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [nav, has]);

  return (
    <ToastProvider>
      <div className="shell">
        <aside className="side">
          <NavLink to="/" className="brand" aria-label="AgentReady home">
            <span className="brand-mark" aria-hidden>
              a
            </span>
            <span className="brand-name">AgentReady</span>
          </NavLink>
          {has("pm") && (
            <NavLink to="/runs/new" className="btn btn-primary side-new" title="New run (C)">
              <Plus size={16} aria-hidden /> New run <kbd>C</kbd>
            </NavLink>
          )}
          <button type="button" className="search-btn" onClick={() => setPalette(true)}>
            <Search size={15} aria-hidden /> Search or jump to… <kbd>⌘K</kbd>
          </button>
          <nav className="nav" aria-label="Main" style={{ marginTop: 10 }}>
            <NavLink to="/" end>
              <Home size={17} aria-hidden /> Home
            </NavLink>
            <NavLink to="/inbox">
              <Inbox size={17} aria-hidden /> Inbox
              {mine > 0 && (
                <span className="count" aria-label={`${mine} waiting on you`}>
                  {mine}
                </span>
              )}
            </NavLink>
            <NavLink to="/runs" end>
              <Workflow size={17} aria-hidden /> Runs
            </NavLink>
            <div className="nav-sec eyebrow">Coming next</div>
            {LATER.map(({ label, Icon }) => (
              <span key={label} className="off" title="Being built">
                <Icon size={17} aria-hidden /> {label} <span className="soon">soon</span>
              </span>
            ))}
          </nav>
          <div className="side-foot">
            <div className="me">
              <Avatar name={user} ring />
              <div className="grow">
                <div style={{ fontWeight: 600, textTransform: "capitalize" }}>{user}</div>
                <div className="tiny muted">{roles.join(", ") || "no role"}</div>
              </div>
              {demo && (
                <select className="input" style={{ width: 92, padding: "4px 6px", fontSize: 12 }} aria-label="View as" value={user} onChange={(e) => demo.switchUser(e.target.value)}>
                  {demo.users.map((u) => (
                    <option key={u.name} value={u.name}>
                      {u.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
            {demo && <div className="tiny muted" style={{ padding: "0 6px" }}>Demo mode: agents are simulated.</div>}
          </div>
        </aside>
        <main className="main">
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/runs" element={<RunsPage />} />
            <Route path="/runs/new" element={<NewRunPage />} />
            <Route path="/runs/:runId" element={<RunDetailPage />} />
            <Route path="/inbox" element={<InboxPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
      {palette && <CommandPalette onClose={() => setPalette(false)} />}
    </ToastProvider>
  );
}
