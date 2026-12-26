// What a design system's maps and floor plans are drawn on: built-in offline maps, the team's own uploads (site maps,
// floor plans, GeoJSON), and map providers whose tiles the platform fetches. Previews never reach the network:
// uploads are handed in with the page, and the platform fetches provider tiles and passes them in.
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { CircleAlert, Globe, Image as ImageIcon, KeyRound, Map as MapIcon, Star, Trash2, Upload } from "lucide-react";
import { lazy, Suspense, useMemo, useRef, useState } from "react";
import type { Prototype } from "../api/outputs";
import type { BrandTokens, MapProvider, MapSource } from "../api/standards";
import { SecTitle } from "../components/views/common";
import { Skeleton } from "../components/ui";
import { useSession } from "../session";
import type { Work } from "./DesignSystemPages";

const LazyFrame = lazy(() => import("../prototype/PrototypeFrame").then((m) => ({ default: m.PrototypeFrame })));

export const MAX_UPLOAD = 600 * 1024;
const BUILTINS: { builtin: NonNullable<MapSource["builtin"]>; name: string; use: MapSource["use"]; about: string }[] = [
  { builtin: "sample_site", name: "Sample site (offline)", use: "map", about: "A vehicle yard with roads and buildings, for demos." },
  { builtin: "world", name: "World (offline, Natural Earth)", use: "map", about: "Countries at low detail. Public domain." },
  { builtin: "sample_floor", name: "Sample floor (offline)", use: "floor", about: "An office floor with rooms, 60 by 36 metres." },
];
const KIND_LABEL = { builtin: "Built in", upload: "Your upload", provider: "Map provider" } as const;

