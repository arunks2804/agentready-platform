// Maps, floor plans, charts, live operations and media for prototypes. Drawn as SVG in the sandbox, so they work with
// no network and every part carries a data-slot marker the design system's component styles can reach.
// Colours are CSS variables set on each component's root (map palette, heat scale, series colours), so a style
// option changes them without touching the data.
//
// Coordinates: maps take [longitude, latitude]; floor plans take [x, y] in metres from the plan's top-left corner.
// Base maps come from the design system's map sources: the built-in world (Natural Earth), a sample site, an uploaded
// site map, floor plan or GeoJSON, or map tiles the platform fetches from a provider and hands in (the sandbox
// itself never reaches the network).
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import world110 from "world-atlas/countries-110m.json?raw";
import * as React from "react";
import { cn } from "./components";

export type Pt = [number, number];
type Tone = "default" | "success" | "warning" | "destructive" | "muted";

// ---------- map sources, handed in by the host ----------
export interface MapSource {
  id: string;
  name: string;
  kind: "builtin" | "upload" | "provider";
  use: "map" | "floor";
  builtin?: "world" | "sample_site" | "sample_floor";
  provider?: string;
  attribution?: string;
  upload?: { type: "image" | "geojson"; data: string; bounds?: [number, number, number, number]; width_m?: number; height_m?: number };
}
type TileLoader = (source: string, z: number, x: number, y: number) => Promise<string | null>;
let loadTile: TileLoader = async () => null;
let useSources: () => MapSource[] = () => [];
/** Called once by the foundation: how to ask the host for a tile, and where the design system's map sources live. */
export function configureSpatial(c: { tile: TileLoader; useSources: () => MapSource[] }) {
  loadTile = c.tile;
  useSources = c.useSources;
}
const pickSource = (sources: MapSource[], use: "map" | "floor", id?: string) =>
  (id && sources.find((s) => s.id === id)) || sources.find((s) => s.use === use) || null;

// ---------- the built-in world (Natural Earth 1:110m, public domain) ----------
type Ring = Pt[];
let worldCache: Ring[][] | null = null;
function worldPolygons(): Ring[][] {
  if (worldCache) return worldCache;
  const topo = JSON.parse(world110) as Topology<{ countries: GeometryCollection }>;
  const fc = feature(topo, topo.objects.countries) as unknown as { features: { geometry: { type: string; coordinates: unknown } | null }[] };
  const out: Ring[][] = [];
  for (const f of fc.features) {
    const g = f.geometry;
    if (!g) continue;
    if (g.type === "Polygon") out.push(g.coordinates as Ring[]);
    else if (g.type === "MultiPolygon") for (const p of g.coordinates as Ring[][]) out.push(p);
  }
  return (worldCache = out);
}

// ---------- the sample site: a vehicle yard, so maps have streets-level detail offline ----------
// Built in metres around a centre point, then turned into longitude/latitude.
export const SITE_CENTER: Pt = [4.405, 51.894];
const m2ll = (dx: number, dy: number): Pt => [SITE_CENTER[0] + dx / (111320 * Math.cos((SITE_CENTER[1] * Math.PI) / 180)), SITE_CENTER[1] - dy / 110540];
const rect = (x: number, y: number, w: number, h: number): Ring => [m2ll(x, y), m2ll(x + w, y), m2ll(x + w, y + h), m2ll(x, y + h), m2ll(x, y)];
export const SAMPLE_SITE = {
  boundary: rect(-420, -260, 840, 520),
  water: [m2ll(-700, 260), m2ll(700, 260), m2ll(700, 520), m2ll(-700, 520), m2ll(-700, 260)] as Ring,
  roads: [
    [m2ll(-420, 0), m2ll(420, 0)],
    [m2ll(-200, -260), m2ll(-200, 260)],
    [m2ll(160, -260), m2ll(160, 260)],
    [m2ll(-420, -150), m2ll(-200, -150)],
    [m2ll(160, 140), m2ll(420, 140)],
  ] as Pt[][],
  buildings: [
    { name: "Workshop", ring: rect(-380, -230, 140, 60) },
    { name: "Charging", ring: rect(-150, -220, 110, 70) },
    { name: "Depot", ring: rect(200, -230, 180, 90) },
    { name: "Gate", ring: rect(-410, 30, 40, 30) },
    { name: "Wash bay", ring: rect(200, 170, 90, 60) },
    { name: "Stores", ring: rect(-150, 60, 120, 80) },
  ],
};
/** Points on the sample site, in metres from its centre: handy for demo data. */
export const sitePoint = (dx: number, dy: number) => m2ll(dx, dy);

// ---------- projections ----------
interface View {
  kind: "geo" | "plan";
  width: number;
  height: number;
  /** pixels per metre, roughly, so sizes in metres (a heat radius, a person) scale with zoom */
  ppm: number;
  project: (p: Pt) => Pt;
}
const ViewCtx = React.createContext<View | null>(null);
export const useView = () => React.useContext(ViewCtx);
const TILE = 256;
const mx = (lon: number) => (lon + 180) / 360;
const my = (lat: number) => {
  const s = Math.sin((Math.max(-85.05, Math.min(85.05, lat)) * Math.PI) / 180);
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
};
const unmx = (x: number) => x * 360 - 180;
const unmy = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;
const d = (pts: Pt[], close = false) => (pts.length ? "M" + pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join("L") + (close ? "Z" : "") : "");

function boundsOf(points: Pt[]): [number, number, number, number] | null {
  if (!points.length) return null;
  let [w, s, e, n] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of points) [w, s, e, n] = [Math.min(w, x), Math.min(s, y), Math.max(e, x), Math.max(n, y)];
  return [w, s, e, n];
}
function fitView(b: [number, number, number, number], width: number, height: number, pad = 36) {
  const [w, s, e, n] = b;
  const dx = Math.max(1e-9, mx(e) - mx(w));
  const dy = Math.max(1e-9, my(s) - my(n));
  const z = Math.log2(Math.min((width - pad * 2) / (dx * TILE), (height - pad * 2) / (dy * TILE)));
  return { lon: (w + e) / 2, lat: unmy((my(s) + my(n)) / 2), z: Math.max(0.5, Math.min(19, z)) };
}

// ---------- geojson from an upload ----------
type Geo = { type: string; coordinates?: unknown; geometries?: Geo[] };
interface Feat { geometry: Geo | null; properties?: Record<string, unknown> | null }
function parseGeojson(text: string): Feat[] {
  try {
    const j = JSON.parse(text);
    if (j?.type === "FeatureCollection" && Array.isArray(j.features)) return j.features.slice(0, 5000);
    if (j?.type === "Feature") return [j];
    if (j?.type) return [{ geometry: j }];
  } catch {
    /* not JSON: nothing to draw */
  }
  return [];
}
function geoPoints(g: Geo | null, out: Pt[] = []): Pt[] {
  if (!g) return out;
  const walk = (c: unknown) => {
    if (Array.isArray(c) && typeof c[0] === "number") out.push([c[0], c[1] as number]);
    else if (Array.isArray(c)) c.forEach(walk);
  };
  if (g.type === "GeometryCollection") g.geometries?.forEach((x) => geoPoints(x, out));
  else walk(g.coordinates);
  return out;
}

