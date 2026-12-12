/**
 * O CRON DA COBRANÇA DO REVENDEDOR (spec §8): de hora em hora, pelo scheduler.
 *
 * Uma hora basta: a reativação vem pelo aviso do provedor, em segundos, e a
 * régua conta em dias. Chave desligada → sai sem auditar. Rodada que mudou
 * alguma coisa → uma linha `cobranca.rodada` com as contagens; rodada vazia, ou
 * só com leituras que falharam, não audita (cron-audita-so-quando-ha-efeito).
 * A empresa parada é filtrada na régua (`ehOperante` em lib/cobranca).
 * Fora de `bloquear`, religa o que a falta de Otis Coins desligou, com ou sem o
 * módulo de cobrança ligado. O alerta de custo anormal também roda sempre: o
 * custo é da plataforma.
 */
import { randomUUID } from "node:crypto";

import type { NextRequest } from "next/server";

import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { autorizaCron } from "@/lib/auth/cron-auth";
import { rodadaDaCobranca } from "@/lib/cobranca/rodada";
import { moduloLigado } from "@/lib/instalacao/modulos";
import { logger } from "@/lib/logger";
import { alertarCustoAnormal } from "@/lib/otis/alerta-de-custo";
import { liberarSemBloqueio } from "@/lib/otis/liberar";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const LINHA_DA_RODADA = {
  action: "cobranca.rodada",
  actorUserId: null,
  bypassedRls: true,
  resourceType: "cobranca",
} as const;

async function handle(req: NextRequest) {
  const requestId = randomUUID();
  if (!autorizaCron(req)) return fail("forbidden", "Cron secret missing or invalid.", 403, { requestId });
  const admin = createAdminClient();
  const otisLiberadas = await liberarSemBloqueio(admin);
  const otisAlertas = await alertarCustoAnormal(admin);
  if (!(await moduloLigado(admin, "cobranca"))) {
    if (otisLiberadas + otisAlertas > 0) await audit({ ...LINHA_DA_RODADA, requestId, metadata: { otisLiberadas, otisAlertas } });
    return ok({ pulado: "modulo_desligado" }, { requestId });
  }

  const resumo = await rodadaDaCobranca(admin);
  const { data: otisCiclos, error: eOtis } = await admin.rpc("fn_otis_virar_ciclos");
  if (eOtis) logger.warn("otis.virada_falhou", { requestId, error: eOtis.message });
  const efeito = resumo.relidas + resumo.avisos + resumo.suspensas + resumo.reativadas + resumo.canceladas + resumo.avisosDeIa + (otisCiclos ?? 0) + otisLiberadas + otisAlertas;
  if (efeito > 0) {
    await audit({ ...LINHA_DA_RODADA, requestId, metadata: { ...resumo, otisCiclos: otisCiclos ?? 0, otisLiberadas, otisAlertas } });
  }
  if (resumo.falhas > 0) logger.warn("cobranca.rodada_com_falhas", { falhas: resumo.falhas });
  return ok(resumo, { requestId });
}

export const GET = handle;
export const POST = handle;
