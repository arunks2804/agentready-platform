import Keycloak from "keycloak-js";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createApi } from "./api/client";
import { SessionContext, makeSession, type Session } from "./session";

export function SessionProvider({ value, children }: { value: Session; children: ReactNode }) {
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

const keycloak = new Keycloak({ url: `${window.location.origin}/auth`, realm: "agentready", clientId: "agentready-web" });

/** Logs in with Keycloak (authorization code + PKCE) before rendering the app. */
export function KeycloakGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  useEffect(() => {
    keycloak
      .init({ onLoad: "login-required", pkceMethod: "S256", checkLoginIframe: false })
      .then(() => setState("ready"))
      .catch(() => setState("error"));
  }, []);
  const session = useMemo(() => {
    if (state !== "ready") return null;
    const getToken = async () => {
      await keycloak.updateToken(30);
      return keycloak.token!;
    };
    const parsed = keycloak.tokenParsed as { preferred_username?: string; realm_access?: { roles?: string[] } };
    return makeSession(parsed.preferred_username ?? "unknown", parsed.realm_access?.roles ?? [], createApi(getToken), () =>
      keycloak.logout({ redirectUri: window.location.origin }),
    );
  }, [state]);
  if (state === "error") return <p className="page-msg" role="alert">Could not reach the login service. Try reloading the page.</p>;
  if (!session) return <p className="page-msg">Signing in…</p>;
  return <SessionProvider value={session}>{children}</SessionProvider>;
}
