/**
 * O PROVEDOR PERSONALIZADO (#1642): endpoint do operador, compatível com OpenAI.
 *
 * Duas coisas precisam ser verdadeiras ao mesmo tempo, e é isto que este
 * arquivo mede:
 *
 *  1. A tela OFERECE a opção (está em `PROVEDORES`, com o rótulo da issue) —
 *     e, sendo ela da lista, os testes de par já a cobram no registry, no
 *     seletor do agente e nos pontos de escrita.
 *  2. Sem ENDEREÇO nada é chamado. O provedor não tem endpoint canônico: cair
 *     no da OpenAI seria mandar a chave de um gateway privado para a OpenAI,
 *     silenciosamente. A recusa é medida nos dois caminhos (registry de
 *     produção e ensaio da aba Teste).
 */
import { generateText } from "ai";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createDefaultRegistry } from "@/lib/agent-engine/edge/llm/providers";
import { buildModel } from "@/lib/ai/runtime/agent";
import { IDS_COM_CHAVE, PROVEDORES, PROVEDOR_POR_ID } from "@/lib/ai/pontos/provedores";
import { fetchParaDestinoDaOrganizacao } from "@/lib/automation/destinos-internos-autorizados";

// O DNS é controlado aqui: a régua de destino resolve o nome antes de a chave
// sair, e o teste não pode depender da rede de quem roda. Nome fora do mapa
// resolve para um IP público; os do mapa imitam um serviço do compose e um
// nome público que passou a apontar para dentro.
const dns = vi.hoisted(() => ({
  mapa: { db: "172.18.0.5", "virou-interno.exemplo": "10.0.0.7" } as Record<string, string>,
}));
vi.mock("node:dns/promises", () => {
  const lookup = vi.fn(async (nome: string) => [{ address: dns.mapa[nome] ?? "93.184.216.34", family: 4 }]);
  return { lookup, default: { lookup } };
});

const registry = createDefaultRegistry();
const ENDERECO = "https://gateway.exemplo/v1";

describe("a opção existe e é executável", () => {
  it("está na lista de quem tem chave, com o rótulo da issue", () => {
    expect(IDS_COM_CHAVE).toContain("custom");
    expect(PROVEDOR_POR_ID.get("custom")?.rotulo).toBe(
      "Provedor personalizado (compatível com OpenAI)",
    );
  });

  it("se declara compatível com endpoint próprio (é o que habilita o campo)", () => {
    const custom = PROVEDORES.find((p) => p.id === "custom");
    expect(custom?.aceitaEndpointProprio).toBe(true);
    // E aponta para documentação de verdade — o link "Onde pegar a chave" do
    // diálogo usa este campo, e ele não pode virar 404.
    expect(custom?.ondePegarAChave).toMatch(/^https:\/\//);
  });

  it("no registry: SEM endereço a chamada é recusada, COM endereço vira modelo", () => {
    expect(() => registry.custom!("chave", "gpt-x")).toThrow(/custom_provider_sem_base_url/);
    expect(registry.custom!("chave", "gpt-x", ENDERECO)).toBeDefined();
  });

  it("no ensaio (aba Teste), a mesma recusa — ensaio e produção concordam", () => {
    expect(() => buildModel("custom", "chave", "gpt-x")).toThrow(/custom_provider_sem_base_url/);
    expect(buildModel("custom", "chave", "gpt-x", ENDERECO)).toBeDefined();
  });
});

/**
 * A URL é escolhida pelo admin de UMA empresa e quem chama é o SERVIDOR. Sem a
 * régua de destino (`motivoDaRecusaDeDestino(…, "organizacao")`, decisão 22-d),
 * numa instalação com várias empresas uma delas sondaria a rede interna
 * (loopback, metadados de nuvem, serviços do compose) pelo teste de conexão e
 * pelo turno do agente, e mandaria a chave para lá.
 */
describe("o endereço da empresa não alcança a rede interna do servidor", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("no turno do agente, cada chamada passa pela régua: interno é recusado, público segue sem redirect", async () => {
    const interno = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    const guardado = fetchParaDestinoDaOrganizacao(interno);

    await expect(guardado("http://db/v1/chat/completions", { method: "POST" })).rejects.toThrow(
      "unsafe_url:private_ip",
    );
    expect(interno).not.toHaveBeenCalled();

    await guardado("https://gw.exemplo/v1/chat/completions", { method: "POST" });
    expect((interno.mock.calls[0] as [string, RequestInit])[1].redirect).toBe("manual");

    interno.mockResolvedValueOnce(new Response(null, { status: 307, headers: { location: "http://10.0.0.1/" } }));
    await expect(guardado("https://gw.exemplo/v1/chat/completions", { method: "POST" })).rejects.toThrow(
      "unsafe_url:redirect_not_followed",
    );
  });

  it.each([
    ["registry do turno", () => registry.custom!("sk-x", "gpt-x", "http://127.0.0.1:4000/v1")],
    ["ensaio da aba Teste", () => buildModel("custom", "sk-x", "gpt-x", "http://127.0.0.1:4000/v1")],
  ])("o modelo do provedor personalizado usa a régua (%s)", async (_rotulo, montar) => {
    const espiao = vi.fn();
    vi.stubGlobal("fetch", espiao);

    await expect(generateText({ model: montar(), prompt: "oi", maxRetries: 0 })).rejects.toThrow(
      /unsafe_url:private_host/,
    );
    expect(espiao, "a chamada do modelo saiu para loopback").not.toHaveBeenCalled();
  });
});
