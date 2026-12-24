import { describe, expect, it } from "vitest";
import { DESIGNER_QUESTIONS, localBrief } from "../mock/brief";
import { DOMAIN_PACKS } from "../mock/domains";
import * as S from "../mock/standards";

const company = S.company();
const turn = (description: string, extra = {}) => ({ name: "X", description, answers: [], choices: {}, chat: [], ...extra });

describe("demo design brief", () => {
  it("asks a designer's questions first and checks the north star", () => {
    const b = localBrief(turn("Dating for cat owners at the clinic, with appointments for health checks"), company, DOMAIN_PACKS, S.catalog());
    expect(b.questions).toHaveLength(DESIGNER_QUESTIONS.length);
    expect(b.suggestions).toHaveLength(0);
    expect(b.fit.status).toBe("conflict");
    expect(b.understanding).toContain(company.north_star!);
  });

  it("fits when the product serves the north star", () => {
    expect(localBrief(turn("Checkout and receipts for merchants"), company, DOMAIN_PACKS, S.catalog()).fit.status).toBe("fits");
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
});