export function MapsTab({ work, editable, onChange, onPreview }: { work: Work; editable: boolean; onChange: (p: Partial<Work>) => void; onPreview: () => void }) {
  const { api } = useSession();
  const providersQ = useQuery({ queryKey: ["map-providers"], queryFn: api.mapProviders });
  const maps = work.maps;
  const [sel, setSel] = useState<string>(maps[0]?.id ?? "");
  const shown = maps.find((m) => m.id === sel) ?? maps[0];
  const set = (next: MapSource[]) => onChange({ maps: next });
  const add = (m: MapSource) => {
    set([...maps.filter((x) => x.id !== m.id), m]);
    setSel(m.id);
  };
  const makeDefault = (m: MapSource) => set([m, ...maps.filter((x) => x.id !== m.id)]);
  const isDefault = (m: MapSource) => maps.find((x) => x.use === m.use)?.id === m.id;
  const providers = providersQ.data ?? [];

  return (
    <div className="stack-lg">
      <section className="card card-pad stack" style={{ gap: 8 }}>
        <SecTitle icon={MapIcon}>What maps and floor plans are drawn on</SecTitle>
        <p className="small muted" style={{ margin: 0 }}>
          The first map and the first floor plan are the defaults every preview and prototype uses. Previews have no network: your uploads go in with the page, and for a map provider the platform fetches the tiles and hands them in.
        </p>
      </section>

      <div className="maps-split">
        <div className="stack" style={{ gap: 10 }}>
          {maps.map((m) => (
            <article key={m.id} className={`card card-pad map-src${shown?.id === m.id ? " on" : ""}`}>
              <button type="button" className="map-src-main" onClick={() => setSel(m.id)} aria-pressed={shown?.id === m.id}>
                {m.kind === "provider" ? <Globe size={16} aria-hidden /> : m.kind === "upload" ? <ImageIcon size={16} aria-hidden /> : <MapIcon size={16} aria-hidden />}
                <span className="stack" style={{ gap: 2, minWidth: 0 }}>
                  <b className="small">{m.name}</b>
                  <span className="tiny muted">{KIND_LABEL[m.kind]} · {m.use === "floor" ? "Floor plan" : "Map"}{isDefault(m) ? " · default" : ""}{m.upload?.file ? ` · ${m.upload.file}` : ""}</span>
                </span>
              </button>
              {editable && (
                <span className="row" style={{ gap: 4 }}>
                  {!isDefault(m) && <button type="button" className="btn btn-sm btn-ghost" onClick={() => makeDefault(m)} title={`Use it by default for ${m.use === "floor" ? "floor plans" : "maps"}`}><Star size={14} aria-hidden /> Default</button>}
                  <button type="button" className="btn btn-sm btn-ghost" aria-label={`Remove ${m.name}`} onClick={() => set(maps.filter((x) => x.id !== m.id))}><Trash2 size={14} aria-hidden /></button>
                </span>
              )}
            </article>
          ))}
          {maps.length === 0 && <div className="card card-pad small muted">No map sources. Maps fall back to the built-in world.</div>}
        </div>
        <div className="stack" style={{ gap: 8, minWidth: 0 }}>
          {shown ? <SourcePreview src={shown} brand={work.brand} providers={providers} /> : <div className="card card-pad small muted">Add a source to preview it.</div>}
          <p className="tiny muted" style={{ margin: 0 }}>Map components (markers, routes, heatmaps…) are chosen in Choose components. <button type="button" className="link-btn" onClick={onPreview}>See them in Style components</button></p>
        </div>
      </div>

      {editable && (
        <div className="three-col maps-add">
          <section className="card card-pad stack" style={{ gap: 10 }}>
            <SecTitle icon={MapIcon}>Built-in, offline</SecTitle>
            {BUILTINS.map((b) => {
              const there = maps.some((m) => m.builtin === b.builtin);
              return (
                <div key={b.builtin} className="add-item">
                  <span className="stack" style={{ gap: 2 }}><b className="small">{b.name}</b><span className="tiny muted">{b.about}</span></span>
                  <button type="button" className="btn btn-sm" disabled={there} onClick={() => add({ id: b.builtin, name: b.name, kind: "builtin", use: b.use, builtin: b.builtin, status: "guidance" })}>{there ? "Added" : "Add"}</button>
                </div>
              );
            })}
          </section>
          <UploadCard onAdd={add} taken={new Set(maps.map((m) => m.id))} />
          <section className="card card-pad stack" style={{ gap: 10 }}>
            <SecTitle icon={Globe}>Map providers</SecTitle>
            <p className="tiny muted" style={{ margin: 0 }}>Real streets or satellite. The platform fetches the tiles with a key from your Keychain; the key never reaches the browser or the preview.</p>
            {providersQ.isError && <span className="tiny muted">Couldn't load the providers.</span>}
            {providers.map((p) => <ProviderRow key={p.id} p={p} added={maps.some((m) => m.provider === p.id)} onAdd={() => add({ id: `provider-${p.id}`, name: p.name, kind: "provider", use: "map", provider: p.id, attribution: p.attribution, status: "guidance" })} />)}
          </section>
        </div>
      )}
    </div>
  );
}

function ProviderRow({ p, added, onAdd }: { p: MapProvider; added: boolean; onAdd: () => void }) {
  const [help, setHelp] = useState(false);
  return (
    <div className="stack" style={{ gap: 6 }}>
      <div className="add-item">
        <span className="stack" style={{ gap: 2 }}>
          <b className="small">{p.name}</b>
          <span className="tiny muted">{p.kind === "satellite" ? "Satellite" : p.kind === "light" ? "Light streets" : "Streets"} · {p.ready ? (p.needs_key ? "key set" : "no key needed") : "needs a key"}</span>
        </span>
        {p.ready ? (
          <button type="button" className="btn btn-sm" disabled={added} onClick={onAdd}>{added ? "Added" : "Add"}</button>
        ) : (
          <button type="button" className="btn btn-sm btn-ghost" aria-expanded={help} onClick={() => setHelp(!help)}><KeyRound size={14} aria-hidden /> Add a key</button>
        )}
      </div>
      {p.note && <span className="tiny muted">{p.note}</span>}
      {help && p.keychain && (
        <div className="notice small" role="note" style={{ display: "grid", gap: 6 }}>
          <span>
            A platform admin adds it in <Link to="/settings">Settings → Connections</Link>. It's never shown again. Or, on the machine that runs the platform, use the Keychain:
          </span>
          <code className="mono tiny">security add-generic-password -s {p.keychain} -a agentready -w</code>
          <code className="mono tiny">make secrets</code>
        </div>
      )}
    </div>
  );
}

function UploadCard({ onAdd, taken }: { onAdd: (m: MapSource) => void; taken: Set<string> }) {
  const file = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<{ name: string; type: "image" | "geojson"; data: string; bounds?: [number, number, number, number] } | null>(null);
  const [use, setUse] = useState<MapSource["use"]>("floor");
  const [label, setLabel] = useState("");
  const [size, setSize] = useState({ w: "60", h: "36" });
  const [box, setBox] = useState({ w: "", s: "", e: "", n: "" });
  const [error, setError] = useState<string | null>(null);

  const read = async (f: File) => {
    setError(null);
    setPicked(null);
    if (f.size > MAX_UPLOAD) return setError(`That file is ${Math.round(f.size / 1024)} KB; the limit is ${MAX_UPLOAD / 1024} KB. Simplify or compress it first.`);
    const ext = f.name.toLowerCase().split(".").pop() ?? "";
    if (["geojson", "json"].includes(ext)) {
      const text = await f.text();
      const b = geojsonBounds(text);
      if (!b) return setError("That isn't GeoJSON with coordinates (a Feature, FeatureCollection or geometry).");
      setPicked({ name: f.name, type: "geojson", data: text, bounds: b });
      setUse("map");
    } else if (["png", "jpg", "jpeg", "webp", "svg"].includes(ext)) {
      const data = await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result));
        r.onerror = () => reject(r.error);
        r.readAsDataURL(f);
      });
      if (!/^data:image\/(png|jpeg|webp|svg\+xml);base64,/.test(data)) return setError("Use a PNG, JPEG, WebP or SVG image.");
      setPicked({ name: f.name, type: "image", data });
    } else return setError("Use an image (PNG, JPEG, WebP, SVG) or GeoJSON.");
    setLabel(f.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "));
  };

  const nums = (o: Record<string, string>) => Object.values(o).map(Number);
  const boundsOk = () => {
    const [w, s, e, n] = nums(box);
    return [w, s, e, n].every(Number.isFinite) && w >= -180 && e <= 180 && w < e && s >= -85 && n <= 85 && s < n;
  };
  const sizeOk = () => nums(size).every((v) => Number.isFinite(v) && v > 0 && v <= 5000);
  const ready = !!picked && label.trim() && (picked.type === "geojson" || (use === "floor" ? sizeOk() : boundsOk()));
  const submit = () => {
    if (!picked || !ready) return;
    let id = `upload-${label.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 30) || "map"}`;
    for (let i = 2; taken.has(id); i++) id = id.replace(/-\d+$/, "") + `-${i}`;
    const upload: MapSource["upload"] =
      picked.type === "geojson" ? { type: "geojson", data: picked.data, bounds: picked.bounds, file: picked.name }
      : use === "floor" ? { type: "image", data: picked.data, width_m: Number(size.w), height_m: Number(size.h), file: picked.name }
      : { type: "image", data: picked.data, bounds: nums(box) as [number, number, number, number], file: picked.name };
    onAdd({ id, name: label.trim(), kind: "upload", use: picked.type === "geojson" ? "map" : use, upload, status: "guidance" });
    setPicked(null);
    setLabel("");
    if (file.current) file.current.value = "";
  };
  return (
    <section className="card card-pad stack" style={{ gap: 10 }}>
      <SecTitle icon={Upload}>Your own</SecTitle>
      <p className="tiny muted" style={{ margin: 0 }}>A floor plan or site map (PNG, JPEG, WebP or SVG), or GeoJSON exported from your GIS or geojson.io. Up to {MAX_UPLOAD / 1024} KB.</p>
      <input ref={file} type="file" className="input" accept=".png,.jpg,.jpeg,.webp,.svg,.geojson,.json" aria-label="Choose a file" onChange={(e) => e.target.files?.[0] && void read(e.target.files[0])} />
      {error && <span className="small" role="alert" style={{ color: "var(--rose)" }}><CircleAlert size={13} aria-hidden /> {error}</span>}
      {picked && (
        <div className="stack" style={{ gap: 8 }}>
          <label className="stack" style={{ gap: 4 }}><span className="small" style={{ fontWeight: 500 }}>Name</span><input className="input" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={80} /></label>
          {picked.type === "image" && (
            <>
              <div className="seg seg-sm" role="group" aria-label="What it is">
                <button type="button" aria-pressed={use === "floor"} onClick={() => setUse("floor")}>Floor plan</button>
                <button type="button" aria-pressed={use === "map"} onClick={() => setUse("map")}>Site map</button>
              </div>
              {use === "floor" ? (
                <div className="row" style={{ gap: 8 }}>
                  <label className="stack" style={{ gap: 4 }}><span className="tiny">Width (m)</span><input className="input" inputMode="decimal" value={size.w} onChange={(e) => setSize({ ...size, w: e.target.value })} /></label>
                  <label className="stack" style={{ gap: 4 }}><span className="tiny">Depth (m)</span><input className="input" inputMode="decimal" value={size.h} onChange={(e) => setSize({ ...size, h: e.target.value })} /></label>
                </div>
              ) : (
                <div className="stack" style={{ gap: 4 }}>
                  <span className="tiny muted">Where the image's edges are, in degrees (west, south, east, north).</span>
                  <div className="row" style={{ gap: 6 }}>
                    {(["w", "s", "e", "n"] as const).map((k) => <input key={k} className="input" inputMode="decimal" aria-label={{ w: "West", s: "South", e: "East", n: "North" }[k]} placeholder={{ w: "West", s: "South", e: "East", n: "North" }[k]} value={box[k]} onChange={(e) => setBox({ ...box, [k]: e.target.value })} />)}
                  </div>
                </div>
              )}
            </>
          )}
          {picked.type === "geojson" && <span className="tiny muted">GeoJSON places itself: it covers {picked.bounds!.map((v) => v.toFixed(3)).join(", ")}.</span>}
          <button type="button" className="btn btn-primary btn-sm" disabled={!ready} onClick={submit}>Add {picked.type === "geojson" || use === "map" ? "the map" : "the floor plan"}</button>
        </div>
      )}
    </section>
  );
}

