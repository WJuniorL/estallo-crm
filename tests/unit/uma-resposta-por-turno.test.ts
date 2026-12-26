/**
 * Um turno, uma resposta. Os textos vêm dos 26 turnos medidos em produção entre
 * 17 e 26/12/2026 em que o cliente recebeu a mesma resposta mais de uma vez.
 */
import type { ToolSet } from "ai";
import { beforeEach, describe, expect, it } from "vitest";

import { sendInBubbles } from "@/lib/agent-engine/agent/split-message";
import { mensagemProvisoria, umaRespostaPorTurno } from "@/lib/agent-engine/agent/uma-resposta-por-turno";

let enviadas: string[] = [];
let recusarProxima = false;
type Resultado = { ok: boolean; error?: { code: string }; proximo_passo?: string };

function turno() {
  const tools = umaRespostaPorTurno({
    send_message: {
      execute: async ({ body }: { body: string }) => {
        await new Promise((r) => setTimeout(r, 5)); // a pausa humana
        if (recusarProxima) {
          recusarProxima = false;
          return { ok: false, error: { code: "promise_semantic" } };
        }
        enviadas.push(body);
        return { ok: true, status: "enviada" };
      },
    },
    crm_query_external_data: { execute: async () => ({ ok: true, linhas: [] }) },
  } as unknown as ToolSet);
  const chama = (nome: string, input: unknown) =>
    (tools[nome]!.execute as (i: unknown, o: unknown) => Promise<Resultado>)(input, {});
  return {
    envia: (body: string, produto_codigo?: string) => chama("send_message", { body, produto_codigo }),
    consulta: () => chama("crm_query_external_data", {}),
  };
}

beforeEach(() => {
  enviadas = [];
  recusarProxima = false;
});

describe("umaRespostaPorTurno", () => {
  it("o caso da tela: o segundo «Bom dia» não sai, e o modelo sabe por quê", async () => {
    const t = turno();
    expect((await t.envia("Bom dia, Marcos! 😊")).proximo_passo).toMatch(/encerre o turno/);
    expect((await t.envia("Bom dia, Marcos! Como posso te ajudar?")).error?.code).toBe("resposta_ja_enviada");
    expect(enviadas).toEqual(["Bom dia, Marcos! 😊"]);
  });

  it("a mesma resposta reescrita não sai, nem depois de uma consulta", async () => {
    const t = turno();
    await t.envia("Em 10x fica R$ 250,70 por mês. Você prefere seguir em 10x?");
    await t.consulta();
    await t.envia("Em 10 parcelas, fica R$ 250,70 por mês. Essa opção funciona pra você?");
    expect(enviadas).toHaveLength(1);
  });

  it("duas chamadas na mesma etapa: só uma sai", async () => {
    const t = turno();
    const r = await Promise.all([t.envia("Boa tarde! Temos sim."), t.envia("Temos sim, boa tarde!")]);
    expect(r.map((x) => x.ok)).toEqual([true, false]);
    expect(enviadas).toEqual(["Boa tarde! Temos sim."]);
  });

  it("depois de «vou confirmar», a resposta de verdade sai, uma vez", async () => {
    const t = turno();
    await t.envia("Vou confirmar se temos o iPhone 17 Pro seminovo e já te retorno.");
    await t.consulta();
    await t.envia("Temos sim o iPhone 17 Pro seminovo, por *R$ 6.999,00*. Te atende?");
    await t.envia("O 17 Pro seminovo está por *R$ 6.999,00*. Quer seguir?");
    expect(enviadas).toHaveLength(2);
    expect(enviadas[1]).toMatch(/^Temos sim/);
  });

  it("vale também quando o aviso e a consulta saem na mesma etapa", async () => {
    const t = turno();
    await Promise.all([t.envia("Vou confirmar e já te retorno."), t.consulta()]);
    await t.envia("Temos sim, por *R$ 6.999,00*.");
    expect(enviadas).toHaveLength(2);
  });

  it("«vou confirmar» sem consulta nenhuma não dá direito a outra mensagem", async () => {
    const t = turno();
    await t.envia("Vou confirmar com a equipe.");
    await t.envia("Já estou confirmando com a equipe para você.");
    expect(enviadas).toHaveLength(1);
  });

  it("envio vetado não conta: o modelo reescreve e a resposta sai", async () => {
    const t = turno();
    recusarProxima = true;
    await t.envia("Garanto o desconto.");
    await t.envia("Vou confirmar o valor.");
    await t.consulta();
    recusarProxima = true;
    await t.envia("Garanto por R$ 1,00.");
    await t.envia("Fica R$ 3.900,00.");
    expect(enviadas).toEqual(["Vou confirmar o valor.", "Fica R$ 3.900,00."]);
  });

  it("a resposta picotada sai inteira: três bolhas são UM envio", async () => {
    const bolhas: string[] = [];
    const tools = umaRespostaPorTurno({
      send_message: {
        execute: async ({ body }: { body: string }) => {
          await sendInBubbles(body, {
            enabled: true,
            maxChars: 600,
            maxBubbles: 3,
            sleep: async () => {},
            jitter: () => 0,
            send: async (b) => (bolhas.push(b), { kind: "sent" }),
          });
          return { ok: true };
        },
      },
    } as unknown as ToolSet);
    const envia = (body: string) =>
      (tools.send_message!.execute as (i: unknown, o: unknown) => Promise<Resultado>)({ body }, {});
    expect((await envia("Bom dia, Marcos!\n\nTemos o 17 sim.\n\nQual cor você prefere?")).ok).toBe(true);
    expect((await envia("Temos o 17, qual cor?")).ok).toBe(false);
    expect(bolhas).toEqual(["Bom dia, Marcos!", "Temos o 17 sim.", "Qual cor você prefere?"]);
  });

  it("fotos de dois produtos saem; o mesmo produto de novo, não", async () => {
    const t = turno();
    await t.envia("Este é o 15 Pro.", "ip15pro");
    await t.envia("E este é o 16.", "ip16");
    await t.envia("Aqui o 16 de novo.", "ip16");
    expect(enviadas).toHaveLength(2);
  });
});

describe("mensagemProvisoria", () => {
  it.each([
    "Vou confirmar se temos o iPhone 17 Pro seminovo e já te retorno.",
    "Certo! Vou confirmar as opções de iPhone 11 seminovo com a equipe. Você é de qual cidade?",
    "Deixa eu verificar aqui.",
    "Só um momento, por favor.",
    "Voy a consultar la disponibilidad.",
  ])("sim: %s", (t) => expect(mensagemProvisoria(t)).toBe(true));

  it.each([
    "Bom dia, Marcos! 😊",
    "No momento, temos seminovos do iPhone 14 ao 17.",
    "Perfeito! O iPhone 18 Pro Max está por *R$ 9.899,00*. Você prefere 256 GB ou 512 GB?",
  ])("não: %s", (t) => expect(mensagemProvisoria(t)).toBe(false));
});
