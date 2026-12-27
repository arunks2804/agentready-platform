import { useQuery } from "@tanstack/react-query";
import { Bot, Boxes, ChartNoAxesColumn, Home, Inbox, Cpu, Layers, LogOut, Package, Palette, Plus, Target, Search, Settings, Workflow } from "lucide-react";
import { useEffect, useState } from "react";
import { NavLink, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { CommandPalette } from "./components/CommandPalette";
import { Avatar } from "./components/ui";
import { HomePage } from "./pages/HomePage";
import { InboxPage } from "./pages/InboxPage";
import { NewRunPage } from "./pages/NewRunPage";
import { DesignSystemPage, DesignSystemsPage } from "./pages/DesignSystemPages";
import { DesignBriefPage } from "./pages/DesignBriefPage";
import { CompanyPage, ProductPage, ProductsPage, TechProfilePage, TechProfilesPage } from "./pages/StandardsPages";
import { AgentsPage, BacklogPage, InsightsPage, ServicesPage, SettingsPage } from "./pages/PlatformPages";
import { RunDetailPage } from "./pages/RunDetailPage";
import { RunsPage } from "./pages/RunsPage";
import { typing } from "./keys";
import { useSession } from "./session";
import { ToastProvider } from "./toast";
import { ChatPanelProvider } from "./components/ChatPanel";

export function App() {
  const { api, user, roles, has, demo, logout } = useSession();
  // Keycloak adds its own roles to every user; show only the platform's.
  const shownRoles = roles.filter((r) => !r.startsWith("default-roles-") && r !== "offline_access" && r !== "uma_authorization");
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
        const to = { h: "/", i: "/inbox", r: "/runs", b: "/backlog", s: "/services", a: "/agents", n: "/insights", d: "/design-systems" }[e.key];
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
      <ChatPanelProvider>
      <div className="shell">
        <aside className="side">
          <NavLink to="/" className="brand" aria-label="Shipyard home">
            <span className="brand-mark" aria-hidden>
              s
            </span>
            <span className="brand-name">Shipyard</span>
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
            <NavLink to="/backlog">
              <Layers size={17} aria-hidden /> Backlog
            </NavLink>
            <div className="nav-sec eyebrow">Company</div>
            <NavLink to="/products">
              <Package size={17} aria-hidden /> Products
            </NavLink>
            <NavLink to="/design-systems">
              <Palette size={17} aria-hidden /> Design systems
            </NavLink>
            <NavLink to="/tech-profiles">
              <Cpu size={17} aria-hidden /> Tech profiles
            </NavLink>
            <NavLink to="/company">
              <Target size={17} aria-hidden /> Goals
            </NavLink>
            <div className="nav-sec eyebrow">Platform</div>
            <NavLink to="/services">
              <Boxes size={17} aria-hidden /> Services
            </NavLink>
            <NavLink to="/agents">
              <Bot size={17} aria-hidden /> Agents
            </NavLink>
            <NavLink to="/insights">
              <ChartNoAxesColumn size={17} aria-hidden /> Insights
            </NavLink>
            <NavLink to="/settings">
              <Settings size={17} aria-hidden /> Settings
            </NavLink>
          </nav>
          <div className="side-foot">
            <div className="me">
              <Avatar name={user} ring />
              <div className="grow">
                <div style={{ fontWeight: 600, textTransform: "capitalize" }}>{user}</div>
                <div className="tiny muted">{shownRoles.join(", ") || "no role"}</div>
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
              {!demo && (
                <button type="button" className="tb" aria-label="Log out" title="Log out" onClick={logout}>
                  <LogOut size={16} />
                </button>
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
            <Route path="/backlog" element={<BacklogPage />} />
            <Route path="/services" element={<ServicesPage />} />
            <Route path="/agents" element={<AgentsPage />} />
            <Route path="/insights" element={<InsightsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/design-systems" element={<DesignSystemsPage />} />
            <Route path="/design-systems/new" element={<DesignBriefPage />} />
            <Route path="/design-systems/:id" element={<DesignSystemPage />} />
            <Route path="/products" element={<ProductsPage />} />
            <Route path="/products/:id" element={<ProductPage />} />
            <Route path="/tech-profiles" element={<TechProfilesPage />} />
            <Route path="/tech-profiles/:id" element={<TechProfilePage />} />
            <Route path="/company" element={<CompanyPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
      {palette && <CommandPalette onClose={() => setPalette(false)} />}
      </ChatPanelProvider>
    </ToastProvider>
  );
}
