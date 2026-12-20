import { useMemo, useState, type ReactNode } from "react";
import { SessionProvider } from "../auth";
import { makeSession } from "../session";
import { createMockApi } from "./mockApi";

// The local test users (deploy/helm/keycloak realm) and their roles.
const USERS = [
  { name: "priya", role: "pm" },
  { name: "tom", role: "tech-lead" },
  { name: "olga", role: "service-owner" },
  { name: "sara", role: "sre" },
  { name: "dana", role: "design-lead" },
  { name: "ada", role: "platform-admin" },
  { name: "val", role: "viewer" },
];
const KEY = "agentready.demo.user";
let current = localStorage.getItem(KEY) ?? "priya";
const api = createMockApi(() => current);

/** Demo mode: no login, simulated agents, and a switch to view the app as each test user. */
export function MockGate({ children }: { children: ReactNode }) {
  const [user, setUser] = useState(current);
  const session = useMemo(() => {
    const role = USERS.find((u) => u.name === user)?.role ?? "viewer";
    const switchUser = (name: string) => {
      current = name;
      localStorage.setItem(KEY, name);
      setUser(name);
    };
    return makeSession(user, [role], api, () => switchUser("priya"), { users: USERS, switchUser });
  }, [user]);
  return <SessionProvider value={session}>{children}</SessionProvider>;
}