// ---------- Map ----------
export function MapView({
  label = "Map",
  height = 360,
  center,
  zoom,
  fit,
  source,
  attribution,
  className,
  children,
}: {
  label?: string;
  height?: number;
  center?: Pt;
  zoom?: number;
  /** points to show at the start; the map zooms to fit them */
  fit?: Pt[];
  /** a map source id from the design system; the first map source is used if not given */
  source?: string;
  attribution?: string;
  className?: string;
  children?: React.ReactNode;
}) {
  const sources = useSources();
  const src = pickSource(sources, "map", source);
  const box = React.useRef<HTMLDivElement>(null);
  const [size, setSize] = React.useState({ w: 640, h: height });
  const geo = React.useMemo(() => (src?.upload?.type === "geojson" ? parseGeojson(src.upload.data) : []), [src?.upload?.type, src?.upload?.data]);
  const start = React.useCallback(
    (w: number, h: number) => {
      if (center) return { lon: center[0], lat: center[1], z: zoom ?? 14 };
      const b =
        (fit?.length ? boundsOf(fit) : null) ??
        src?.upload?.bounds ??
        (geo.length ? boundsOf(geo.flatMap((f) => geoPoints(f.geometry))) : null) ??
        (src?.builtin === "sample_site" ? boundsOf(SAMPLE_SITE.boundary) : null);
      return b ? fitView(b, w, h) : { lon: 10, lat: 25, z: Math.log2(w / TILE) };
    },
    [center, zoom, fit, src, geo],
  );
  const [v, setV] = React.useState(() => start(640, height));
  const touched = React.useRef(false);
  React.useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const w = Math.round(e.contentRect.width) || 640;
      setSize({ w, h: height });
      if (!touched.current) setV(start(w, height));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [height, start]);

  const ws = TILE * 2 ** v.z;
  const cx = mx(v.lon) * ws;
  const cy = my(v.lat) * ws;
  const view: View = React.useMemo(
    () => ({
      kind: "geo",
      width: size.w,
      height: size.h,
      ppm: ws / (40075016 * Math.cos((v.lat * Math.PI) / 180)),
      project: ([lon, lat]) => [mx(lon) * ws - cx + size.w / 2, my(lat) * ws - cy + size.h / 2],
    }),
    [ws, cx, cy, size.w, size.h, v.lat],
  );
  const zoomBy = (dz: number, at?: Pt) => {
    touched.current = true;
    setV((o) => {
      const z = Math.max(0.5, Math.min(19, o.z + dz));
      if (!at) return { ...o, z };
      // keep the point under the cursor still
      const s0 = TILE * 2 ** o.z, s1 = TILE * 2 ** z;
      const wx = mx(o.lon) * s0 + (at[0] - size.w / 2), wy = my(o.lat) * s0 + (at[1] - size.h / 2);
      const nx = (wx / s0) * s1 - (at[0] - size.w / 2), ny = (wy / s0) * s1 - (at[1] - size.h / 2);
      return { lon: unmx(nx / s1), lat: unmy(ny / s1), z };
    });
  };
  const panBy = (dx: number, dy: number) => {
    touched.current = true;
    setV((o) => {
      const s = TILE * 2 ** o.z;
      return { ...o, lon: unmx((mx(o.lon) * s - dx) / s), lat: unmy(Math.max(0, Math.min(s, my(o.lat) * s - dy)) / s) };
    });
  };
  const drag = React.useRef<{ x: number; y: number } | null>(null);
  const onWheel = (e: React.WheelEvent) => {
    if (!e.ctrlKey && !e.metaKey && !e.altKey) return; // plain scrolling scrolls the page
    const r = box.current!.getBoundingClientRect();
    zoomBy(e.deltaY < 0 ? 0.5 : -0.5, [e.clientX - r.left, e.clientY - r.top]);
  };
  React.useEffect(() => {
    const el = box.current;
    if (!el) return;
    const stop = (e: WheelEvent) => (e.ctrlKey || e.metaKey || e.altKey) && e.preventDefault();
    el.addEventListener("wheel", stop, { passive: false });
    return () => el.removeEventListener("wheel", stop);
  }, []);

  const attr =
    attribution ??
    (src?.kind === "provider" ? src.attribution : src?.kind === "upload" ? src.name : src?.builtin === "sample_site" ? "Sample site · Natural Earth" : "Natural Earth");
  return (
    <div
      ref={box}
      data-slot="map"
      role="region"
      aria-label={`${label}. Use the arrow keys to move and plus or minus to zoom.`}
      tabIndex={0}
      className={cn("relative w-full touch-none overflow-hidden rounded-lg border border-border outline-none select-none focus-visible:ring-[3px] focus-visible:ring-ring/50", className)}
      style={{ height, background: "var(--map-water)" }}
      onPointerDown={(e) => {
        if ((e.target as Element).closest("button,input,select,a,[data-no-pan]")) return;
        drag.current = { x: e.clientX, y: e.clientY };
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        panBy(e.clientX - drag.current.x, e.clientY - drag.current.y);
        drag.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerUp={() => (drag.current = null)}
      onWheel={onWheel}
      onKeyDown={(e) => {
        const k: Record<string, () => void> = { ArrowLeft: () => panBy(60, 0), ArrowRight: () => panBy(-60, 0), ArrowUp: () => panBy(0, 60), ArrowDown: () => panBy(0, -60), "+": () => zoomBy(1), "=": () => zoomBy(1), "-": () => zoomBy(-1) };
        if (k[e.key] && e.target === e.currentTarget) {
          e.preventDefault();
          k[e.key]();
        }
      }}
    >
      <ViewCtx.Provider value={view}>
        <svg width={size.w} height={size.h} className="absolute inset-0 block" aria-hidden>
          <BaseMap src={src} geo={geo} z={v.z} cx={cx} cy={cy} />
          {children}
        </svg>
        <SpatialOverlays>{children}</SpatialOverlays>
      </ViewCtx.Provider>
      <div data-slot="map-controls" className="absolute top-2 right-2 flex flex-col overflow-hidden rounded-md border border-border bg-background shadow-sm">
        <button type="button" className="flex size-8 cursor-pointer items-center justify-center text-base hover:bg-accent" aria-label="Zoom in" onClick={() => zoomBy(1)}>+</button>
        <button type="button" className="flex size-8 cursor-pointer items-center justify-center border-t border-border text-base hover:bg-accent" aria-label="Zoom out" onClick={() => zoomBy(-1)}>−</button>
        <button type="button" className="flex size-8 cursor-pointer items-center justify-center border-t border-border text-[11px] hover:bg-accent" aria-label="Back to the start" onClick={() => { touched.current = false; setV(start(size.w, size.h)); }}>⟲</button>
      </div>
      <div data-slot="map-attribution" className="absolute right-0 bottom-0 rounded-tl bg-background/80 px-1.5 py-0.5 text-[10px] text-muted-foreground">{attr}</div>
    </div>
  );
}

/** HTML parts of layers (legends, panels) sit above the SVG; layers mark them with `overlay`. */
function SpatialOverlays({ children }: { children?: React.ReactNode }) {
  const out: React.ReactNode[] = [];
  React.Children.forEach(children, (c) => {
    if (React.isValidElement(c) && (c.type as { overlay?: boolean }).overlay) out.push(React.cloneElement(c as React.ReactElement<{ asOverlay?: boolean }>, { asOverlay: true }));
  });
  return <>{out}</>;
}
const isOverlayPass = (p: { asOverlay?: boolean }) => !!p.asOverlay;

function BaseMap({ src, geo, z, cx, cy }: { src: MapSource | null; geo: Feat[]; z: number; cx: number; cy: number }) {
  const v = useView()!;
  const land = React.useMemo(() => {
    if (src?.kind === "upload" && src.use === "map") return null; // the team's own map stands alone
    return worldPolygons().map((poly) => poly.map((ring) => d(ring.map(v.project), true)).join(""));
  }, [v, src]);
  return (
    <g data-slot="map-base">
      {land && <path data-slot="map-land" d={land.join("")} fill="var(--map-land)" stroke="var(--map-border)" strokeWidth={0.6} fillRule="evenodd" />}
      {src?.kind === "provider" && src.provider && <Tiles provider={src.provider} z={z} cx={cx} cy={cy} />}
      {src?.builtin === "sample_site" && <SampleSite />}
      {src?.kind === "upload" && src.upload?.type === "geojson" && <GeoLayer features={geo} />}
      {src?.kind === "upload" && src.upload?.type === "image" && src.upload.bounds && <GeoImage data={src.upload.data} bounds={src.upload.bounds} />}
    </g>
  );
}

function Tiles({ provider, z, cx, cy }: { provider: string; z: number; cx: number; cy: number }) {
  const v = useView()!;
  const tz = Math.max(0, Math.min(19, Math.round(z)));
  const scale = 2 ** (z - tz);
  const n = 2 ** tz;
  const size = TILE * scale;
  const ox = cx - v.width / 2, oy = cy - v.height / 2;
  const [, bump] = React.useReducer((x: number) => x + 1, 0);
  const cache = React.useRef(new Map<string, string | null>());
  const want: [number, number, number][] = [];
  for (let x = Math.floor(ox / size); x <= Math.floor((ox + v.width) / size); x++)
    for (let y = Math.max(0, Math.floor(oy / size)); y <= Math.min(n - 1, Math.floor((oy + v.height) / size)); y++) want.push([x, y, ((x % n) + n) % n]);
  React.useEffect(() => {
    let live = true;
    for (const [, y, wx] of want) {
      const key = `${tz}/${wx}/${y}`;
      if (cache.current.has(key)) continue;
      cache.current.set(key, null);
      void loadTile(provider, tz, wx, y).then((url) => {
        if (!url) return;
        cache.current.set(key, url);
        if (live) bump();
      });
    }
    return () => void (live = false);
  });
  return (
    <g data-slot="map-tiles">
      {want.map(([x, y, wx]) => {
        const url = cache.current.get(`${tz}/${wx}/${y}`);
        return url ? <image key={`${x}/${y}`} href={url} x={x * size - ox} y={y * size - oy} width={size + 0.5} height={size + 0.5} preserveAspectRatio="none" /> : null;
      })}
    </g>
  );
}

function SampleSite() {
  const v = useView()!;
  const P = (r: Pt[]) => r.map(v.project);
  const show = v.ppm > 0.08; // buildings only when zoomed in
  return (
    <g data-slot="map-site">
      <path d={d(P(SAMPLE_SITE.water), true)} fill="var(--map-water)" />
      <path data-slot="map-site-area" d={d(P(SAMPLE_SITE.boundary), true)} fill="var(--map-area)" stroke="var(--map-border)" strokeWidth={1} />
      {SAMPLE_SITE.roads.map((r, i) => (
        <path key={i} data-slot="map-road" d={d(P(r))} fill="none" stroke="var(--map-road)" strokeWidth={Math.max(2, 14 * v.ppm)} strokeLinecap="round" />
      ))}
      {show &&
        SAMPLE_SITE.buildings.map((b) => {
          const [x, y] = v.project(b.ring[0]);
          const [x2, y2] = v.project(b.ring[2]);
          return (
            <g key={b.name}>
              <path data-slot="map-building" d={d(P(b.ring), true)} fill="var(--map-building)" stroke="var(--map-border)" strokeWidth={0.8} />
              {Math.abs(x2 - x) > 46 && <text data-slot="map-text" x={(x + x2) / 2} y={(y + y2) / 2 + 3} textAnchor="middle" fontSize={10} fill="var(--map-text)">{b.name}</text>}
            </g>
          );
        })}
    </g>
  );
}

function GeoLayer({ features }: { features: Feat[] }) {
  const v = useView()!;
  const draw = (g: Geo | null, key: string): React.ReactNode => {
    if (!g) return null;
    const c = g.coordinates as unknown;
    switch (g.type) {
      case "Polygon": return <path key={key} data-slot="map-building" d={(c as Ring[]).map((r) => d(r.map(v.project), true)).join("")} fill="var(--map-area)" stroke="var(--map-border)" fillRule="evenodd" />;
      case "MultiPolygon": return (c as Ring[][]).map((p, i) => draw({ type: "Polygon", coordinates: p }, `${key}-${i}`));
      case "LineString": return <path key={key} data-slot="map-road" d={d((c as Pt[]).map(v.project))} fill="none" stroke="var(--map-road)" strokeWidth={3} strokeLinecap="round" />;
      case "MultiLineString": return (c as Pt[][]).map((l, i) => draw({ type: "LineString", coordinates: l }, `${key}-${i}`));
      case "Point": { const [x, y] = v.project(c as Pt); return <circle key={key} cx={x} cy={y} r={3} fill="var(--map-text)" />; }
      case "GeometryCollection": return g.geometries?.map((x, i) => draw(x, `${key}-${i}`));
      default: return null;
    }
  };
  return <g data-slot="map-upload">{features.map((f, i) => draw(f.geometry, String(i)))}</g>;
}

function GeoImage({ data, bounds }: { data: string; bounds: [number, number, number, number] }) {
  const v = useView()!;
  const [x1, y1] = v.project([bounds[0], bounds[3]]);
  const [x2, y2] = v.project([bounds[2], bounds[1]]);
  return <image data-slot="map-upload" href={data} x={x1} y={y1} width={x2 - x1} height={y2 - y1} preserveAspectRatio="none" />;
}

// ---------- Floor plan: the same layers, in metres ----------
export interface Room { name: string; rect?: [number, number, number, number]; polygon?: Pt[]; tone?: Tone }
export const SAMPLE_FLOOR: { width: number; height: number; rooms: Room[] } = {
  width: 60,
  height: 36,
  rooms: [
    { name: "Entrance", rect: [0, 14, 8, 10] },
    { name: "Lobby", rect: [8, 10, 14, 18] },
    { name: "Open office", rect: [22, 0, 24, 20] },
    { name: "Meeting A", rect: [46, 0, 14, 10] },
    { name: "Meeting B", rect: [46, 10, 14, 10] },
    { name: "Café", rect: [22, 24, 18, 12] },
    { name: "Lifts", rect: [40, 24, 6, 12] },
    { name: "Lab", rect: [46, 20, 14, 16] },
    { name: "Corridor", rect: [8, 20, 38, 4] },
  ],
};
export function FloorPlan({
  label = "Floor plan",
  width = SAMPLE_FLOOR.width,
  depth = SAMPLE_FLOOR.height,
  rooms,
  source,
  height = 360,
  className,
  children,
}: {
  label?: string;
  /** the plan's size in metres */
  width?: number;
  depth?: number;
  rooms?: Room[];
  /** a floor-plan source id from the design system (an uploaded plan); the first one is used if not given */
  source?: string;
  height?: number;
  className?: string;
  children?: React.ReactNode;
}) {
  const sources = useSources();
  const src = pickSource(sources, "floor", source);
  const img = src?.kind === "upload" && src.upload?.type === "image" ? src.upload : null;
  const W = img?.width_m ?? width;
  const H = img?.height_m ?? depth;
  const list = rooms ?? (img ? [] : SAMPLE_FLOOR.rooms);
  const box = React.useRef<HTMLDivElement>(null);
  const [w, setW] = React.useState(640);
  React.useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width) || 640));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const pad = 16;
  const k = Math.min((w - pad * 2) / W, (height - pad * 2) / H);
  const ox = (w - W * k) / 2, oy = (height - H * k) / 2;
  const view: View = React.useMemo(() => ({ kind: "plan", width: w, height, ppm: k, project: ([x, y]) => [ox + x * k, oy + y * k] }), [w, height, k, ox, oy]);
  const P = (pts: Pt[]) => pts.map(view.project);
  return (
    <div ref={box} data-slot="floorplan" role="region" aria-label={label} className={cn("relative w-full overflow-hidden rounded-lg border border-border", className)} style={{ height, background: "var(--fp-bg)" }}>
      <ViewCtx.Provider value={view}>
        <svg width={w} height={height} className="absolute inset-0 block" aria-hidden>
          <defs>
            <pattern id="fp-grid" width={k} height={k} patternUnits="userSpaceOnUse" x={ox} y={oy}>
              <path d={`M${k},0L0,0L0,${k}`} fill="none" stroke="var(--fp-grid)" strokeWidth={0.5} />
            </pattern>
          </defs>
          <rect data-slot="fp-grid" x={ox} y={oy} width={W * k} height={H * k} fill="url(#fp-grid)" />
          {img && <image href={img.data} x={ox} y={oy} width={W * k} height={H * k} preserveAspectRatio="none" />}
          <rect data-slot="fp-outline" x={ox} y={oy} width={W * k} height={H * k} fill="none" stroke="var(--fp-wall)" strokeWidth={2.5} />
          {list.map((r) => {
            const pts: Pt[] = r.polygon ?? (r.rect ? [[r.rect[0], r.rect[1]], [r.rect[0] + r.rect[2], r.rect[1]], [r.rect[0] + r.rect[2], r.rect[1] + r.rect[3]], [r.rect[0], r.rect[1] + r.rect[3]]] : []);
            const c = pts.reduce<Pt>((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length], [0, 0]);
            const [lx, ly] = view.project(c);
            return (
              <g key={r.name}>
                <path data-slot="fp-room" data-tone={r.tone} d={d(P(pts), true)} fill="var(--fp-room)" stroke="var(--fp-wall)" strokeWidth={1.2} />
                <text data-slot="fp-label" x={lx} y={ly + 3} textAnchor="middle" fontSize={10} fill="var(--fp-text)">{r.name}</text>
              </g>
            );
          })}
          {children}
        </svg>
        <SpatialOverlays>{children}</SpatialOverlays>
      </ViewCtx.Provider>
      {src?.kind === "upload" && <div data-slot="map-attribution" className="absolute right-0 bottom-0 rounded-tl bg-background/80 px-1.5 py-0.5 text-[10px] text-muted-foreground">{src.name}</div>}
    </div>
  );
}

