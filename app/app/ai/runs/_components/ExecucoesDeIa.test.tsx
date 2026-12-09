/**
 * O `?provider=` da URL tem de chegar à rota (ela o descartava, e a lista vinha
 * inteira), somar ao filtro de falhas, e a linha tem de dizer o nome do
 * provedor, não o id da coluna.
 */
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ExecucoesDeIa } from "./ExecucoesDeIa";

const substituir = vi.fn();
let busca = "";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: substituir }),
  usePathname: () => "/app/ai/runs",
  useSearchParams: () => new URLSearchParams(busca),
}));

const LINHA = {
  id: "r1",
  purpose: "sentiment_classify",
  pontoRotulo: "Medir o clima da conversa",
  provider: "anthropic",
  provedorRotulo: "Anthropic (Claude)",
  model: "anthropic/claude-haiku-4-5",
  status: "ok",
  error_code: null,
  error_message: null,
  http_status: null,
  consequencia: null,
  oQueFazer: null,
  porQueEsteModelo: null,
  input_tokens: 40,
  output_tokens: 3,
  cost_cents: 0.000168,
  latency_ms: 361,
  created_at: "2026-09-23T12:00:00Z",
};

let pedidas: string[] = [];

beforeEach(() => {
  pedidas = [];
  substituir.mockClear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      pedidas.push(url);
      return new Response(
        JSON.stringify({ data: { execucoes: [LINHA], resumo: { total: 1, erros: 0, porCodigo: [] } } }),
        { status: 200 },
      );
    }),
  );
});

afterEach(() => vi.unstubAllGlobals());

describe("ExecucoesDeIa — o filtro por provedor", () => {
  it("o ?provider= da URL chega à rota, e a linha nomeia o provedor", async () => {
    busca = "provider=anthropic";
    render(<ExecucoesDeIa />);
    await screen.findByTestId("execucao-r1");
    expect(pedidas).toEqual(["/api/v1/ai/runs?provider=anthropic"]);
    expect(screen.getByTestId("execucao-r1")).toHaveTextContent(
      "Anthropic (Claude) · anthropic/claude-haiku-4-5",
    );
    // Fração de centavo não vira "US$ 0,00": 0,000168 centavo = US$ 0,000002.
    expect(screen.getByTestId("execucao-r1")).not.toHaveTextContent(/US\$\s?0,00(?!0)/);
    expect(screen.getByTestId("execucao-r1")).toHaveTextContent(/US\$\s?0,000002/);
  });

  it("o filtro de falhas soma ao do provedor, não o substitui", async () => {
    busca = "provider=anthropic";
    render(<ExecucoesDeIa />);
    fireEvent.click(await screen.findByTestId("filtro-erros"));
    await waitFor(() => expect(pedidas).toContain("/api/v1/ai/runs?status=erro&provider=anthropic"));
  });
});
