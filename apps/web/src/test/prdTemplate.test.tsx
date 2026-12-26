import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { PRD_SECTION_TITLES, type TemplatedPRD } from "../api/prd";
import { SectionsEditor } from "../components/SectionsEditor";
import { StageSteps } from "../components/StagePanel";
import { PRDView } from "../components/StageOutputs";
import { legacyPrdOutput, prdOutput } from "../mock/content";

describe("the templated PRD", () => {
  it("shows product readiness and every section, with requirements before anything about stories", () => {
    render(<PRDView out={prdOutput("Payment receipts", 1, [])} />);
    expect(screen.getByText("Product readiness")).toBeTruthy();
    expect(screen.getByText(/Gaps first · 91%/)).toBeTruthy();
    expect(screen.getByText(/2 blocking questions/)).toBeTruthy();
    for (const [, title] of PRD_SECTION_TITLES.filter(([k]) => k !== "summary")) {
      expect(screen.getByRole("heading", { name: title })).toBeTruthy();
    }
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings.indexOf("Proposed solution")).toBe(headings.indexOf("Problem") + 1);
    expect(screen.getByText("FR-01")).toBeTruthy();
    expect(screen.getAllByText(/P1 · Must/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Stories and epics are written later, at Breakdown/)).toBeTruthy();
  });

  it("is ready for design once the blocking questions are answered", () => {
    render(<PRDView out={prdOutput("Payment receipts", 2, [{ question: "Which languages?", answer: "DE, FR, NL, EN" }])} />);
    expect(screen.getByText(/Ready for design · 100%/)).toBeTruthy();
    expect(screen.getByText("DE, FR, NL, EN")).toBeTruthy();
  });

  it("still shows older runs' one-page PRD", () => {
    render(<PRDView out={legacyPrdOutput("Payment receipts", 1, [])} />);
    expect(screen.getByText("The reviewer's verdict")).toBeTruthy();
    expect(screen.queryByText("Product readiness")).toBeNull();
  });

  it("asks for a change to a section from its heading", () => {
    const asked: string[] = [];
    render(<PRDView out={prdOutput("Payment receipts", 1, [])} onComment={(s) => asked.push(s)} />);
    fireEvent.click(screen.getByRole("button", { name: "Requirements" }));
    expect(asked).toEqual(["Requirements"]);
  });
});

describe("editing sections", () => {
  function Harness({ onValue }: { onValue: (v: Record<string, unknown>) => void }) {
    const [v, setV] = useState<Record<string, unknown>>(structuredClone((prdOutput("Receipts", 1, []) as TemplatedPRD).sections as unknown as Record<string, unknown>));
    return (
      <SectionsEditor
        value={v}
        titles={PRD_SECTION_TITLES}
        onChange={(x) => {
          setV(x);
          onValue(x);
        }}
      />
    );
  }

  it("changes, removes and adds items in any section", () => {
    let last: Record<string, unknown> = {};
    render(<Harness onValue={(v) => (last = v)} />);
    const problem = screen.getByText("Problem").closest("details")!;
    fireEvent.change(within(problem).getByLabelText("Statement"), { target: { value: "A new problem statement." } });
    expect((last.problem as { statement: string }).statement).toBe("A new problem statement.");

    fireEvent.click(screen.getByText("Requirements"));
    const reqs = screen.getByText("Requirements").closest("details")!;
    fireEvent.click(within(reqs).getByRole("button", { name: "Remove Items 9" }));
    expect((last.requirements as { items: unknown[] }).items).toHaveLength(8);
    const prio = within(reqs).getAllByLabelText("Priority")[0] as HTMLSelectElement;
    expect(Array.from(prio.options, (o) => o.value)).toEqual(["P1", "P2", "P3"]);
    fireEvent.change(prio, { target: { value: "P3" } });
    expect((last.requirements as { items: { priority: string }[] }).items[0].priority).toBe("P3");
    const list = within(reqs).getByRole("group", { name: "Items" });
    fireEvent.click(within(list).getAllByRole("button", { name: "Add" }).at(-1)!);
    const items = (last.requirements as { items: { id: string; acceptance: string[] }[] }).items;
    expect(items).toHaveLength(9);
    expect(items[8]).toMatchObject({ id: "", acceptance: [] });
  });
});

it("shows sections a revision kept", () => {
  render(<StageSteps steps={[{ key: "problem", title: "Problem", status: "kept" }, { key: "goals", title: "Initiative and goals", status: "writing", attempts: 1 }]} />);
  expect(screen.getByText("1 of 2 done")).toBeTruthy();
  expect(screen.getByText("Kept from the last version")).toBeTruthy();
});