// ---------- layers: work on a map and on a floor plan ----------
const toneVar = (t?: Tone) => (t === "success" ? "var(--ds-success)" : t === "warning" ? "var(--ds-warning)" : t === "destructive" ? "var(--ds-destructive)" : t === "muted" ? "var(--ds-muted-foreground)" : "var(--ds-primary)");

export interface MarkerPoint { at: Pt; label?: string; tone?: Tone; id?: string | number }
export function MapMarkers({ points, onPick, selected }: { points: MarkerPoint[]; onPick?: (p: MarkerPoint) => void; selected?: string | number }) {
  const v = useView();
  if (!v) return null;
  // Points closer than a marker's size are drawn as one counted group.
  const groups: { at: Pt; items: MarkerPoint[] }[] = [];
  for (const p of points) {
    const xy = v.project(p.at);
    const g = groups.find((q) => Math.hypot(q.at[0] - xy[0], q.at[1] - xy[1]) < 18);
    if (g) g.items.push(p);
    else groups.push({ at: xy, items: [p] });
  }
  return (
    <g data-slot="map-markers">
      {groups.map((g, i) => {
        const [x, y] = g.at;
        if (g.items.length > 1)
          return (
            <g key={i} data-slot="marker-cluster" transform={`translate(${x},${y})`}>
              <circle r={13} fill="var(--ds-primary)" stroke="var(--ds-background)" strokeWidth={2} />
              <text y={4} textAnchor="middle" fontSize={11} fontWeight={600} fill="var(--ds-primary-foreground)">{g.items.length}</text>
            </g>
          );
        const p = g.items[0];
        const on = selected !== undefined && p.id === selected;
        return (
          <g key={i} data-slot="map-marker" data-tone={p.tone ?? "default"} data-selected={on || undefined} transform={`translate(${x},${y})`} style={{ cursor: onPick ? "pointer" : undefined, color: toneVar(p.tone) }} onClick={onPick ? () => onPick(p) : undefined}>
            <title>{p.label}</title>
            <g data-slot="marker-pin"><path d="M0,0 C-2,-6 -9,-10 -9,-17 a9,9 0 1 1 18,0 C9,-10 2,-6 0,0Z" fill="currentColor" stroke="var(--ds-background)" strokeWidth={1.5} /><circle cy={-17} r={3.2} fill="var(--ds-background)" /></g>
            <circle data-slot="marker-dot" r={6} fill="currentColor" stroke="var(--ds-background)" strokeWidth={2} />
            {on && <circle r={11} fill="none" stroke="currentColor" strokeWidth={2} opacity={0.5} />}
            {p.label && <text data-slot="marker-label" x={12} y={-12} fontSize={11} fontWeight={500} fill="var(--ds-foreground)" stroke="var(--ds-background)" strokeWidth={3} paintOrder="stroke">{p.label}</text>}
          </g>
        );
      })}
    </g>
  );
}

