import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ autorizado: true, ligada: true, rodada: vi.fn(), audit: vi.fn(), ciclos: 0, liberar: vi.fn(), alertar: vi.fn() }));
vi.mock("@/lib/otis/alerta-de-custo", () => ({ alertarCustoAnormal: h.alertar }));
vi.mock("@/lib/otis/liberar", () => ({ liberarSemBloqueio: h.liberar }));
vi.mock("@/lib/auth/cron-auth", () => ({ autorizaCron: () => h.autorizado }));
vi.mock("@/lib/instalacao/modulos", () => ({ moduloLigado: async () => h.ligada }));
vi.mock("@/lib/cobranca/rodada", () => ({ rodadaDaCobranca: h.rodada }));
vi.mock("@/lib/audit", () => ({ audit: h.audit }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ rpc: async () => ({ data: h.ciclos, error: null }) }) }));

import { GET } from "./route";

const VAZIA = { relidas: 0, falhas: 0, avisos: 0, suspensas: 0, reativadas: 0, canceladas: 0, avisosDeIa: 0 };
const chamar = () => GET(new NextRequest("http://localhost/api/v1/cron/cobranca"));

beforeEach(() => {
  vi.clearAllMocks();
  h.autorizado = true;
  h.ligada = true;
  h.ciclos = 0;
  h.rodada.mockResolvedValue(VAZIA);
  h.liberar.mockResolvedValue(0);
  h.alertar.mockResolvedValue(0);
});

describe("cron da cobrança", () => {
  it("sem o segredo do cron: 403 (o molde das rotas de cron) e nada roda", async () => {
    h.autorizado = false;
    expect((await chamar()).status).toBe(403);
    expect(h.rodada).not.toHaveBeenCalled();
  });

  it("chave desligada: sai sem rodar e sem auditar", async () => {
    h.ligada = false;
    const res = await chamar();
    expect((await res.json()).data).toEqual({ pulado: "modulo_desligado" });
    expect(h.rodada).not.toHaveBeenCalled();
    expect(h.audit).not.toHaveBeenCalled();
  });

  it("⭐ rodada com efeito: uma linha cobranca.rodada com as contagens", async () => {
    h.rodada.mockResolvedValue({ ...VAZIA, relidas: 3, suspensas: 1 });
    await chamar();
    expect(h.audit).toHaveBeenCalledOnce();
    expect(h.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "cobranca.rodada", metadata: { ...VAZIA, relidas: 3, suspensas: 1, otisCiclos: 0, otisLiberadas: 0, otisAlertas: 0 } }));
  });

  it("virar o ciclo de Otis Coins é efeito: audita", async () => {
    h.ciclos = 2;
    await chamar();
    expect(h.audit).toHaveBeenCalledWith(expect.objectContaining({ metadata: { ...VAZIA, otisCiclos: 2, otisLiberadas: 0, otisAlertas: 0 } }));
  });

  it("religar conversa fora de `bloquear` é efeito, com o módulo ligado ou não", async () => {
    h.liberar.mockResolvedValue(3);
    await chamar();
    h.ligada = false;
    await chamar();
    expect(h.audit).toHaveBeenCalledTimes(2);
    expect(h.audit).toHaveBeenLastCalledWith(expect.objectContaining({ action: "cobranca.rodada", metadata: { otisLiberadas: 3, otisAlertas: 0 } }));
  });

  it("alerta de custo novo é efeito, com o módulo de cobrança desligado", async () => {
    h.ligada = false;
    h.alertar.mockResolvedValue(1);
    await chamar();
    expect(h.audit).toHaveBeenCalledWith(expect.objectContaining({ metadata: { otisLiberadas: 0, otisAlertas: 1 } }));
  });

  it("rodada vazia (ou só com leituras que falharam) não audita", async () => {
    await chamar();
    h.rodada.mockResolvedValue({ ...VAZIA, falhas: 2 });
    await chamar();
    expect(h.audit).not.toHaveBeenCalled();
  });
});
