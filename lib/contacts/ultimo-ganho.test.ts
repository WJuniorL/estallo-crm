import { describe, expect, it } from "vitest";

import { rotuloDoUltimoGanho } from "./ultimo-ganho";

const t = (s: string) => s;
const agora = new Date(2026, 11, 18, 8, 0, 0); // 18/12/2026 08:00, horário local

describe("rotuloDoUltimoGanho", () => {
  it("hoje, ontem e N dias atrás (dias de calendário, não blocos de 24h)", () => {
    expect(rotuloDoUltimoGanho(new Date(2026, 11, 18, 0, 5).toISOString(), t, agora)).toBe("hoje");
    expect(rotuloDoUltimoGanho(new Date(2026, 11, 17, 23, 0).toISOString(), t, agora)).toBe("ontem");
    expect(rotuloDoUltimoGanho(new Date(2026, 11, 16, 9, 0).toISOString(), t, agora)).toBe("2 dias atrás");
    expect(rotuloDoUltimoGanho(new Date(2026, 10, 18, 9, 0).toISOString(), t, agora)).toBe("30 dias atrás");
  });

  it("nunca ganhou: traço", () => {
    expect(rotuloDoUltimoGanho(null, t, agora)).toBe("—");
  });
});