/** A route or trajectory. `progress` (0–1) marks how far along it is, for replays; the rest is drawn lighter. */
export function MapRoute({ path, label, tone, progress, vehicle = true }: { path: Pt[]; label?: string; tone?: Tone; progress?: number; vehicle?: boolean }) {
  const v = useView();
  if (!v || path.length < 2) return null;
  const pts = path.map(v.project);
  const lens = [0];
  for (let i = 1; i < pts.length; i++) lens.push(lens[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = lens[lens.length - 1] || 1;
  const at = (t: number): { p: Pt; i: number } => {
    const L = Math.max(0, Math.min(1, t)) * total;
    let i = 1;
    while (i < lens.length - 1 && lens[i] < L) i++;
    const f = (L - lens[i - 1]) / (lens[i] - lens[i - 1] || 1);
    return { p: [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f], i };
  };
  const done = progress === undefined ? pts : [...pts.slice(0, at(progress).i), at(progress).p];
  const head = progress === undefined ? null : at(progress).p;
  const arrows = [0.2, 0.45, 0.7, 0.92].map((t) => {
    const a = at(t), b = at(Math.min(1, t + 0.01));
    return { p: a.p, deg: (Math.atan2(b.p[1] - a.p[1], b.p[0] - a.p[0]) * 180) / Math.PI };
  });
  const colour = toneVar(tone);
  return (
    <g data-slot="map-route" style={{ color: colour }}>
      <title>{label}</title>
      <path data-slot="route-casing" d={d(pts)} fill="none" stroke="var(--ds-background)" strokeWidth={7} strokeLinejoin="round" strokeLinecap="round" />
      {progress !== undefined && <path data-slot="route-ahead" d={d(pts)} fill="none" stroke="currentColor" strokeOpacity={0.3} strokeWidth={3.5} strokeLinejoin="round" strokeLinecap="round" />}
      <path data-slot="route-line" d={d(done)} fill="none" stroke="currentColor" strokeWidth={3.5} strokeLinejoin="round" strokeLinecap="round" />
      <g data-slot="route-time">
        {pts.slice(1).map((p, i) => (
          <circle key={i} cx={p[0]} cy={p[1]} r={2.2} fill="var(--ds-background)" stroke="currentColor" strokeWidth={1.2} opacity={0.35 + (0.65 * i) / pts.length} />
        ))}
      </g>
      <g data-slot="route-arrows">
        {arrows.map((a, i) => (
          <path key={i} d="M-4,-4 L3,0 L-4,4" transform={`translate(${a.p[0]},${a.p[1]}) rotate(${a.deg})`} fill="none" stroke="var(--ds-background)" strokeWidth={1.8} strokeLinecap="round" />
        ))}
      </g>
      <circle data-slot="route-start" cx={pts[0][0]} cy={pts[0][1]} r={4.5} fill="var(--ds-background)" stroke="currentColor" strokeWidth={2.5} />
      <circle data-slot="route-end" cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r={4.5} fill="currentColor" stroke="var(--ds-background)" strokeWidth={2} />
      {head && vehicle && (
        <g data-slot="route-vehicle" transform={`translate(${head[0]},${head[1]})`}>
          <circle r={8} fill="currentColor" stroke="var(--ds-background)" strokeWidth={2.5} />
          <circle r={2.5} fill="var(--ds-background)" />
        </g>
      )}
    </g>
  );
}

/** A geofence or zone: an area with a name and a meaning (allowed, restricted, a site). */
export function MapZone({ polygon, label, tone }: { polygon: Pt[]; label?: string; tone?: Tone }) {
  const v = useView();
  if (!v || polygon.length < 3) return null;
  const pts = polygon.map(v.project);
  const c = pts.reduce<Pt>((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length], [0, 0]);
  return (
    <g data-slot="map-zone" data-tone={tone ?? "default"} style={{ color: toneVar(tone) }}>
      <title>{label}</title>
      <path data-slot="zone-area" d={d(pts, true)} fill="currentColor" fillOpacity={0.14} stroke="currentColor" strokeWidth={2} strokeDasharray="6 4" />
      {label && <text data-slot="zone-label" x={c[0]} y={c[1]} textAnchor="middle" fontSize={11} fontWeight={600} fill="currentColor" stroke="var(--ds-background)" strokeWidth={3} paintOrder="stroke">{label}</text>}
    </g>
  );
}

/** A heatmap: density of points, with an optional weight each. `radius` is in metres. */
export function MapHeat({ points, radius = 40, label }: { points: [number, number, number?][]; radius?: number; label?: string }) {
  const v = useView();
  if (!v) return null;
  const cell = 8;
  const cols = Math.ceil(v.width / cell), rws = Math.ceil(v.height / cell);
  const grid = new Float32Array(cols * rws);
  const r = Math.max(cell * 1.5, radius * v.ppm);
  const rc = Math.ceil(r / cell);
  for (const [a, b, w = 1] of points) {
    const [x, y] = v.project([a, b]);
    const gx = Math.floor(x / cell), gy = Math.floor(y / cell);
    for (let i = gx - rc; i <= gx + rc; i++)
      for (let j = gy - rc; j <= gy + rc; j++) {
        if (i < 0 || j < 0 || i >= cols || j >= rws) continue;
        const dist = Math.hypot(i * cell + cell / 2 - x, j * cell + cell / 2 - y);
        if (dist < r) grid[j * cols + i] += w * (1 - dist / r) ** 2;
      }
  }
  let max = 0;
  for (const g of grid) max = Math.max(max, g);
  const cells: React.ReactNode[] = [];
  if (max > 0)
    for (let j = 0; j < rws; j++)
      for (let i = 0; i < cols; i++) {
        const t = grid[j * cols + i] / max;
        if (t < 0.06) continue;
        const level = Math.min(6, 1 + Math.floor(t * 6));
        cells.push(<rect key={j * cols + i} x={i * cell} y={j * cell} width={cell} height={cell} fill={`var(--heat-${level})`} />);
      }
  return (
    <g data-slot="map-heat" aria-label={label}>
      <g data-slot="heat-cells">{cells}</g>
    </g>
  );
}

/** People or assets moving: where each is now, and the trail behind them. */
export function MapPeople({ people }: { people: { at: Pt; trail?: Pt[]; tone?: Tone; label?: string }[] }) {
  const v = useView();
  if (!v) return null;
  return (
    <g data-slot="map-people">
      {people.map((p, i) => {
        const [x, y] = v.project(p.at);
        return (
          <g key={i} style={{ color: toneVar(p.tone) }}>
            <title>{p.label}</title>
            {p.trail && p.trail.length > 1 && <path data-slot="person-trail" d={d([...p.trail, p.at].map(v.project))} fill="none" stroke="currentColor" strokeOpacity={0.45} strokeWidth={1.6} strokeDasharray="1 3" strokeLinecap="round" />}
            <circle data-slot="person" cx={x} cy={y} r={4} fill="currentColor" stroke="var(--ds-background)" strokeWidth={1.5} />
          </g>
        );
      })}
    </g>
  );
}

/** Flows between places: how many people (or vehicles) moved from one to another. Width shows the amount. */
export function MapFlows({ flows }: { flows: { from: Pt; to: Pt; value: number; label?: string }[] }) {
  const v = useView();
  if (!v || !flows.length) return null;
  const max = Math.max(...flows.map((f) => f.value));
  return (
    <g data-slot="map-flows">
      {flows.map((f, i) => {
        const [x1, y1] = v.project(f.from), [x2, y2] = v.project(f.to);
        const mxp = (x1 + x2) / 2 - (y2 - y1) * 0.18, myp = (y1 + y2) / 2 + (x2 - x1) * 0.18;
        return (
          <path key={i} data-slot="flow-line" d={`M${x1},${y1} Q${mxp},${myp} ${x2},${y2}`} fill="none" stroke="var(--ds-primary)" strokeOpacity={0.55} strokeWidth={1.5 + (6 * f.value) / max} strokeLinecap="round">
            <title>{f.label ?? `${f.value}`}</title>
          </path>
        );
      })}
    </g>
  );
}

/** A pathway or wayfinding route: the way to walk or drive, with numbered steps. */
export function MapPath({ path, steps, label }: { path: Pt[]; steps?: string[]; label?: string }) {
  const v = useView();
  if (!v || path.length < 2) return null;
  const pts = path.map(v.project);
  const end = pts[pts.length - 1];
  return (
    <g data-slot="map-path">
      <title>{label}</title>
      <path data-slot="path-line" d={d(pts)} fill="none" stroke="var(--ds-link)" strokeWidth={4} strokeDasharray="0 9" strokeLinecap="round" strokeLinejoin="round" />
      {(steps ?? []).slice(0, pts.length).map((s, i) => (
        <g key={i} data-slot="path-step" transform={`translate(${pts[i][0]},${pts[i][1]})`}>
          <title>{s}</title>
          <circle r={8} fill="var(--ds-background)" stroke="var(--ds-link)" strokeWidth={2} />
          <text y={3.5} textAnchor="middle" fontSize={9.5} fontWeight={700} fill="var(--ds-link)">{i + 1}</text>
        </g>
      ))}
      <g data-slot="path-end" transform={`translate(${end[0]},${end[1]})`}>
        <circle r={10} fill="var(--ds-link)" opacity={0.18} />
        <circle r={5} fill="var(--ds-link)" stroke="var(--ds-background)" strokeWidth={2} />
      </g>
    </g>
  );
}

/** What the colours and lines on a map mean; optional layer switches. Sits in a corner of the map. */
export function MapLegend({
  title,
  items = [],
  scale,
  layers,
  onToggle,
  asOverlay,
}: {
  title?: string;
  items?: { label: string; kind: "line" | "dot" | "area" | "path"; tone?: Tone }[];
  scale?: { low: string; high: string; label?: string };
  layers?: { id: string; label: string; on: boolean }[];
  onToggle?: (id: string) => void;
  asOverlay?: boolean;
}) {
  if (!isOverlayPass({ asOverlay })) return null;
  return (
    <div data-slot="map-legend" data-no-pan className="absolute top-2 left-2 grid max-w-[14rem] gap-2 rounded-md border border-border bg-background/95 p-2.5 text-xs shadow-sm">
      {title && <div className="font-medium">{title}</div>}
      {items.map((it) => (
        <div key={it.label} className="flex items-center gap-2" style={{ color: toneVar(it.tone) }}>
          <svg width={18} height={10} aria-hidden>
            {it.kind === "line" ? <path d="M1,5H17" stroke="currentColor" strokeWidth={3} strokeLinecap="round" />
              : it.kind === "path" ? <path d="M1,5H17" stroke="var(--ds-link)" strokeWidth={3} strokeDasharray="0 5" strokeLinecap="round" />
              : it.kind === "area" ? <rect x={1} y={1} width={16} height={8} rx={2} fill="currentColor" fillOpacity={0.2} stroke="currentColor" strokeDasharray="3 2" />
              : <circle cx={9} cy={5} r={4} fill="currentColor" />}
          </svg>
          <span className="text-foreground">{it.label}</span>
        </div>
      ))}
      {scale && (
        <div className="grid gap-1">
          {scale.label && <span className="text-muted-foreground">{scale.label}</span>}
          <div data-slot="legend-scale" className="h-2 rounded-full" style={{ background: "linear-gradient(90deg, var(--heat-1), var(--heat-2), var(--heat-3), var(--heat-4), var(--heat-5), var(--heat-6))" }} />
          <div className="flex justify-between text-muted-foreground"><span>{scale.low}</span><span>{scale.high}</span></div>
        </div>
      )}
      {layers && layers.length > 0 && (
        <div data-slot="legend-layers" className="grid gap-1 border-t border-border pt-2">
          {layers.map((l) => (
            <label key={l.id} className="flex cursor-pointer items-center gap-2">
              <input type="checkbox" className="accent-[var(--ds-primary)]" checked={l.on} onChange={() => onToggle?.(l.id)} />
              {l.label}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
MapLegend.overlay = true;

/** Play back what happened over a period: a scrubber, play and pause, speed, and the events along the way. */
export function ReplayTimeline({
  start,
  end,
  value,
  onChange,
  events = [],
  label = "Replay",
}: {
  start: string;
  end: string;
  /** 0 to 1 */
  value: number;
  onChange: (v: number) => void;
  events?: { at: number; label: string; tone?: Tone }[];
  label?: string;
}) {
  const [playing, setPlaying] = React.useState(false);
  const [speed, setSpeed] = React.useState(1);
  const val = React.useRef(value);
  val.current = value;
  React.useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => {
      const n = val.current + 0.005 * speed;
      onChange(n >= 1 ? 1 : n);
      if (n >= 1) setPlaying(false);
    }, 50);
    return () => clearInterval(t);
  }, [playing, speed, onChange]);
  const t0 = new Date(start).getTime(), t1 = new Date(end).getTime();
  const now = new Date(t0 + (t1 - t0) * value);
  const clock = (dt: Date) => (isNaN(dt.getTime()) ? "" : dt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }));
  return (
    <div data-slot="replay" className="grid gap-2 rounded-lg border border-border bg-background p-3">
      <div className="flex items-center gap-3">
        <button type="button" data-slot="replay-play" className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-primary text-primary-foreground" aria-label={playing ? "Pause" : "Play"} onClick={() => { if (value >= 1) onChange(0); setPlaying(!playing); }}>
          {playing ? <svg width={12} height={12} aria-hidden><rect x={1} y={1} width={3.5} height={10} fill="currentColor" /><rect x={7.5} y={1} width={3.5} height={10} fill="currentColor" /></svg> : <svg width={12} height={12} aria-hidden><path d="M2,1 L11,6 L2,11Z" fill="currentColor" /></svg>}
        </button>
        <div className="relative flex-1">
          <input type="range" min={0} max={1000} value={Math.round(value * 1000)} onChange={(e) => onChange(Number(e.target.value) / 1000)} aria-label={`${label}: ${clock(now)}`} className="w-full accent-[var(--ds-primary)]" data-slot="replay-scrubber" />
          <div data-slot="replay-events" className="pointer-events-none absolute inset-x-0 -bottom-1.5 h-2">
            {events.map((e, i) => (
              <span key={i} title={e.label} className="absolute top-0 size-2 -translate-x-1/2 rounded-full" style={{ left: `${e.at * 100}%`, background: toneVar(e.tone ?? "warning") }} />
            ))}
          </div>
        </div>
        <span className="w-12 text-right font-mono text-xs tabular-nums">{clock(now)}</span>
        <select data-slot="replay-speed" className="h-8 rounded-md border border-border bg-background px-1.5 text-xs" value={speed} onChange={(e) => setSpeed(Number(e.target.value))} aria-label="Speed">
          {[1, 2, 4, 8].map((s) => <option key={s} value={s}>{s}×</option>)}
        </select>
      </div>
      <div className="flex justify-between text-xs text-muted-foreground"><span>{clock(new Date(t0))}</span><span>{clock(new Date(t1))}</span></div>
    </div>
  );
}

// ---------- charts ----------
const SERIES = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)"];
function useWidth(initial = 520) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [w, setW] = React.useState(initial);
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width) || initial));
    ro.observe(el);
    return () => ro.disconnect();
  }, [initial]);
  return [ref, w] as const;
}
const nice = (max: number) => {
  if (max <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((x) => x >= max) ?? max;
};
const num = (n: number) => (Math.abs(n) >= 1000 ? new Intl.NumberFormat("en-GB", { notation: "compact", maximumFractionDigits: 1 }).format(n) : String(Math.round(n * 10) / 10));

/** A line chart over time: up to four series, with a hover readout. */
export function LineChart({ labels, series, unit = "", height = 220, label }: { labels: string[]; series: { name: string; values: number[] }[]; unit?: string; height?: number; label?: string }) {
  const [ref, w] = useWidth();
  const [hover, setHover] = React.useState<number | null>(null);
  const L = 40, R = 12, T = 12, B = 26;
  const max = nice(Math.max(1, ...series.flatMap((s) => s.values)));
  const x = (i: number) => L + (i * (w - L - R)) / Math.max(1, labels.length - 1);
  const y = (val: number) => T + (1 - val / max) * (height - T - B);
  const list = series.slice(0, 4);
  return (
    <div ref={ref} data-slot="line-chart" className="relative grid gap-2">
      {list.length > 1 && (
        <div data-slot="chart-legend" className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
          {list.map((s, i) => <span key={s.name} className="flex items-center gap-1.5"><span className="h-0.5 w-3 rounded" style={{ background: SERIES[i] }} />{s.name}</span>)}
        </div>
      )}
      <svg width={w} height={height} role="img" aria-label={label ?? list.map((s) => s.name).join(", ")} onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const i = Math.round(((e.clientX - r.left - L) / (w - L - R)) * (labels.length - 1));
          setHover(i >= 0 && i < labels.length ? i : null);
        }}>
        <g data-slot="chart-grid">
          {[0, 0.5, 1].map((f) => (
            <g key={f}>
              <line x1={L} x2={w - R} y1={y(max * f)} y2={y(max * f)} stroke="var(--ds-border)" />
              <text x={L - 6} y={y(max * f) + 3.5} textAnchor="end" fontSize={10} fill="var(--ds-muted-foreground)">{num(max * f)}</text>
            </g>
          ))}
        </g>
        {labels.map((l, i) => (i % Math.ceil(labels.length / 8) === 0 || i === labels.length - 1) && <text key={i} x={x(i)} y={height - 8} textAnchor="middle" fontSize={10} fill="var(--ds-muted-foreground)">{l}</text>)}
        {list.map((s, si) => {
          const pts: Pt[] = s.values.map((val, i) => [x(i), y(val)]);
          return (
            <g key={s.name} style={{ color: SERIES[si] }}>
              {si === 0 && <path data-slot="chart-area" d={`${d(pts)}L${x(s.values.length - 1)},${y(0)}L${x(0)},${y(0)}Z`} fill="currentColor" fillOpacity={0.1} />}
              <path data-slot="chart-line" d={d(pts)} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              <g data-slot="chart-points">{pts.map(([px, py], i) => <circle key={i} cx={px} cy={py} r={3} fill="var(--ds-background)" stroke="currentColor" strokeWidth={2} />)}</g>
            </g>
          );
        })}
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={T} y2={height - B} stroke="var(--ds-muted-foreground)" strokeDasharray="3 3" />}
      </svg>
      {hover !== null && (
        <div data-slot="chart-tooltip" className="pointer-events-none absolute top-6 rounded-md border border-border bg-popover px-2.5 py-1.5 text-xs shadow-md" style={{ left: Math.min(w - 140, x(hover) + 10) }}>
          <div className="font-medium">{labels[hover]}</div>
          {list.map((s, i) => <div key={s.name} className="flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: SERIES[i] }} />{s.name}: <b className="font-medium">{num(s.values[hover] ?? 0)}{unit && ` ${unit}`}</b></div>)}
        </div>
      )}
    </div>
  );
}