/** [west, south, east, north] of a GeoJSON text, or null if it has no coordinates. */
export function geojsonBounds(text: string): [number, number, number, number] | null {
  let j: unknown;
  try {
    j = JSON.parse(text);
  } catch {
    return null;
  }
  let [w, s, e, n] = [Infinity, Infinity, -Infinity, -Infinity];
  let count = 0;
  const walk = (c: unknown) => {
    if (Array.isArray(c) && typeof c[0] === "number" && typeof c[1] === "number") {
      [w, s, e, n] = [Math.min(w, c[0]), Math.min(s, c[1]), Math.max(e, c[0]), Math.max(n, c[1])];
      count++;
    } else if (Array.isArray(c)) c.forEach(walk);
  };
  const geom = (g: { type?: string; coordinates?: unknown; geometries?: unknown[] } | null | undefined) => {
    if (!g) return;
    if (g.type === "GeometryCollection") (g.geometries as typeof g[] | undefined)?.forEach(geom);
    else walk(g.coordinates);
  };
  const o = j as { type?: string; features?: { geometry?: unknown }[]; geometry?: unknown };
  if (o?.type === "FeatureCollection" && Array.isArray(o.features)) o.features.forEach((f) => geom(f?.geometry as never));
  else if (o?.type === "Feature") geom(o.geometry as never);
  else geom(o as never);
  if (!count || w < -180 || e > 180 || s < -90 || n > 90) return null;
  return [w, s, e, n];
}

