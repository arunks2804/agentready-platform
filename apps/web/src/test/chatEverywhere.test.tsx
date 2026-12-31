import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import type { ComponentStyles } from "../api/standards";
import { ChatPanelProvider } from "../components/ChatPanel";
import { usePageChat } from "../components/chatPanelContext";
import { ComponentPanel, type Pending } from "../pages/ComponentPanel";
import { fakeApi, renderWith } from "./render";

function ButtonPanel() {
  const [styles, setStyles] = useState<ComponentStyles>({ button: { shape: "square" } });
  const [pending, setPending] = useState<Pending | null>(null);
  const [before, setBefore] = useState(false);
  return (
    <ChatPanelProvider>
      <ComponentPanel dsId="nova" selected="button" screen="actions" styles={styles} swatch={() => "#000"} domains={[]} packs={[]} editable
        pending={pending} showBefore={before} onSelect={() => {}} onStyles={setStyles} onDomains={() => {}} onPending={setPending} onShowBefore={setBefore} onOpenBrand={() => {}} />
      <output aria-label="saved">{JSON.stringify(styles.button)}</output>
    </ChatPanelProvider>
  );
}

const type = async (text: string) => {
  await userEvent.type(screen.getByLabelText("Message about this button"), `${text}{Enter}`);
};

describe("Ask about one component", () => {
  it("answers a question without changing anything, and keeps the conversation", async () => {
    const api = fakeApi({ askComponent: vi.fn().mockResolvedValue({ settings: {}, reply: "Square suits dense admin screens." }) });
    renderWith(<ButtonPanel />, { api, roles: ["design-lead"] });
    await type("Why is it square?");
    const talk = await screen.findByRole("list", { name: "Conversation about the button" });
    expect(talk).toHaveTextContent("Why is it square?");
    expect(talk).toHaveTextContent("Square suits dense admin screens.");
    expect(screen.queryByText("Suggested change")).toBeNull();
    expect(api.askComponent).toHaveBeenCalledWith("nova", "button", "Why is it square?", { shape: "square" }, []);
  });

  it("shows a change first; Apply keeps it, and the next question sends what was said", async () => {
    const api = fakeApi({ askComponent: vi.fn().mockResolvedValue({ settings: { shape: "pill" }, reply: "Pill-shaped buttons." }) });
    renderWith(<ButtonPanel />, { api, roles: ["design-lead"] });
    await type("make it pill-shaped");
    expect(await screen.findByText("Suggested change")).toBeInTheDocument();
    expect(screen.getByLabelText("saved")).toHaveTextContent('"square"');
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(screen.getByLabelText("saved")).toHaveTextContent('"pill"');
    expect(screen.getByText(/Applied: shape pill/i)).toBeInTheDocument();
    vi.mocked(api.askComponent).mockResolvedValue({ settings: {}, reply: "Pill suits friendly screens." });
    await type("why pill?");
    await waitFor(() => expect(api.askComponent).toHaveBeenLastCalledWith("nova", "button", "why pill?", { shape: "pill" }, [{ question: "make it pill-shaped", reply: "Pill-shaped buttons." }]));
  });

  it("Not now leaves the component as it was", async () => {
    const api = fakeApi({ askComponent: vi.fn().mockResolvedValue({ settings: { shape: "pill" }, reply: "Pill-shaped buttons." }) });
    renderWith(<ButtonPanel />, { api, roles: ["design-lead"] });
    await type("pill");
    await userEvent.click(await screen.findByRole("button", { name: "Not now" }));
    expect(screen.getByLabelText("saved")).toHaveTextContent('"square"');
    expect(screen.getByText(/Not applied/)).toBeInTheDocument();
  });

  it("sends a request that goes beyond the component to the design system chat", async () => {
    const api = fakeApi({
      askComponent: vi.fn().mockResolvedValue({ settings: {}, reply: "That touches the menu too.", beyond: true }),
      getChat: vi.fn().mockResolvedValue({ id: "general", messages: [] }),
    });
    renderWith(<ButtonPanel />, { api, roles: ["design-lead"] });
    await type("round every component");
    await userEvent.click(await screen.findByRole("button", { name: /Ask in the design system chat/ }));
    const side = await screen.findByRole("dialog", { name: "Chat" });
    expect(within(side).getByRole("textbox")).toHaveValue("round every component");
  });
});

function APage({ none = false }: { none?: boolean }) {
  usePageChat(none ? "none" : { thread: "product.merchant", title: "Chat about Merchant", intro: "Ask about Merchant.", placeholder: "Ask…", canChange: true });
  return <p>page</p>;
}

describe("The chat on every page", () => {
  it("opens the page's own chat from the button, and closes with Escape", async () => {
    const api = fakeApi({ getChat: vi.fn().mockResolvedValue({ id: "product.merchant", messages: [] }) });
    renderWith(<ChatPanelProvider><APage /></ChatPanelProvider>, { api });
    await userEvent.click(screen.getByRole("button", { name: "Open chat about merchant" }));
    expect(await screen.findByRole("dialog", { name: "Chat about Merchant" })).toHaveTextContent("Ask about Merchant.");
    expect(api.getChat).toHaveBeenCalledWith("product.merchant");
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("uses the general chat on pages without their own", async () => {
    const api = fakeApi({ getChat: vi.fn().mockResolvedValue({ id: "general", messages: [] }) });
    renderWith(<ChatPanelProvider><p>a list</p></ChatPanelProvider>, { api });
    await userEvent.click(screen.getByRole("button", { name: "Open chat" }));
    expect(await screen.findByText(/what's waiting for you/)).toBeInTheDocument();
    expect(api.getChat).toHaveBeenCalledWith("general");
  });

  it("stays out of the way on pages with their own chat box", () => {
    renderWith(<ChatPanelProvider><APage none /></ChatPanelProvider>);
    expect(screen.queryByRole("button", { name: /Open chat/ })).toBeNull();
  });
});

describe("New Run's chat", () => {
  it("opens by itself the first time, has no modes, and fills in the form", async () => {
    sessionStorage.clear();
    const { NewRunPage } = await import("../pages/NewRunPage");
    const reply = { kind: "new_run", answer: "This reads as a feature.", changes: [], plan: false, goto: null, design: null, why: "", new_run: { kind: "feature", start: "brief", title: "Gym bookings", idea: "Let gyms take bookings", markets: [] } };
    const api = fakeApi({
      getChat: vi.fn().mockResolvedValue({ id: "new-run", messages: [] }),
      sendChat: vi.fn().mockResolvedValue({ id: "m1", user: "priya", text: "Let gyms take bookings", mode: "auto", pointed_at: [], reply, at: new Date().toISOString() }),
    });
    renderWith(<ChatPanelProvider><NewRunPage /></ChatPanelProvider>, { api });
    const side = await screen.findByRole("dialog", { name: "Describe what you want to build" });
    expect(within(side).queryByRole("group", { name: "Chat mode" })).toBeNull();
    await userEvent.type(within(side).getByRole("textbox"), "Let gyms take bookings{Enter}");
    await waitFor(() => expect(screen.getByLabelText(/Title/)).toHaveValue("Gym bookings"));
    expect(api.sendChat).toHaveBeenCalledWith("new-run", expect.objectContaining({ mode: "auto" }));
  });
});