/** A bar chart: one measure across categories. */
export function BarChart({ labels, values, unit = "", height = 200, label }: { labels: string[]; values: number[]; unit?: string; height?: number; label?: string }) {
  const [ref, w] = useWidth();
  const [hover, setHover] = React.useState<number | null>(null);
  const L = 40, R = 8, T = 10, B = 24;
  const max = nice(Math.max(1, ...values));
  const bw = (w - L - R) / Math.max(1, values.length);
  const y = (val: number) => T + (1 - val / max) * (height - T - B);
  return (
    <div ref={ref} data-slot="bar-chart" className="relative">
      <svg width={w} height={height} role="img" aria-label={label ?? "Bar chart"} onMouseLeave={() => setHover(null)}>
        <g data-slot="chart-grid">
          {[0, 0.5, 1].map((f) => (
            <g key={f}>
              <line x1={L} x2={w - R} y1={y(max * f)} y2={y(max * f)} stroke="var(--ds-border)" />
              <text x={L - 6} y={y(max * f) + 3.5} textAnchor="end" fontSize={10} fill="var(--ds-muted-foreground)">{num(max * f)}</text>
            </g>
          ))}
        </g>
        {values.map((val, i) => (
          <g key={i} onMouseEnter={() => setHover(i)}>
            <rect x={L + i * bw} y={T} width={bw} height={height - T - B} fill="transparent" />
            <rect data-slot="chart-bar" x={L + i * bw + bw * 0.18} y={y(val)} width={bw * 0.64} height={Math.max(0, y(0) - y(val))} rx={4} fill={hover === i ? "var(--chart-1-strong)" : "var(--chart-1)"} />
            <text x={L + i * bw + bw / 2} y={height - 8} textAnchor="middle" fontSize={10} fill="var(--ds-muted-foreground)">{labels[i]}</text>
          </g>
        ))}
      </svg>
      {hover !== null && (
        <div data-slot="chart-tooltip" className="pointer-events-none absolute top-1 rounded-md border border-border bg-popover px-2.5 py-1.5 text-xs shadow-md" style={{ left: Math.min(w - 110, L + hover * bw + bw * 0.7) }}>
          {labels[hover]}: <b className="font-medium">{num(values[hover])}{unit && ` ${unit}`}</b>
        </div>
      )}
    </div>
  );
}