function SourcePreview({ src, brand, providers }: { src: MapSource; brand: BrandTokens; providers: MapProvider[] }) {
  const { api } = useSession();
  const [at, setAt] = useState({ lat: "", lon: "" });
  const [look, setLook] = useState<[number, number] | null>(null);
  const p = useMemo(() => mapPreviewPrototype(brand, src, look), [brand, src, look]);
  const prov = src.kind === "provider" ? providers.find((x) => x.id === src.provider) : undefined;
  return (
    <div className="stack" style={{ gap: 8 }}>
      {src.kind === "provider" && (
        <form className="row-wrap" style={{ gap: 6 }} onSubmit={(e) => { e.preventDefault(); const la = Number(at.lat), lo = Number(at.lon); if (Number.isFinite(la) && Number.isFinite(lo) && Math.abs(la) <= 85 && Math.abs(lo) <= 180) setLook([lo, la]); }}>
          <span className="tiny muted">Look at a place:</span>
          <input className="input" style={{ width: 110 }} inputMode="decimal" placeholder="Latitude" aria-label="Latitude" value={at.lat} onChange={(e) => setAt({ ...at, lat: e.target.value })} />
          <input className="input" style={{ width: 110 }} inputMode="decimal" placeholder="Longitude" aria-label="Longitude" value={at.lon} onChange={(e) => setAt({ ...at, lon: e.target.value })} />
          <button type="submit" className="btn btn-sm">Go</button>
        </form>
      )}
      {prov && !prov.ready && <div className="notice small" role="status"><KeyRound size={14} aria-hidden /> {prov.name} has no key yet, so the preview shows the offline world underneath.</div>}
      <Suspense fallback={<Skeleton h={460} r={14} />}>
        <LazyFrame p={p} storageKey={`map-preview:${src.id}`} noData height={460} loadTile={api.mapTile} />
      </Suspense>
    </div>
  );
}

