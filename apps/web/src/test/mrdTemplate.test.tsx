import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StageSteps } from "../components/StagePanel";
import { MRDView } from "../components/StageOutputs";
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
