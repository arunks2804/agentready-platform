import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { catalog, designSystems } from "../mock/standards";
import { DesignSystemPage, DesignSystemsPage } from "../pages/DesignSystemPages";
import { fakeApi, renderWith } from "./render";

const ds = (job?: { state: "creating" | "failed"; error?: string }) => ({ ...designSystems()[0], job: job && { ...job, started_at: new Date().toISOString() } });
const base = () => ({ libraryCatalog: vi.fn().mockResolvedValue(catalog()), domainPacks: vi.fn().mockResolvedValue([]), listTalks: vi.fn().mockResolvedValue([]) });

describe("Design system created in the background", () => {
  it("says the agent is working and that you can leave", async () => {
    const d = ds({ state: "creating" });
    const api = fakeApi({ ...base(), getDesignSystem: vi.fn().mockResolvedValue(d), listDesignSystems: vi.fn().mockResolvedValue([d]) });
    renderWith(<DesignSystemPage />, { api, roles: ["design-lead"], path: `/design-systems/${d.id}`, route: "/design-systems/:id" });
    expect(await screen.findByText(/The agent is creating this design system/)).toBeInTheDocument();
    expect(screen.getByText(/you can close this page and come back/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Publish/ })).not.toBeInTheDocument();
  });

  it("shows why it failed and retries", async () => {
    const d = ds({ state: "failed", error: "The models took too long to answer." });
    const retryDesignSystem = vi.fn().mockResolvedValue(ds({ state: "creating" }));
    const api = fakeApi({ ...base(), getDesignSystem: vi.fn().mockResolvedValue(d), listDesignSystems: vi.fn().mockResolvedValue([d]), retryDesignSystem });
    renderWith(<DesignSystemPage />, { api, roles: ["design-lead"], path: `/design-systems/${d.id}`, route: "/design-systems/:id" });
    expect(await screen.findByRole("alert")).toHaveTextContent("The models took too long to answer.");
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(retryDesignSystem).toHaveBeenCalledWith(d.id);
    expect(await screen.findByText(/The agent is creating this design system/)).toBeInTheDocument();
  });

  it("lists it as creating, and offers unfinished talks", async () => {
    const api = fakeApi({
      ...base(),
      listDesignSystems: vi.fn().mockResolvedValue([ds({ state: "creating" })]),
      listTalks: vi.fn().mockResolvedValue([{ key: "carecircle", name: "CareCircle", description: "Calm", updated_at: new Date().toISOString() }]),
    });
    renderWith(<DesignSystemsPage />, { api, roles: ["design-lead"] });
    expect(await screen.findByText("Agent creating…")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /CareCircle/ })).toBeInTheDocument();
  });
});
