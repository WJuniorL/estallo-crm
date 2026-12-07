import { describe, expect, it } from "vitest";

import { decidirInatividade, INATIVIDADE_AUSENTE_MS, motivoDaAbertura } from "./presenca";

describe("motivoDaAbertura", () => {
  it("sessão nova é login; a mesma sessão é entrada; sem sessão é entrada", () => {
    expect(motivoDaAbertura(null, "s1")).toBe("login");
    expect(motivoDaAbertura("s1", "s2")).toBe("login");
    expect(motivoDaAbertura("s1", "s1")).toBe("entrada");
    expect(motivoDaAbertura("s1", null)).toBe("entrada");
  });
});

describe("decidirInatividade", () => {
  const agoraEm = 10 * INATIVIDADE_AUSENTE_MS;
  const parado = agoraEm - INATIVIDADE_AUSENTE_MS;
  const ativo = agoraEm - 1000;

  it("online parado há 30 min vira ausente; ativo fica", () => {
    expect(decidirInatividade({ status: "online", ultimaInteracaoEm: parado, agoraEm, ausentePorInatividade: false })).toBe("ausente");
    expect(decidirInatividade({ status: "online", ultimaInteracaoEm: ativo, agoraEm, ausentePorInatividade: false })).toBeNull();
  });

  it("só volta a online quem a inatividade tirou", () => {
    expect(decidirInatividade({ status: "ausente", ultimaInteracaoEm: ativo, agoraEm, ausentePorInatividade: true })).toBe("online");
    expect(decidirInatividade({ status: "ausente", ultimaInteracaoEm: ativo, agoraEm, ausentePorInatividade: false })).toBeNull();
  });

  it("offline nunca é mexido pela inatividade", () => {
    expect(decidirInatividade({ status: "offline", ultimaInteracaoEm: ativo, agoraEm, ausentePorInatividade: true })).toBeNull();
    expect(decidirInatividade({ status: "offline", ultimaInteracaoEm: parado, agoraEm, ausentePorInatividade: false })).toBeNull();
  });
});