/** A small trend line with no axes, next to a number. */
export function Sparkline({ values, tone, width = 96, height = 28, label }: { values: number[]; tone?: Tone; width?: number; height?: number; label?: string }) {
  const min = Math.min(...values), max = Math.max(...values);
  const pts: Pt[] = values.map((v, i) => [2 + (i * (width - 4)) / Math.max(1, values.length - 1), 2 + (1 - (v - min) / (max - min || 1)) * (height - 4)]);
  return (
    <svg data-slot="sparkline" width={width} height={height} role="img" aria-label={label ?? `Trend from ${num(values[0])} to ${num(values[values.length - 1])}`} style={{ color: tone ? toneVar(tone) : "var(--chart-1)" }}>
      <path data-slot="spark-area" d={`${d(pts)}L${width - 2},${height}L2,${height}Z`} fill="currentColor" fillOpacity={0.12} />
      <path data-slot="spark-line" d={d(pts)} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinejoin="round" />
      <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r={2.2} fill="currentColor" />
    </svg>
  );
}

/** A sensor reading against its safe range: a ring or a bar, coloured by the thresholds. */
export function Gauge({ label, value, min = 0, max = 100, unit = "", warn, danger }: { label: string; value: number; min?: number; max?: number; unit?: string; warn?: number; danger?: number }) {
  const t = Math.max(0, Math.min(1, (value - min) / (max - min || 1)));
  const state = danger !== undefined && value >= danger ? "destructive" : warn !== undefined && value >= warn ? "warning" : "success";
  const word = state === "destructive" ? "Too high" : state === "warning" ? "High" : "Normal";
  const a0 = Math.PI * 0.75, a1 = a0 + Math.PI * 1.5 * t, R = 34;
  const arc = (from: number, to: number) => `M${40 + R * Math.cos(from)},${40 + R * Math.sin(from)} A${R},${R} 0 ${to - from > Math.PI ? 1 : 0} 1 ${40 + R * Math.cos(to)},${40 + R * Math.sin(to)}`;
  return (
    <div data-slot="gauge" data-state={state} className="grid w-fit justify-items-center gap-1" style={{ color: `var(--gauge-${state})` }}>
      <svg data-slot="gauge-ring" width={80} height={70} role="img" aria-label={`${label}: ${value} ${unit}, ${word}`}>
        <path d={arc(a0, a0 + Math.PI * 1.5)} fill="none" stroke="var(--ds-muted)" strokeWidth={7} strokeLinecap="round" />
        <path d={arc(a0, Math.max(a0 + 0.01, a1))} fill="none" stroke="currentColor" strokeWidth={7} strokeLinecap="round" />
        <text x={40} y={44} textAnchor="middle" fontSize={15} fontWeight={600} fill="var(--ds-foreground)">{num(value)}</text>
        <text x={40} y={58} textAnchor="middle" fontSize={9} fill="var(--ds-muted-foreground)">{unit}</text>
      </svg>
      <div data-slot="gauge-bar" className="hidden w-40 gap-1">
        <div className="flex items-baseline justify-between"><b className="text-lg font-semibold text-foreground">{num(value)}</b><span className="text-xs text-muted-foreground">{unit}</span></div>
        <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-current" style={{ width: `${t * 100}%` }} /></div>
      </div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div data-slot="gauge-state" className="text-xs font-medium">{word}</div>
    </div>
  );
}

