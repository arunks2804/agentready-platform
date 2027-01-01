// Demo implementation of the company-standards API (src/api/standards.ts). Agents are simulated: "Agent decides"
// returns a proposal after a few seconds, labelled with the configured model that would have produced it.
import type { Api } from "../api/client";
import type { DecisionRecord, DesignSystem, DesignSystemVersion, LibraryKind, Product, ProductBriefLine, SavedTalk, TechProfile } from "../api/standards";
import { allAreas, DOMAIN_PACKS } from "./domains";
import * as S from "./standards";
import { askComponent as askLocal } from "../pages/componentAsk";
import { agentBrand, brandFromBrief, localBrief } from "./brief";
import { demoProviders, localGaps, localSpec } from "./componentAgent";
import { createConnections } from "./connections";
import { BY_ID } from "../prototype/componentCatalog";
import { mergeAdjustments, resolveLook } from "../standards/resolve";
import { checkNfrs } from "../standards/nfr";
import { checkProduct } from "../standards/productRules";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const latency = () => sleep(120 + Math.random() * 180);
const clone = <T,>(v: T): T => structuredClone(v);
const fail = (status: number, msg: string) => Object.assign(new Error(msg), { status });
const now = () => new Date().toISOString();
const HEX = /#[0-9a-f]{6}\b/i;

type StandardsApi = Pick<
  Api,
  | "getCompany" | "updateCompany" | "libraryCatalog" | "domainPacks" | "listDesignSystems" | "getDesignSystem" | "createDesignSystem" | "designBrief" | "saveDesignSystemDraft"
  | "discardDesignSystemDraft" | "publishDesignSystem" | "decideDesignSystem" | "askComponent" | "listTechProfiles" | "getTechProfile" | "saveTechProfileDraft"
  | "publishTechProfile" | "listProducts" | "createProduct" | "getProduct" | "retryDesignSystem" | "draftProductBrief" | "listTalks" | "getTalk" | "saveTalk" | "deleteTalk" | "setProductStandards" | "decideProduct" | "mapTile" | "mapProviders" | "componentSpec" | "gapCheck"
  | "listConnections" | "setConnection" | "removeConnection" | "productLook" | "approveAdjustment" | "addComponentRequest" | "removeComponentRequest"
>;