/** A one-screen prototype that shows one map source, with sample layers where they make sense. */
export function mapPreviewPrototype(brand: BrandTokens, src: MapSource, look: [number, number] | null): Prototype {
  const app = `const { html, MapView, FloorPlan, MapMarkers, MapRoute, MapZone, sitePoint } = ui;
const SRC = ${JSON.stringify({ id: src.id, use: src.use, kind: src.kind, builtin: src.builtin ?? null, look })};
ui.app({ title: "Map preview", brand: ${JSON.stringify(brand.logo_text)}, home: "p", nav: [] });
ui.screen("p", { title: "Preview", render() {
  if (SRC.use === "floor") return html\`<${"${FloorPlan}"} source=\${SRC.id} height=\${560}/>\`;
  const P = (pts) => pts.map(([x, y]) => sitePoint(x, y));
  const sample = SRC.kind !== "upload" && !SRC.look;
  const route = P([[-390, 45], [-210, 10], [-210, -140], [-60, -140], [150, -10], [150, 150], [300, 150]]);
  return html\`<${"${MapView}"} source=\${SRC.id} height=\${560} center=\${SRC.look || undefined} zoom=\${SRC.look ? 15 : undefined} fit=\${sample && !SRC.look ? (SRC.builtin === "world" ? undefined : route) : undefined}>
    \${sample && SRC.builtin !== "world" ? html\`<${"${MapZone}"} polygon=\${P([[-160, -230], [-30, -230], [-30, -140], [-160, -140]])} label="Charging" tone="success"/><${"${MapRoute}"} path=\${route} label="Sample route"/><${"${MapMarkers}"} points=\${[{ at: sitePoint(-190, 0), label: "UTV 07", tone: "success" }, { at: sitePoint(150, 150), label: "UTV 12", tone: "warning" }]}/>\` : ""}
  <//>\`;
} });`;
  return {
    foundation: "shadcn",
    theme: brand,
    title: "Map preview",
    brand: brand.logo_text,
    schema_sql: "",
    seed_sql: "",
    app_js: app,
    screens: [],
    try_this: [],
    principles: [],
    map_sources: [src],
  };
}
