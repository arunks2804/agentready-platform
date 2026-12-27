import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { vi } from "vitest";
import type { Api } from "../api/client";
import { SessionProvider } from "../auth";
import { makeSession } from "../session";
import { ToastProvider } from "../toast";

export function fakeApi(over: Partial<Api> = {}): Api {
  return {
    listRuns: vi.fn().mockResolvedValue([]),
    getRun: vi.fn(),
    createRun: vi.fn(),
    inbox: vi.fn().mockResolvedValue([]),
    decide: vi.fn(),
    control: vi.fn(),
    getStage: vi.fn(),
    getVersion: vi.fn(),
    stageEvent: vi.fn(),
    ask: vi.fn(),
    getChat: vi.fn().mockResolvedValue({ id: "t", messages: [] }),
    sendChat: vi.fn(),
    applyChat: vi.fn(),
    declineChat: vi.fn(),
    undoChat: vi.fn(),
    restoreVersion: vi.fn(),
    listStories: vi.fn().mockResolvedValue([]),
    listServices: vi.fn().mockResolvedValue([]),
    listAgents: vi.fn().mockResolvedValue([]),
    insights: vi.fn(),
    getSettings: vi.fn(),
    updateSettings: vi.fn(),
    getCompany: vi.fn(),
    updateCompany: vi.fn(),
    libraryCatalog: vi.fn(),
    domainPacks: vi.fn(),
    listDesignSystems: vi.fn(),
    getDesignSystem: vi.fn(),
    createDesignSystem: vi.fn(),
    saveDesignSystemDraft: vi.fn(),
    discardDesignSystemDraft: vi.fn(),
    publishDesignSystem: vi.fn(),
    decideDesignSystem: vi.fn(),
    askComponent: vi.fn(),
    retryDesignSystem: vi.fn(),
    draftProductBrief: vi.fn(),
    listTalks: vi.fn().mockResolvedValue([]),
    getTalk: vi.fn(),
    saveTalk: vi.fn(),
    deleteTalk: vi.fn(),
    productLook: vi.fn(),
    approveAdjustment: vi.fn(),
    addComponentRequest: vi.fn(),
    removeComponentRequest: vi.fn(),
    mapTile: vi.fn().mockResolvedValue(null),
    mapProviders: vi.fn().mockResolvedValue([]),
    listConnections: vi.fn().mockResolvedValue({ connections: [], log: [], can_change: false, managed: false }),
    setConnection: vi.fn(),
    removeConnection: vi.fn(),
    componentSpec: vi.fn(),
    gapCheck: vi.fn(),
    designBrief: vi.fn(),
    listTechProfiles: vi.fn(),
    getTechProfile: vi.fn(),
    saveTechProfileDraft: vi.fn(),
    publishTechProfile: vi.fn(),
    listProducts: vi.fn(),
    createProduct: vi.fn(),
    getProduct: vi.fn(),
    setProductStandards: vi.fn(),
    decideProduct: vi.fn(),
    ...over,
  };
}

export function renderWith(ui: ReactElement, { api = fakeApi(), roles = ["pm"], path = "/", route = "/" } = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <SessionProvider value={makeSession("priya", roles, api, () => {})}>
      <QueryClientProvider client={qc}>
        <ToastProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path={route} element={ui} />
            <Route path="*" element={<p>navigated</p>} />
          </Routes>
        </MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>
    </SessionProvider>,
  );
  return api;
}
