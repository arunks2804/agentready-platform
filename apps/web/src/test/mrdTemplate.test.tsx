import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StageSteps } from "../components/StagePanel";
import { MRDView } from "../components/StageOutputs";
import { DesignView } from "../components/views/DesignView";
import { designFor } from "../mock/content";
import { mrdFor, legacyMrdFor } from "../mock/content";

describe("the templated MRD", () => {
  it("shows every section, with segments, personas and the market size", () => {
    render(<MRDView out={mrdFor("Payment receipts", "Merchants need receipts.")} />);
    for (const h of ["Problem", "Why now", "Market size", "Customer segments", "Personas", "Competitors", "How we win", "Business model and pricing", "Go-to-market", "Rules and regulation", "Risks", "Success measures", "Open questions"]) {
      expect(screen.getAllByRole("heading", { name: h }).length).toBeGreaterThan(0);
    }
    expect(screen.getByText("€290m")).toBeTruthy();
    expect(screen.getAllByText("Shopify, WooCommerce, Zendesk, DATEV or Xero").length).toBeGreaterThan(0);
    expect(screen.getByText(/I just want the receipt to go out/)).toBeTruthy();
    expect(screen.getByText("Doing nothing")).toBeTruthy();
  });

  it("plans entry for each new market and marks which personas came from the product", () => {
    render(<MRDView out={mrdFor("Payment receipts", "Merchants need receipts.", ["India"], ["Lena"])} />);
    expect(screen.getByRole("heading", { name: "Market entry by region" })).toBeTruthy();
    expect(screen.getByText(/The payment methods most used in India/)).toBeTruthy();
    expect(screen.getAllByText("New").length + screen.queryAllByText("From the product").length).toBeGreaterThan(1);
  });

  it("has no market entry when the run enters no new market", () => {
    render(<MRDView out={mrdFor("Payment receipts", "Merchants need receipts.")} />);
    expect(screen.queryByRole("heading", { name: "Market entry by region" })).toBeNull();
  });

  it("still shows older runs' short MRD", () => {
    render(<MRDView out={legacyMrdFor("Payment receipts", "Merchants need receipts.")} />);
    expect(screen.getByRole("heading", { name: "The problem" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Personas" })).toBeNull();
  });

  it("lists the workflow's steps, including a redo and what it's fixing", () => {
    render(
      <StageSteps
        steps={[
          { key: "research", title: "Research", status: "done", attempts: 1 },
          { key: "personas", title: "Personas", status: "redoing", attempts: 2, problems: ["add both the buyer and the user"] },
          { key: "summary", title: "Summary", status: "pending" },
        ]}
      />,
    );
    expect(screen.getByText("1 of 3 done")).toBeTruthy();
    expect(screen.getByText(/Fixing: add both the buyer and the user/)).toBeTruthy();
    expect(screen.getByText(/Redoing · try 2/)).toBeTruthy();
  });
});

describe("the step-by-step Design", () => {
  it("shows which requirements each screen supports, and the readiness gaps", () => {
    const out = {
      ...designFor("Receipts", 1),
      requirement_map: [{ screen: "Overview", id: "overview", covers: ["FR-01", "FR-02"] }],
      not_on_screen: [{ id: "FR-03", why: "Sent in the background." }],
      readiness: { verdict: "ready_with_gaps" as const, checks: [{ check: "A design system to design with", ok: false, note: "No design system." }] },
    };
    render(<DesignView out={out} />);
    const map = screen.getByRole("region", { name: "Requirements on screens" });
    expect(map.textContent).toContain("FR-01, FR-02");
    expect(map.textContent).toContain("Sent in the background.");
    expect(map.textContent).toContain("started with 1 gap: No design system.");
  });

  it("says it designs screen by screen", () => {
    render(<StageSteps design steps={[{ key: "screen.overview", title: "Screen: Overview", status: "kept" }]} />);
    expect(screen.getByText("Designing screen by screen")).toBeTruthy();
  });
});
