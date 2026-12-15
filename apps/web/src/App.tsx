import { useQuery } from "@tanstack/react-query";
import { NavLink, Navigate, Route, Routes } from "react-router-dom";
import { useSession } from "./session";
import { InboxPage } from "./pages/InboxPage";
import { NewRunPage } from "./pages/NewRunPage";
import { RunDetailPage } from "./pages/RunDetailPage";
import { RunsPage } from "./pages/RunsPage";

// The seven areas from docs/design/UX.md. Areas not built yet are shown, disabled, with their phase.
const NAV: { to: string; label: string; phase?: number }[] = [
  { to: "/runs", label: "Runs" },
  { to: "/inbox", label: "Inbox" },
  { to: "/backlog", label: "Backlog", phase: 1 },
  { to: "/services", label: "Services", phase: 2 },
  { to: "/agents", label: "Agents", phase: 1 },
  { to: "/insights", label: "Insights", phase: 5 },
  { to: "/settings", label: "Settings", phase: 1 },
];

export function App() {
  const { api, user, logout } = useSession();
  const inbox = useQuery({ queryKey: ["inbox"], queryFn: api.inbox, refetchInterval: 5000 });
  return (
    <div className="shell">
      <header className="top">
        <span className="logo">AgentReady</span>
        <NavLink className="inbox-pill" to="/inbox" aria-label={`Inbox, ${inbox.data?.length ?? 0} waiting`}>
          Inbox · {inbox.data?.length ?? 0}
        </NavLink>
        <span className="user">{user}</span>
        <button className="btn small" type="button" onClick={logout}>
          Sign out
        </button>
      </header>
      <nav aria-label="Main">
        {NAV.map((n) =>
          n.phase ? (
            <span key={n.to} className="nav-off" title={`Coming in phase ${n.phase}`}>
              {n.label} <small>phase {n.phase}</small>
            </span>
          ) : (
            <NavLink key={n.to} to={n.to}>
              {n.label}
            </NavLink>
          ),
        )}
      </nav>
      <main>
        <Routes>
          <Route path="/" element={<Navigate to="/runs" replace />} />
          <Route path="/runs" element={<RunsPage />} />
          <Route path="/runs/new" element={<NewRunPage />} />
          <Route path="/runs/:runId" element={<RunDetailPage />} />
          <Route path="/inbox" element={<InboxPage />} />
          <Route path="*" element={<p>Page not found.</p>} />
        </Routes>
      </main>
    </div>
  );
}
