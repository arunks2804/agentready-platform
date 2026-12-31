// Demo Settings → Connections. A key is checked for shape and then thrown away: only who set it and when is kept.
import type { Connection, ConnectionLog, Connections } from "../api/standards";

type Base = Omit<Connection, "source" | "set_by" | "set_at" | "check"> & { env: string };
const m = (id: string, name: string, env: string, get_key: string, free: string): Base => ({ id, name, group: "models", used_by: "model-gateway", keychain: `agentready-${id}`, env, get_key, free });
const map = (id: string, name: string, env: string, get_key: string, free: string): Base => ({ id, name, group: "maps", used_by: "platform-api (map previews)", keychain: `agentready-${id}`, env, get_key, free });

export const CONNECTIONS: Base[] = [
  m("nvidia", "NVIDIA NIM", "NVIDIA_NIM_API_KEY", "https://build.nvidia.com", "Free credits for development"),
  m("groq", "Groq", "GROQ_API_KEY", "https://console.groq.com/keys", "Free plan with rate limits"),
  m("anthropic", "Anthropic", "ANTHROPIC_API_KEY", "https://console.anthropic.com", "Paid"),
  m("openai", "OpenAI", "OPENAI_API_KEY", "https://platform.openai.com/api-keys", "Paid"),
  { id: "tavily", name: "Tavily", group: "search", used_by: "web-research (MRD web search; DuckDuckGo when unset or failing)", keychain: "agentready-tavily", env: "TAVILY_API_KEY", get_key: "https://app.tavily.com", free: "1,000 searches a month free, no card" },
  map("maptiler", "MapTiler", "MAPTILER_API_KEY", "https://cloud.maptiler.com/account/keys/", "Free plan, limited requests a month, non-commercial"),
  map("stadia", "Stadia Maps", "STADIA_API_KEY", "https://client.stadiamaps.com", "Free for development and non-commercial use"),
  map("mapbox", "Mapbox", "MAPBOX_ACCESS_TOKEN", "https://account.mapbox.com/access-tokens/", "Free tier a month; check its terms for this use"),
  map("esri", "Esri ArcGIS", "ESRI_API_KEY", "https://location.arcgis.com", "Free tier with a monthly allowance; sharp satellite imagery"),
  map("thunderforest", "Thunderforest", "THUNDERFOREST_API_KEY", "https://manage.thunderforest.com", "Free hobby plan"),
  { id: "github", name: "GitHub", group: "code", used_by: "git-broker in pipeline-worker (code stages; sandboxes never see it)", keychain: "agentready-github", env: "GITHUB_TOKEN", get_key: "https://github.com/settings/personal-access-tokens", free: "Free; use a fine-grained token for the product repos only" },
];

const KEY = /^[A-Za-z0-9._~+/=:-]{8,512}$/;
const fail = (status: number, msg: string) => Object.assign(new Error(msg), { status });

export function createConnections(roles: () => string[], user: () => string) {
  // The demo pretends the NVIDIA and Groq keys came from the Keychain, like the real setup.
  const keychain = new Set(["nvidia", "groq"]);
  const set = new Map<string, { set_by: string; set_at: string; check: Connection["check"] }>();
  const log: ConnectionLog[] = [];
  const admin = () => roles().includes("platform-admin");
  const view = (): Connections => ({
    connections: CONNECTIONS.map(({ env: _env, ...c }) => {
      const s = set.get(c.id);
      return s ? { ...c, source: "app", ...s } : { ...c, source: keychain.has(c.id) ? "keychain" : "none" };
    }),
    log: admin() ? [...log] : [],
    can_change: admin(),
    managed: true,
  });
  return {
    view,
    /** Map providers whose key is set, for the Maps tab. */
    mapReady: () => new Set(CONNECTIONS.filter((c) => c.group === "maps" && set.has(c.id)).map((c) => c.id)),
    put(id: string, key: string): Connections {
      if (!admin()) throw fail(403, "changing keys needs the platform-admin role");
      const c = CONNECTIONS.find((x) => x.id === id);
      if (!c) throw fail(404, "unknown connection");
      if (!KEY.test(key)) throw fail(400, "bad key: a key is 8 to 512 characters with no spaces or line breaks");
      if (/bad|wrong/i.test(key)) throw fail(400, `bad key: ${c.name} refused this key`);
      const at = new Date().toISOString();
      const action = set.has(id) ? "replaced" : "added";
      const note = `Demo mode: the key's shape was checked and the key thrown away; for real, ${c.name} checks it.`;
      set.set(id, { set_by: user(), set_at: at, check: { ok: true, checked: false, note, at } });
      log.push({ at, by: user(), action, connection: id, note });
      return view();
    },
    remove(id: string): Connections {
      if (!admin()) throw fail(403, "changing keys needs the platform-admin role");
      if (!CONNECTIONS.some((x) => x.id === id)) throw fail(404, "unknown connection");
      set.delete(id);
      log.push({ at: new Date().toISOString(), by: user(), action: "removed", connection: id });
      return view();
    },
  };
}