// ---------- live operations ----------
export function LiveStatus({ text, live = true, updated }: { text: string; live?: boolean; updated?: string }) {
  return (
    <div data-slot="live-status" data-live={live || undefined} className="inline-flex items-center gap-2 rounded-full border border-border bg-background px-3 py-1 text-xs">
      <span data-slot="live-dot" className={cn("size-2 rounded-full", live ? "animate-pulse bg-success" : "bg-muted-foreground")} aria-hidden />
      <b className="font-medium">{live ? "Live" : "Paused"}</b>
      <span className="text-muted-foreground">{text}{updated ? ` · updated ${updated}` : ""}</span>
    </div>
  );
}

export function LiveFeed({ items, label = "Live events" }: { items: { time: string; title: string; detail?: string; tone?: Tone; fresh?: boolean }[]; label?: string }) {
  return (
    <ol data-slot="live-feed" aria-label={label} aria-live="polite" className="grid divide-y divide-border rounded-lg border border-border">
      {items.map((it, i) => (
        <li key={i} data-slot="feed-item" data-fresh={it.fresh || undefined} className="flex gap-3 px-3 py-2.5 text-sm">
          <span data-slot="feed-time" className="w-12 shrink-0 pt-0.5 font-mono text-xs text-muted-foreground tabular-nums">{it.time}</span>
          <span className="mt-1.5 size-2 shrink-0 rounded-full" style={{ background: toneVar(it.tone ?? "muted") }} aria-hidden />
          <span className="grid min-w-0 gap-0.5">
            <span className="font-medium">{it.title}</span>
            {it.detail && <span data-slot="feed-detail" className="text-xs text-muted-foreground">{it.detail}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function DeviceCard({ name, kind, status, battery, signal, facts = [], updated }: { name: string; kind?: string; status: { label: string; tone: Tone }; battery?: number; signal?: number; facts?: { label: string; value: string }[]; updated?: string }) {
  return (
    <div data-slot="device-card" className="grid gap-3 rounded-lg border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="grid gap-0.5">
          <b className="font-medium">{name}</b>
          {kind && <span className="text-xs text-muted-foreground">{kind}</span>}
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-md border border-border px-2 py-0.5 text-xs font-medium" style={{ color: toneVar(status.tone) }}>
          <span className="size-1.5 rounded-full bg-current" aria-hidden />{status.label}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-4 text-xs">
        {battery !== undefined && (
          <span data-slot="device-battery" className="flex items-center gap-1.5" aria-label={`Battery ${battery}%`}>
            <span className="relative h-2.5 w-6 rounded-[3px] border border-foreground/60"><span className="absolute inset-0.5 rounded-[1px]" style={{ width: `calc(${battery}% - 4px)`, background: battery < 20 ? "var(--ds-destructive)" : battery < 40 ? "var(--ds-warning)" : "var(--ds-success)" }} /></span>
            {battery}%
          </span>
        )}
        {signal !== undefined && (
          <span data-slot="device-signal" className="flex items-end gap-0.5" aria-label={`Signal ${signal} of 4`}>
            {[1, 2, 3, 4].map((b) => <span key={b} className="w-1 rounded-sm" style={{ height: 3 + b * 2.5, background: b <= signal ? "var(--ds-foreground)" : "var(--ds-border)" }} />)}
          </span>
        )}
        {updated && <span className="text-muted-foreground">Updated {updated}</span>}
      </div>
      {facts.length > 0 && (
        <dl data-slot="device-facts" className="grid grid-cols-2 gap-x-4 gap-y-1.5 border-t border-border pt-3 text-xs">
          {facts.map((f) => <div key={f.label}><dt className="text-muted-foreground">{f.label}</dt><dd className="font-medium">{f.value}</dd></div>)}
        </dl>
      )}
    </div>
  );
}

const SEV: Record<string, { tone: Tone; word: string }> = { critical: { tone: "destructive", word: "Critical" }, serious: { tone: "destructive", word: "Serious" }, warning: { tone: "warning", word: "Warning" }, info: { tone: "muted", word: "Info" } };
export function AlertStream({ alerts, onAck }: { alerts: { id: string | number; severity: "critical" | "serious" | "warning" | "info"; title: string; where?: string; time: string; acked?: boolean }[]; onAck?: (id: string | number) => void }) {
  return (
    <ul data-slot="alert-stream" className="grid gap-2" aria-live="assertive">
      {alerts.map((a) => (
        <li key={a.id} data-slot="stream-alert" data-severity={a.severity} data-acked={a.acked || undefined} className="flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-2.5 text-sm" style={{ color: toneVar(SEV[a.severity].tone) }}>
          <span data-slot="alert-bar" className="h-8 w-1 shrink-0 rounded-full bg-current" aria-hidden />
          <span data-slot="alert-badge" className="shrink-0 rounded-md border border-current px-1.5 py-0.5 text-[11px] font-semibold">{SEV[a.severity].word}</span>
          <span className="grid min-w-0 flex-1 gap-0.5 text-foreground">
            <span className="font-medium">{a.title}</span>
            <span className="text-xs text-muted-foreground">{[a.where, a.time].filter(Boolean).join(" · ")}</span>
          </span>
          {onAck && (a.acked ? <span className="text-xs text-muted-foreground">Acknowledged</span> : <button type="button" className="h-7 cursor-pointer rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground hover:bg-accent" onClick={() => onAck(a.id)}>Acknowledge</button>)}
        </li>
      ))}
    </ul>
  );
}

// ---------- media ----------
/** A camera or video feed. The sandbox has no network, so it shows a stand-in frame with the feed's details. */
export function CameraTile({ name, status = "Live", time, tone = "destructive" }: { name: string; status?: string; time?: string; tone?: Tone }) {
  return (
    <figure data-slot="camera" className="relative aspect-video w-full overflow-hidden rounded-lg border border-border bg-[#111827]">
      <svg viewBox="0 0 160 90" className="absolute inset-0 size-full opacity-40" aria-hidden preserveAspectRatio="none">
        <path d="M0,70 L50,48 L80,58 L120,38 L160,52 L160,90 L0,90Z" fill="#374151" /><path d="M0,80 L160,64" stroke="#4b5563" strokeWidth={2} />
      </svg>
      <span data-slot="camera-status" className="absolute top-2 left-2 inline-flex items-center gap-1.5 rounded bg-black/60 px-1.5 py-0.5 text-[11px] font-semibold text-white">
        <span className="size-1.5 rounded-full" style={{ background: toneVar(tone) }} aria-hidden />{status}
      </span>
      {time && <span data-slot="camera-time" className="absolute top-2 right-2 rounded bg-black/60 px-1.5 py-0.5 font-mono text-[11px] text-white">{time}</span>}
      <figcaption data-slot="camera-name" className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-2.5 pt-6 pb-2 text-xs font-medium text-white">{name}</figcaption>
    </figure>
  );
}

export function Snapshots({ items, onOpen }: { items: { caption: string; time?: string }[]; onOpen?: (i: number) => void }) {
  return (
    <div data-slot="snapshots" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {items.map((s, i) => (
        <button key={i} type="button" data-slot="snapshot" className="grid cursor-pointer gap-1.5 text-left" onClick={() => onOpen?.(i)}>
          <span className="block aspect-[4/3] rounded-md border border-border" style={{ background: `linear-gradient(${135 + i * 40}deg, var(--ds-muted), var(--ds-accent))` }} aria-hidden />
          <span className="text-xs font-medium">{s.caption}</span>
          {s.time && <span className="text-[11px] text-muted-foreground">{s.time}</span>}
        </button>
      ))}
    </div>
  );
}

/** The default colours: base map, floor plan, heat scale and chart series. Style options override these. */
export const SPATIAL_CSS = `
[data-slot="map"]{--map-water:#dbe7ef;--map-land:#f3f1ec;--map-border:#cfcac0;--map-area:#eceae4;--map-road:#ffffff;--map-building:#dedad1;--map-text:#57534e}
[data-slot="floorplan"]{--fp-bg:var(--ds-background);--fp-room:color-mix(in srgb,var(--ds-muted) 70%,transparent);--fp-wall:color-mix(in srgb,var(--ds-foreground) 55%,transparent);--fp-grid:var(--ds-border);--fp-text:var(--ds-muted-foreground)}
[data-slot="map"],[data-slot="floorplan"],[data-slot="map-legend"]{--heat-1:#fde725;--heat-2:#7ad151;--heat-3:#22a884;--heat-4:#2a788e;--heat-5:#414487;--heat-6:#440154}
[data-slot="map-heat"]{opacity:.7}
[data-slot="heat-cells"]{filter:blur(5px)}
[data-slot="marker-dot"]{display:none}
[data-slot="route-time"]{display:none}
[data-slot="chart-points"]{display:none}
:root{--chart-1:var(--ds-chart-1,var(--ds-primary));--chart-1-strong:color-mix(in srgb,var(--chart-1) 80%,black);--chart-2:var(--ds-chart-2,#d55e00);--chart-3:var(--ds-chart-3,#009e73);--chart-4:var(--ds-chart-4,#cc79a7);--chart-5:var(--ds-chart-5,#0072b2);--chart-6:var(--ds-chart-6,#8a6d00)}
[data-slot="gauge"]{--gauge-success:var(--ds-success);--gauge-warning:var(--ds-warning);--gauge-destructive:var(--ds-destructive)}
[data-slot="feed-item"][data-fresh]{background:color-mix(in srgb,var(--ds-primary) 7%,transparent)}
[data-slot="alert-badge"]{display:none}
`;
