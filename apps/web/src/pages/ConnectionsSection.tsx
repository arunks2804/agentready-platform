// Settings → Connections: the keys the platform uses. A platform admin adds a key here once; it goes straight into a
// cluster secret that only the service using it can read, and is never shown again. Keys from the macOS Keychain
// (make secrets) still work; a key added here wins over one from the Keychain.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Code2, ExternalLink, Globe, KeyRound, Lock, Map as MapIcon, Sparkles } from "lucide-react";
import { useId, useState } from "react";
import type { Connection, Connections } from "../api/standards";
import { ErrorBox, Skeleton, StatusPill } from "../components/ui";
import { SecTitle } from "../components/views/common";
import { ago } from "../format";
import { useSession } from "../session";
import { useToast } from "../toast";

const GROUPS: { id: Connection["group"]; title: string; icon: typeof KeyRound; about: string }[] = [
  { id: "models", title: "AI models", icon: Sparkles, about: "Used only by the model gateway; agents never see the keys." },
  { id: "search", title: "Web search", icon: Globe, about: "Used only by web-research, for the Research Agent's searches. Without a key, or if it fails, search uses DuckDuckGo." },
  { id: "maps", title: "Map tiles", icon: MapIcon, about: "Used only by platform-api, to fetch map tiles for previews. OpenStreetMap needs no key." },
  { id: "code", title: "Code", icon: Code2, about: "Used only to open pull requests on the product repos." },
];

export function ConnectionsSection() {
  const { api, user } = useSession();
  const qc = useQueryClient();
  // Keyed by the user: what you may change (and the change log) depends on your role.
  const q = useQuery({ queryKey: ["connections", user], queryFn: api.listConnections });
  const apply = (c: Connections) => {
    qc.setQueryData(["connections", user], c);
    void qc.invalidateQueries({ queryKey: ["map-providers"] });
  };
  if (q.isError) return <ErrorBox error={q.error} />;
  const d = q.data;
  return (
    <section className="stack">
      <SecTitle icon={KeyRound} aside={d && !d.can_change && <span className="tiny muted"><Lock size={11} aria-hidden /> {d.managed ? "Only platform admins can change keys" : "Keys come from the Keychain here"}</span>}>
        Connections
      </SecTitle>
      <p className="small muted" style={{ margin: 0 }}>
        Add a key once and it's never shown again, not even to admins. It goes into a cluster secret that only the service using it can read. A key from the Keychain also works; one added here wins.
      </p>
      {!d ? (
        <Skeleton h={180} />
      ) : (
        <>
          {GROUPS.map((g) => (
            <div key={g.id} className="stack" style={{ gap: 8 }}>
              <div className="row" style={{ gap: 8 }}>
                <g.icon size={15} aria-hidden />
                <b className="small">{g.title}</b>
                <span className="tiny muted">{g.about}</span>
              </div>
              <div className="card" style={{ overflow: "hidden" }}>
                {d.connections.filter((c) => c.group === g.id).map((c) => (
                  <ConnectionRow key={c.id} c={c} canChange={d.can_change} managed={d.managed} onChange={apply} />
                ))}
              </div>
            </div>
          ))}
          {d.log.length > 0 && (
            <details className="small">
              <summary>Who changed keys ({d.log.length})</summary>
              <ul className="tiny muted" style={{ margin: "8px 0 0", paddingLeft: 18 }}>
                {[...d.log].reverse().map((l, i) => (
                  <li key={i}>
                    {ago(l.at)}: <b>{l.by}</b> {l.action} the {d.connections.find((c) => c.id === l.connection)?.name ?? l.connection} key{l.note ? `. ${l.note}` : ""}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </section>
  );
}

function SourcePill({ c }: { c: Connection }) {
  if (c.source === "app") return <StatusPill status="pass" label="Key set in the app" />;
  if (c.source === "keychain") return <StatusPill status="pass" label="Key from Keychain" />;
  return <StatusPill status="fail" label="No key" />;
}

function ConnectionRow({ c, canChange, managed, onChange }: { c: Connection; canChange: boolean; managed: boolean; onChange: (d: Connections) => void }) {
  const { api } = useSession();
  const toast = useToast();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState("");
  const [keychain, setKeychain] = useState(false);
  const save = useMutation({
    mutationFn: () => api.setConnection(c.id, key.trim()),
    onSuccess: (d) => {
      setKey("");
      setOpen(false);
      onChange(d);
      toast(`${c.name} key saved`);
    },
    onError: () => setKey(""),
  });
  const remove = useMutation({
    mutationFn: () => api.removeConnection(c.id),
    onSuccess: (d) => {
      onChange(d);
      toast(`${c.name} key removed`);
    },
  });
  const busy = save.isPending || remove.isPending;
  return (
    <div className="conn-row">
      <div className="conn-main">
        <div className="stack" style={{ gap: 2, minWidth: 0 }}>
          <b className="small">{c.name}</b>
          <span className="tiny muted">
            {c.free} · <a href={c.get_key} target="_blank" rel="noreferrer noopener">Get a key <ExternalLink size={10} aria-hidden /></a>
          </span>
          {c.source === "app" && c.set_by && (
            <span className="tiny muted">
              Added by {c.set_by} {c.set_at ? ago(c.set_at) : ""}{c.check?.note ? ` · ${c.check.note}` : ""}
            </span>
          )}
        </div>
        <SourcePill c={c} />
        <div className="row" style={{ gap: 6 }}>
          {canChange && (
            <button type="button" className="btn btn-sm" disabled={busy} aria-expanded={open} onClick={() => setOpen(!open)}>
              {c.source === "app" ? "Replace" : "Add key"}
            </button>
          )}
          {canChange && c.source === "app" && (
            <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => remove.mutate()}>
              Remove
            </button>
          )}
          <button type="button" className="btn btn-sm btn-ghost" aria-expanded={keychain} onClick={() => setKeychain(!keychain)}>
            Use the Keychain
          </button>
        </div>
      </div>
      {open && canChange && (
        <form
          className="conn-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (key.trim()) save.mutate();
          }}
        >
          <label htmlFor={id} className="small">{c.name} key</label>
          <div className="row" style={{ gap: 8 }}>
            <input id={id} className="input mono" type="password" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} placeholder="Paste the key" aria-describedby={`${id}-hint`} />
            <button type="submit" className="btn btn-sm btn-primary" disabled={!key.trim() || busy}>
              {save.isPending ? "Checking…" : "Check and save"}
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => { setKey(""); setOpen(false); }}>Cancel</button>
          </div>
          <span id={`${id}-hint`} className="tiny muted">
            We make one small call to {c.name} to check it, then store it for {c.used_by} only. It's never shown again.
          </span>
          {save.isError && <ErrorBox error={save.error} />}
        </form>
      )}
      {remove.isError && <ErrorBox error={remove.error} />}
      {keychain && (
        <div className="notice small" role="note" style={{ display: "grid", gap: 6, margin: "0 14px 12px" }}>
          <span>On the machine that runs the platform, store the key in the Keychain (it asks for it, so nothing is shown or saved in your shell history), then load it:</span>
          <code className="mono tiny">security add-generic-password -s {c.keychain} -a agentready -w</code>
          <code className="mono tiny">make secrets</code>
          {!managed && <span className="tiny muted">This platform isn't running in its cluster, so keys can only come from the Keychain.</span>}
        </div>
      )}
    </div>
  );
}
