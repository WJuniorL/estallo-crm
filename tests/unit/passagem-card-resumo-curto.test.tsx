// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { PassagemCard } from "@/components/inbox/PassagemCard";
import type { CartaoDaPassagem } from "@/lib/escalacao/cartao-da-passagem";

vi.mock("@/hooks/i18n/useT", () => ({ useT: () => (s: string) => s }));
vi.mock("@/hooks/i18n/useLocaleDeData", () => ({ useLocaleDeData: () => undefined }));
afterEach(cleanup);

const base = {
  recolhido: false,
  anonimizada: false,
  estado: "aberta",
  titulo: "Por que a IA passou para você",
  motivo: "O cliente pediu para falar com uma pessoa",
  criadoEm: "2026-12-07T12:00:00Z",
  textoDeQuemPassou: "Pediu desconto acima do permitido.",
  clienteQuer: "iPhone 17 no Pix; falta a condição.",
  tentativas: [],
  falaDoCliente: "quero desconto",
  resumo: "Contexto acumulado enorme",
  semContexto: false,
  aviso: null,
  acao: { tipo: "nenhuma" },
} as unknown as CartaoDaPassagem;

const abrir = (cartao: CartaoDaPassagem) => {
  render(<PassagemCard cartao={cartao} contatoId={null} onAssumir={() => {}} assumindo={false} />);
  return screen.getByText("Ver contexto completo").closest("details")!;
};

it("mostra motivo e resumo, e deixa o dossiê recolhido", () => {
  const dossie = abrir(base);
  expect(dossie.open).toBe(false);
  expect(dossie.textContent).toContain("Contexto acumulado enorme");
  for (const curto of [base.textoDeQuemPassou!, base.clienteQuer!])
    expect(dossie.textContent).not.toContain(curto);
});

it("sem nada curto para mostrar, o dossiê nasce aberto", () => {
  expect(abrir({ ...base, textoDeQuemPassou: null, clienteQuer: null }).open).toBe(true);
});
