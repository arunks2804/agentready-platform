import { createContext, useContext } from "react";
import type { Api } from "./api/client";

export interface Session {
  user: string;
  roles: string[];
  has: (role: string) => boolean;
  api: Api;
  logout: () => void;
  /** Demo mode only: switch between the test users to see each role's view. */
  demo?: { users: { name: string; role: string }[]; switchUser: (name: string) => void };
}

export const SessionContext = createContext<Session | null>(null);

export function useSession(): Session {
  const s = useContext(SessionContext);
  if (!s) throw new Error("useSession outside SessionProvider");
  return s;
}

export function makeSession(user: string, roles: string[], api: Api, logout: () => void, demo?: Session["demo"]): Session {
  return { user, roles, api, logout, demo, has: (r) => roles.includes(r) || roles.includes("platform-admin") };
}
