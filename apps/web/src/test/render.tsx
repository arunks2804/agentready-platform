import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { vi } from "vitest";
import type { Api } from "../api/client";
import { SessionProvider } from "../auth";
import { makeSession } from "../session";

export function fakeApi(over: Partial<Api> = {}): Api {
  return {
    listRuns: vi.fn().mockResolvedValue([]),
    getRun: vi.fn(),
    createRun: vi.fn(),
    inbox: vi.fn().mockResolvedValue([]),
    decide: vi.fn(),
    ...over,
  };
}

export function renderWith(ui: ReactElement, { api = fakeApi(), roles = ["pm"], path = "/", route = "/" } = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <SessionProvider value={makeSession("priya", roles, api, () => {})}>
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path={route} element={ui} />
            <Route path="*" element={<p>navigated</p>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </SessionProvider>,
  );
  return api;
}
