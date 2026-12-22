import { describe, expect, it } from "vitest";

import { mensagemPodeSerReenviada, type MensagemParaReenvio } from "@/lib/messaging/tentar-de-novo";

const falhou: MensagemParaReenvio = {
  direction: "outbound",
  status: "failed",
  external_id: null,
  error_code: "send_failed",
  sent_via: "user",
  type: "text",
};

describe("mensagemPodeSerReenviada — o reenvio nunca duplica o que pode ter saído", () => {
  it("falha que o canal nunca aceitou, digitada por pessoa: pode", () => {
    expect(mensagemPodeSerReenviada(falhou)).toBe(true);
    expect(mensagemPodeSerReenviada({ ...falhou, type: "image" })).toBe(true);
    expect(mensagemPodeSerReenviada({ ...falhou, error_code: "channel_disabled" })).toBe(true);
  });

  it("o canal já deu id à mensagem (external_id): pode ter chegado, não reenvia", () => {
    expect(mensagemPodeSerReenviada({ ...falhou, external_id: "3EB0ABC" })).toBe(false);
  });

  it("send_timeout (recover-stuck-messages): envio sem confirmação, não reenvia", () => {
    expect(mensagemPodeSerReenviada({ ...falhou, error_code: "send_timeout" })).toBe(false);
  });

  it("só falha de saída digitada por pessoa", () => {
    expect(mensagemPodeSerReenviada({ ...falhou, status: "sent" })).toBe(false);
    expect(mensagemPodeSerReenviada({ ...falhou, status: "delivered" })).toBe(false);
    expect(mensagemPodeSerReenviada({ ...falhou, direction: "inbound" })).toBe(false);
    expect(mensagemPodeSerReenviada({ ...falhou, sent_via: "ai" })).toBe(false);
    expect(mensagemPodeSerReenviada({ ...falhou, type: "template" })).toBe(false);
  });
});
