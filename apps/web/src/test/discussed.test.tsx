import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ProductBriefFields } from "../components/ProductBriefFields";
import { briefStatus, emptyBrief } from "../standards/productBrief";
import { agentFailure } from "../format";
import { designSystems, catalog } from "../mock/standards";
import { titleFromPrd } from "../prdTemplate";
import { changes, draftChangelog } from "../standards/changelog";
import { fakeApi, renderWith } from "./render";

describe("Design system brief", () => {
  it("encourages without blocking, and says when it's enough", () => {
    expect(briefStatus(emptyBrief())).toMatch(/Optional/);
    expect(briefStatus({ ...emptyBrief(), who: "Carers", feel: "Calm", apps: "Phone app" })).toMatch(/Enough to begin/);
  });

  it("lets the agent fill the lines and marks its guesses", async () => {
    const draftProductBrief = vi.fn().mockResolvedValue({ who: "Family caregivers", feel: "Calm", apps: "Phone app", must: "Large text", avoid: "Alarming red", assumed: ["apps"] });
    const onChange = vi.fn();
    renderWith(<ProductBriefFields name="CareCircle" description="Medicine reminders" value={emptyBrief()} onChange={onChange} />, { api: fakeApi({ draftProductBrief }), roles: ["design-lead"] });
    await userEvent.click(screen.getByRole("button", { name: /Help me fill these/ }));
    expect(draftProductBrief).toHaveBeenCalledWith({ name: "CareCircle", description: "Medicine reminders", product_brief: emptyBrief() });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ who: "Family caregivers", avoid: "Alarming red" }));
  });

  it("is optional: who it serves defaults to just this design system, and the lines can be hidden again", async () => {
    const onChange = vi.fn();
    renderWith(<ProductBriefFields name="X" description="" value={emptyBrief()} onChange={onChange} />, { api: fakeApi({}), roles: ["design-lead"] });
    expect(screen.getByRole("radio", { name: "Just this design system" })).toHaveAttribute("aria-checked", "true");
    await userEvent.click(screen.getByRole("radio", { name: "The whole company" }));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ scope: "company", use_company: true }));
    await userEvent.click(screen.getByRole("button", { name: /Fill them myself/ }));
    expect(screen.getByPlaceholderText(/Large text and AA contrast/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Hide/ }));
    expect(screen.queryByPlaceholderText(/Large text and AA contrast/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Fill them myself/ })).toBeInTheDocument();
  });
});

describe("Plain words", () => {
  it("turns an agent's raw failure into what happened and what to do", () => {
    const raw = "activity error (type: run_stage, scheduledEventID: 116): prd-writer: invalid output after 2 attempts: no JSON object in output";
    const f = agentFailure(raw, (a) => (a === "prd-writer" ? "PRD Writer" : a));
    expect(f.what).toBe("PRD Writer's answer was cut off or wasn't in the shape the platform expects.");
    expect(f.next).toMatch(/Retry/);
  });

  it("takes the run title from the PRD's first heading, not from the template", () => {
    expect(titleFromPrd("# PRD: Medication reminders a caregiver can follow\n\nText")).toBe("Medication reminders a caregiver can follow");
    expect(titleFromPrd("# PRD: <feature name>")).toBe("");
  });
});

describe("What changed, filled in", () => {
  it("lists the differences from the last published version", () => {
    const d = designSystems()[0];
    const v = d.versions[d.versions.length - 1];
    const next = { ...v, brand: { ...v.brand, primary: "#0f766e" }, libraries: [...v.libraries.filter((l) => l.kind !== "maps"), { kind: "maps" as const, library: "maplibre", status: "guidance" as const, reason: "" }] };
    const lines = changes(v, next, catalog());
    expect(lines).toContain(`Brand colour: ${v.brand.primary} → #0f766e`);
    expect(lines.some((l) => l.startsWith("Maps:") && l.includes("added"))).toBe(true);
  });

  it("for a first version keeps the agent's picks apart from your changes", () => {
    const base = designSystems()[0].versions[0];
    const agent = { ...base, version: 1, state: "draft" as const };
    const mine = { ...agent, brand: { ...agent.brand, density: "spacious" as const } };
    const d = { ...designSystems()[0], current: 0, versions: [mine], agent_draft: agent };
    const lines = draftChangelog(d, catalog());
    expect(lines[0]).toMatch(/created by the agent/);
    expect(lines.some((l) => l.startsWith("From the agent: Look:"))).toBe(true);
    expect(lines).toContain(`Your change: Spacing: ${agent.brand.density} → spacious`);
  });
});

describe("Maps tab only when maps are chosen", () => {
  it("shows for a map component added now or needed later, and for the team's own maps component", async () => {
    const { usesMaps, fromCatalog } = await import("../standards/components");
    expect(usesMaps([])).toBe(false);
    expect(usesMaps([fromCatalog("line_chart", "approved")])).toBe(false);
    expect(usesMaps([fromCatalog("map", "approved")])).toBe(true);
    expect(usesMaps([fromCatalog("route", "later")])).toBe(true);
    expect(usesMaps([{ id: "custom-site-plan", name: "Site plan", from: "custom", status: "proposed", family: "maps", custom: true }])).toBe(true);
  });
});