export function createStandardsApi(roles: () => string[], user: () => string): StandardsApi {
  let company = S.company();
  const catalog = S.catalog();
  const systems = S.designSystems();
  const profiles = S.techProfiles();
  const products = S.products();
  const conns = createConnections(roles, user);
  const talks = new Map<string, SavedTalk[]>(); // per person, newest first
  const myTalks = () => talks.get(user()) ?? [];

  // "agent": the Design System agent picks domains from the company context (Nova is a payments company).
  const pickDomains = (ids: string[] | undefined, start: string): DesignSystemVersion["domains"] => {
    const agent = !ids?.length || ids.includes("agent");
    const chosen = agent ? (start === "manual" ? [] : ["payments"]) : ids.filter((i) => DOMAIN_PACKS.some((p) => p.id === i));
    return chosen.map((pack) => ({
      pack,
      areas: allAreas(),
      status: agent ? "proposed" : "guidance",
      reason: agent ? "The agent chose this from Nova's goals and products (payments for merchants)." : "Chosen when the design system was created.",
    }));
  };

  const can = (...need: string[]) => roles().some((r) => need.includes(r) || r === "platform-admin");
  const must = (what: string, ...need: string[]) => {
    if (!can(...need)) throw fail(403, `Forbidden: ${what} needs the ${need.join(" or ")} role.`);
  };
  const ds = (id: string) => systems.find((d) => d.id === id) ?? (() => { throw fail(404, "Not found: that design system doesn't exist."); })();
  const tp = (id: string) => profiles.find((t) => t.id === id) ?? (() => { throw fail(404, "Not found: that tech profile doesn't exist."); })();
  const pr = (id: string) => products.find((p) => p.id === id) ?? (() => { throw fail(404, "Not found: that product doesn't exist."); })();
  const draftOf = (d: DesignSystem): DesignSystemVersion => {
    let v = d.versions.find((x) => x.state === "draft");
    if (!v) {
      const base = d.versions.find((x) => x.version === d.current)!;
      v = { ...clone(base), version: d.current + 1, state: "draft", published_at: undefined, published_by: undefined, changelog: [] };
      d.versions.push(v);
    }
    return v;
  };
  const decide = (rec: DecisionRecord | undefined, option: string) => {
    if (!rec) throw fail(404, "Not found: that decision doesn't exist.");
    const known = rec.options.some((o) => o.id === option) || rec.others.some((o) => o.id === option);
    if (!known) throw fail(400, "Bad request: pick one of the options.");
    Object.assign(rec, { status: "decided", chosen: option, decided_by: user() });
  };
  const usedBy = (id: string) => products.filter((p) => p.design_system?.id === id).map((p) => ({ product: p.id, name: p.name, version: p.design_system!.version }));
  const requestsFor = (id: string) =>
    products.filter((p) => p.design_system?.id === id).flatMap((p) => (p.requests ?? []).map((q) => ({ ...q, product: p.id, product_name: p.name })));
  const out = (d: DesignSystem) => clone({ ...d, used_by: usedBy(d.id), requests: requestsFor(d.id) });
  const badRequest = (msg: string | null) => {
    if (msg) throw fail(400, `Bad request: ${msg}`);
  };

  return {
    getCompany: async () => (await latency(), clone(company)),
    updateCompany: async (patch) => {
      must("changing company goals", "pm", "tech-lead");
      await latency();
      company = { ...company, ...patch, updated_by: user(), updated_at: now() };
      return clone(company);
    },
    libraryCatalog: async () => (await latency(), clone(catalog)),
    domainPacks: async () => (await latency(), clone(DOMAIN_PACKS)),
    listDesignSystems: async () => (await latency(), systems.map(out)),
    getDesignSystem: async (id) => (await latency(), out(ds(id))),
    designBrief: async (turn) => {
      must("creating a design system", "design-lead");
      if (!turn.name.trim()) throw fail(400, "Bad request: give the design system a name.");
      await sleep(1400); // the agent reads the company and thinks
      return localBrief(turn, company, DOMAIN_PACKS, catalog);
    },
    createDesignSystem: async (body) => {
      must("creating a design system", "design-lead");
      if (!body.name.trim()) throw fail(400, "Bad request: give the design system a name.");
      const id = body.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "design-system";
      if (systems.some((d) => d.id === id)) throw fail(409, "Conflict: a design system with that name already exists.");
      const base = S.designSystems()[0].versions[0];
      const fromBrief = body.brief ? brandFromBrief(body.brief, body.product_brief, base.brand) : {};
      const primary = (body.start === "import" && body.guidelines?.match(HEX)?.[0]) || fromBrief.primary || (body.start === "agent" ? "#2563eb" : "#4f46e5");
      const briefPack = DOMAIN_PACKS.find((p) => p.name === body.brief?.choices.domain?.label)?.id;
      if (body.start === "copy") {
        const from = systems.find((x) => x.id === body.from);
        const fv = from?.versions.find((x) => x.version === from.current && x.state === "published");
        if (!from || !fv) throw fail(400, "Bad request: pick a design system with a published version to copy.");
        await latency();
        const v: DesignSystemVersion = { ...clone(fv), version: 1, state: "draft", published_at: undefined, published_by: undefined, changelog: [`Copied from ${from.name} v${fv.version}.`], components: fv.components.map(({ products: _p, ...c }) => clone(c)) };
        const d: DesignSystem = { id, name: body.name.trim(), description: body.description.trim(), owner: user(), source: `copy:${from.id}`, current: 0, versions: [v], decisions: [], used_by: [] };
        systems.unshift(d);
        return out(d);
      }
      if (body.start === "agent") await sleep(2600); // the Design System agent reads the company goals and proposes options
      else await latency();
      const draft: DesignSystemVersion = {
        ...clone(base),
        version: 1,
        state: "draft",
        published_at: undefined,
        published_by: undefined,
        changelog: [body.brief ? "Created by the Design System agent from the brief you agreed with it." : body.start === "agent" ? body.product_brief?.use_company ? "Proposed by the Design System agent from Nova's goals." : "Proposed by the Design System agent from what you described." : body.start === "import" ? "Imported from the guidelines you provided; check each item." : "Started from the platform defaults."],
        brand: body.start === "agent" || body.brief
          ? { ...agentBrand(body.brief, body.product_brief, base.brand, fromBrief), primary, logo_text: body.name.trim()[0]?.toUpperCase() ?? "N" }
          : { ...base.brand, ...fromBrief, primary, logo_text: body.name.trim()[0]?.toUpperCase() ?? "N" },
        // A new design system gets its own words: general ones, plus the chosen domain's; not another system's list.
        voice: body.start === "manual" ? clone(base.voice) : {
          tone: (body.brief?.choices.direction?.label ?? body.product_brief?.feel ?? "Clear").split(/,| and /).map((t) => t.trim()).filter(Boolean).map((t) => t[0].toUpperCase() + t.slice(1)).slice(0, 3),
          use: [
            { say: "Turn on", avoid: "Enable, Activate" },
            { say: "Couldn't save your changes", avoid: "Error 500, Failed to process", why: "Say what happened in plain words." },
            ...(DOMAIN_PACKS.find((p) => p.id === briefPack)?.words ?? []).map((w) => ({ ...w })),
          ],
        },
        libraries: base.libraries.map((l) => ({ ...l, status: l.library === "none" ? "guidance" : "proposed", reason: body.start === "manual" ? "Platform default; change it if you prefer another." : l.reason })),
        components: base.components.map((c) => ({ ...c, status: "proposed" })),
        rules: base.rules.filter((r) => r.source === "platform"),
        domains: body.brief?.choices.domain ? pickDomains(briefPack ? [briefPack] : ["none"], body.start).map((d) => ({ ...d, status: "proposed" as const, reason: body.brief?.choices.domain?.why ?? d.reason })) : pickDomains(body.domains, body.start),
      };
      const decisions = body.start === "agent" ? [{ ...clone(S.designSystems()[0].decisions[1]), id: "d-lib", status: "proposed" as const, chosen: undefined, decided_by: undefined, question: `Which primary component library should ${body.name.trim()} use?` }] : [];
      const d: DesignSystem = { id, name: body.name.trim(), description: body.description.trim(), owner: user(), source: body.start === "agent" ? "agent" : body.start === "import" ? "imported" : "manual", current: 0, versions: [draft], decisions, used_by: [], brief: body.brief ? clone(body.brief) : undefined };
      systems.unshift(d);
      return out(d);
    },
    saveDesignSystemDraft: async (id, patch) => {
      must("editing a design system", "design-lead");
      await latency();
      const d = ds(id);
      Object.assign(draftOf(d), clone(patch));
      return out(d);
    },
    discardDesignSystemDraft: async (id) => {
      must("editing a design system", "design-lead");
      await latency();
      const d = ds(id);
      if (d.current === 0) throw fail(400, "Bad request: this design system has never been published; delete it instead.");
      d.versions = d.versions.filter((v) => v.state !== "draft");
      return out(d);
    },
    publishDesignSystem: async (id, changelog) => {
      must("publishing a design system", "design-lead");
      await latency();
      const d = ds(id);
      const v = d.versions.find((x) => x.state === "draft");
      if (!v) throw fail(400, "Bad request: there are no unpublished changes.");
      if (!changelog.some((c) => c.trim())) throw fail(400, "Bad request: say what changed, so product owners can decide whether to upgrade.");
      Object.assign(v, { state: "published", published_at: now(), published_by: user(), changelog: changelog.filter((c) => c.trim()) });
      d.current = v.version;
      return out(d);
    },
    decideDesignSystem: async (id, decision, option) => {
      must("deciding for a design system", "design-lead");
      await latency();
      const d = ds(id);
      const rec = d.decisions.find((x) => x.id === decision);
      decide(rec, option);
      const lib = catalog.find((c) => c.id === option);
      if (lib) {
        const draft = draftOf(d);
        const kind: LibraryKind = lib.kind;
        draft.libraries = [...draft.libraries.filter((l) => l.kind !== kind), { kind, library: lib.id, status: "guidance", reason: rec!.recommended === option ? rec!.why : `Chosen by ${user()} over the recommendation.` }];
      }
      return out(d);
    },
    // Demo: matches the words of the options instead of calling the Design System agent.
    mapTile: async () => null, // demo mode: no platform to fetch tiles, so maps use their offline base
    mapProviders: async () => (await latency(), demoProviders(conns.mapReady())),
    listConnections: async () => (await latency(), conns.view()),
    setConnection: async (id, key) => (await sleep(700), conns.put(id, key)),
    removeConnection: async (id) => (await latency(), conns.remove(id)),
    componentSpec: async (id, req) => {
      must("editing a design system", "design-lead");
      ds(id);
      if (!req.name.trim() || !req.about.trim()) throw fail(400, "Bad request: give the component a name and say what it does.");
      await sleep(1200);
      return localSpec(req);
    },
    gapCheck: async (id, components) => {
      must("editing a design system", "design-lead");
      ds(id);
      await sleep(1100);
      return localGaps(components, products);
    },
    askComponent: async (id, component, question, settings) => {
      must("editing a design system", "design-lead");
      ds(id);
      const def = BY_ID[component] ?? (() => { throw fail(404, "Not found: that component doesn't exist."); })();
      await latency();
      const name = def.title.toLowerCase();
      // A question is answered from the current settings; the real agent also uses the component's guidance.
      if (/\?\s*$/.test(question) || /^(why|what|how|which|when|where|is|are|can|does|do|should|explain)\b/i.test(question.trim())) {
        const now = def.opts.map((o) => `${o.label.toLowerCase()} ${(o.values.find(([v]) => v === (settings[o.key] ?? o.default))?.[1] ?? "").toLowerCase()}`).join(", ");
        return { settings: {}, reply: `This ${name} is set to ${now}. ${def.about} Say what to change and you'll see it next to the current one first.` };
      }
      const r = askLocal(component, question, { [component]: settings });
      const beyond = (!!r.outOfScope && /sounds like the/.test(r.outOfScope)) || /\b(every|all|other)\s+(the\s+)?(components?|screens?)\b|\beverything\b/i.test(question);
      const reply = beyond
        ? `That touches more than the ${name}. Ask in the design system chat, which can look at every component.`
        : (r.outOfScope ?? (r.unknown ? `In the demo I understand requests in the words of the options, like "${def.example}". With the backend connected, the agent understands any wording.` : r.changes.length ? "Here's the change." : `The ${name} already looks like that.`));
      return { settings: r.styles[component] ?? settings, reply, beyond };
    },
    listTechProfiles: async () => (await latency(), clone(profiles)),
    getTechProfile: async (id) => (await latency(), clone(tp(id))),
    saveTechProfileDraft: async (id, choices) => {
      must("editing a tech profile", "tech-lead");
      await latency();
      const t: TechProfile = tp(id);
      let v = t.versions.find((x) => x.state === "draft");
      if (!v) {
        v = { ...clone(t.versions.find((x) => x.version === t.current)!), version: t.current + 1, state: "draft", published_at: undefined, changelog: [] };
        t.versions.push(v);
      }
      v.choices = clone(choices);
      return clone(t);
    },
    publishTechProfile: async (id, changelog) => {
      must("publishing a tech profile", "tech-lead");
      await latency();
      const t = tp(id);
      const v = t.versions.find((x) => x.state === "draft");
      if (!v) throw fail(400, "Bad request: there are no unpublished changes.");
      Object.assign(v, { state: "published", published_at: now(), changelog });
      t.current = v.version;
      return clone(t);
    },
    listProducts: async () => (await latency(), clone(products)),
    // Demo mode drafts the brief from the sentence: good enough to show the flow; lines the person wrote are kept.
    draftProductBrief: async ({ description, product_brief: pb }) => {
      must("creating a design system", "design-lead");
      await latency();
      const keep = (k: ProductBriefLine, guess: string) => (pb?.[k]?.trim() ? pb[k].trim() : guess);
      const lines = {
        who: keep("who", "The people described: " + description.slice(0, 80)),
        feel: keep("feel", "Calm, clear, friendly"),
        apps: keep("apps", "A phone app and a web view"),
        must: keep("must", "AA contrast and readable text sizes"),
        avoid: keep("avoid", "Clutter and jargon"),
      };
      const assumed = (["who", "feel", "apps", "must", "avoid"] as const).filter((k) => !pb?.[k]?.trim());
      return { ...lines, assumed: [...assumed] };
    },
    // Demo mode creates design systems at once, so there's never a failed agent run to retry.
    retryDesignSystem: async (id) => {
      must("retrying a design system", "design-lead");
      await latency();
      ds(id);
      throw fail(400, "Bad request: there's no failed agent run to retry.");
    },
    listTalks: async () => {
      must("talking with the Design System agent", "design-lead");
      await latency();
      return myTalks().map(({ state: _s, ...t }) => clone(t));
    },
    getTalk: async (key) => {
      must("talking with the Design System agent", "design-lead");
      await latency();
      const t = myTalks().find((x) => x.key === key);
      if (!t) throw fail(404, "Not found: there's no saved talk with that name.");
      return clone(t);
    },
    saveTalk: async (key, body) => {
      must("talking with the Design System agent", "design-lead");
      const t: SavedTalk = { key, name: body.name.trim(), description: body.description.trim(), state: clone(body.state), updated_at: new Date().toISOString() };
      talks.set(user(), [t, ...myTalks().filter((x) => x.key !== key)].slice(0, 20));
      const { state: _s, ...out } = t;
      return out;
    },
    deleteTalk: async (key) => {
      must("talking with the Design System agent", "design-lead");
      talks.set(user(), myTalks().filter((x) => x.key !== key));
    },
    createProduct: async (body) => {
      must("creating a product", "pm", "platform-admin");
      await latency();
      const name = body.name.trim(), description = body.description.trim();
      const repos = body.kind === "existing" ? body.repos.map((r) => r.trim()).filter(Boolean) : [];
      if (!name || name.length > 80) throw fail(400, "Bad request: give the product a name (up to 80 characters).");
      if (description.length < 10 || description.length > 500) throw fail(400, "Bad request: say what the product is in a sentence (10 to 500 characters).");
      if (body.kind === "existing" && !repos.length) throw fail(400, "Bad request: an existing product needs at least one repository.");
      const id = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      if (!id) throw fail(400, "Bad request: give the product a name with letters or numbers.");
      if (products.some((p) => p.id === id)) throw fail(409, "Conflict: a product with that name already exists.");
      const p: Product = {
        id, name, description, kind: body.kind, repos, design_system: null, tech_profile: null,
        stack: body.kind === "existing"
          ? { source: "repos", items: [], note: `Read from ${repos.join(", ")} when a run needs it.` }
          : { source: "company", items: [], note: "No code yet. The Architect proposes the stack at the Design stage." },
        decisions: [], runs: 0, addons: [], adjustments: [], requests: [],
      };
      products.push(p);
      return clone(p);
    },
    getProduct: async (id) => (await latency(), clone(pr(id))),
    setProductStandards: async (id, body) => {
      must("changing a product's standards", "pm", "tech-lead", "design-lead");
      if ((body.markets || body.personas) && !can("pm")) throw fail(403, "Forbidden: changing a product's markets or personas needs the pm role.");
      if (body.nfrs !== undefined && !can("pm", "tech-lead")) throw fail(403, "Forbidden: changing a product's NFRs needs the pm or tech-lead role.");
      if ((body.design_system !== undefined || body.tech_profile !== undefined) && !can("pm", "tech-lead"))
        throw fail(403, "Forbidden: changing a product's design system or tech profile needs the pm or tech-lead role.");
      await latency();
      const p: Product = pr(id);
      const next: Product = clone(p);
      if (body.design_system !== undefined) {
        if (body.design_system && !ds(body.design_system.id).versions.some((v) => v.version === body.design_system!.version && v.state === "published"))
          throw fail(400, "Bad request: pick a published version.");
        next.design_system = body.design_system;
        if (!body.design_system) next.addons = [];
      }
      if (body.tech_profile !== undefined) next.tech_profile = body.tech_profile;
      if (body.addons) next.addons = clone(body.addons);
      if (body.markets) {
        if (body.markets.some((x) => !x.trim() || x.length > 60) || body.markets.length > 20) throw fail(400, "Bad request: a market name is 1 to 60 characters, up to 20.");
        next.markets = body.markets;
      }
      if (body.personas) next.personas = clone(body.personas);
      if (body.nfrs !== undefined) {
        const bad = body.nfrs ? checkNfrs(body.nfrs) : [];
        if (bad.length) throw fail(400, `Bad request: NFRs: ${bad[0]}`);
        if (body.nfrs) next.nfrs = clone(body.nfrs);
        else delete next.nfrs;
      }
      if (body.adjustments) next.adjustments = mergeAdjustments(p.adjustments, clone(body.adjustments), user(), can("design-lead"), now());
      badRequest(checkProduct(next, systems));
      Object.assign(p, next);
      return clone(p);
    },
    productLook: async (id) => {
      await latency();
      const look = resolveLook(pr(id), systems);
      if (!look) throw fail(400, "Bad request: this product has no design system.");
      return look;
    },
    approveAdjustment: async (id, component) => {
      must("approving a product's adjustment", "design-lead");
      await latency();
      const a = (pr(id).adjustments ?? []).find((x) => x.component === component);
      if (!a) throw fail(404, "Not found: that adjustment doesn't exist.");
      a.approved_by = user();
      return clone(pr(id));
    },
    addComponentRequest: async (id, body) => {
      must("asking the design team for a component", "pm", "tech-lead", "design-lead");
      await latency();
      const p = pr(id);
      if (!p.design_system) throw fail(400, "Bad request: pick the product's design system first: requests go to its design team.");
      if (body.component && !BY_ID[body.component]) throw fail(400, "Bad request: unknown component.");
      if (!body.name.trim() || body.name.length > 80) throw fail(400, "Bad request: name the component (up to 80 characters).");
      if (body.component && (p.requests ?? []).some((q) => q.component === body.component)) throw fail(400, "Bad request: this product already asked for that component.");
      p.requests = [...(p.requests ?? []), { id: crypto.randomUUID(), component: body.component || undefined, name: body.name.trim(), about: body.about.trim(), by: user(), at: now() }];
      return clone(p);
    },
    removeComponentRequest: async (id, request) => {
      must("removing a component request", "pm", "tech-lead", "design-lead");
      await latency();
      const p = pr(id);
      if (!(p.requests ?? []).some((q) => q.id === request)) throw fail(404, "Not found: that request doesn't exist.");
      p.requests = (p.requests ?? []).filter((q) => q.id !== request);
      return clone(p);
    },
    decideProduct: async (id, decision, option) => {
      must("deciding for a product", "pm", "tech-lead");
      await latency();
      const p = pr(id);
      decide(p.decisions.find((x) => x.id === decision), option);
      if (decision === "d-loyalty-ds" && option === "merchant") p.design_system = { id: "nova-merchant", version: ds("nova-merchant").current };
      return clone(p);
    },
  };
}
