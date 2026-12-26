import { describe, expect, it } from "vitest";
import { DESIGNER_QUESTIONS, localBrief } from "../mock/brief";
import { DOMAIN_PACKS } from "../mock/domains";
import * as S from "../mock/standards";

const company = S.company();
const by0 = (b: { suggestions: { area: string }[] }) => b.suggestions.find((s) => s.area === "brand");
const turn = (description: string, extra = {}) => ({ name: "X", description, answers: [], choices: {}, chat: [], ...extra });

describe("demo design brief", () => {
  const withCompany = { product_brief: { who: "", feel: "", apps: "", must: "", avoid: "", scope: "company" as const, use_company: true } };

  it("asks a designer's questions first and checks the north star when asked to use the company's goals", () => {
    const b = localBrief(turn("Dating for cat owners at the clinic, with appointments for health checks", withCompany), company, DOMAIN_PACKS, S.catalog());
    expect(b.questions).toHaveLength(DESIGNER_QUESTIONS.length);
    expect(b.suggestions).toHaveLength(0);
    expect(b.fit.status).toBe("conflict");
    expect(b.understanding).toContain(company.north_star!);
  });

  it("fits when the product serves the north star", () => {
    expect(localBrief(turn("Checkout and receipts for merchants", withCompany), company, DOMAIN_PACKS, S.catalog()).fit.status).toBe("fits");
    expect(localBrief(turn(""), company, DOMAIN_PACKS, S.catalog()).fit.status).toBe("unclear");
  });

  it("suggests all 7 areas once answered, and keeps the design lead's picks", () => {
    const b = localBrief(
      turn("A health app for patients", {
        answers: [{ question: "How should it feel?", answer: "Friendly and warm" }],
        choices: { tables: { label: "Roomy" }, brand: { custom: "Our blue #1d4ed8" } },
      }),
      company,
      DOMAIN_PACKS,
      S.catalog(),
    );
    expect(b.suggestions.map((s) => s.area)).toEqual(["direction", "libraries", "brand", "forms", "tables", "domain", "words"]);
    const by = Object.fromEntries(b.suggestions.map((s) => [s.area, s]));
    expect(by.domain.recommended).toBe("healthcare");
    expect(by.direction.recommended).toBe("warm");
    expect(by.tables.recommended).toBe("roomy");
    expect(by.brand.title).toBe("Our blue #1d4ed8");
    for (const s of b.suggestions) expect(s.choices.map((c) => c.id)).toContain(s.recommended);
  });

  it("works to the design system brief, not the company, unless it serves the whole company", () => {
    const pb = { who: "Women 18 to 60, mostly on phones", feel: "Gentle, warm, encouraging", apps: "Phone app (Android and iPhone)", must: "Health details kept private; AAA contrast", avoid: "Red for a missed day" };
    const answers = [
      { question: "How should it feel?", answer: "Friendly and warm" },
      { question: "What are the forms like?", answer: "Short and simple; Sensitive personal data" },
    ];
    const b = localBrief(turn("A private wellness companion: routine, meals, cycle and mood", { product_brief: pb, answers }), company, DOMAIN_PACKS, S.catalog());
    expect(b.understanding).not.toContain(company.north_star!);
    expect(b.understanding).toContain("It must have: health details kept private");
    expect(b.understanding).toContain("It should avoid: red for a missed day");
    expect(JSON.stringify(by0(b))).toContain("AAA contrast for text");
    expect(b.understanding).toContain("Android and iPhone");
    expect(b.fit.note).not.toMatch(/north star directly/);
    const by = Object.fromEntries(b.suggestions.map((s) => [s.area, s]));
    expect(by.domain.recommended).toBe("healthcare");
    expect(by.forms.recommended).toBe("single");
    expect(by.brand.title).toMatch(/plum/i);
    expect(JSON.stringify(b.suggestions)).not.toMatch(/payout|money/i);
    for (const s of b.suggestions) expect(s.choices.map((c) => c.id)).toContain(s.recommended);
  });

  it("suggests no domain rather than guessing payments, and shows the details of the choice picked", () => {
    const b = localBrief(turn("A recipe swapping club", { answers: [{ question: "Who mostly uses it?", answer: "A mix" }], choices: { domain: { label: "Retail and e-commerce" }, forms: { label: "Step by step" } } }), company, DOMAIN_PACKS, S.catalog());
    const by = Object.fromEntries(b.suggestions.map((s) => [s.area, s]));
    expect(by.domain.title).toBe("Retail and e-commerce");
    expect(by.domain.bullets.join(" ")).not.toMatch(/Money|payout/);
    expect(by.forms.bullets.join(" ")).toMatch(/progress/);
    const fresh = localBrief(turn("A recipe swapping club", { answers: [{ question: "Who mostly uses it?", answer: "A mix" }] }), company, DOMAIN_PACKS, S.catalog());
    expect(fresh.suggestions.find((s) => s.area === "domain")!.recommended).toBe("none");
  });

  it("turns brand words into the starting brand", async () => {
    const { brandFromBrief } = await import("../mock/brief");
    const base = S.designSystems()[0].versions[0].brand;
    expect(brandFromBrief({ choices: { brand: { custom: "Soft plum #8a4f7d on warm off-white, rounded corners, rounded friendly font" } } }, undefined, base)).toMatchObject({ primary: "#8a4f7d", neutral: "stone", radius: "round", font_heading: "rounded", font_body: "rounded" });
    expect(brandFromBrief({ choices: { brand: { label: "Trust blue" } } }, undefined, base).primary).toBe("#2563eb");
    expect(brandFromBrief({ choices: { brand: { label: "Your colour #8a4f7d" } }, chat: [{ role: "user", text: "Our colour is #8a4f7d, on a warm off-white" }] }, undefined, base)).toMatchObject({ primary: "#8a4f7d", neutral: "stone" });
  });
});
