/**
 * GET /api/v1/otis/saldo — o saldo de Otis Coins da organização ativa, para o
 * chip do topo de `/app`. Mais leve que `/api/v1/ai/usage`, que agrega o período
 * inteiro: aqui é uma linha, relida de tempos em tempos.
 *
 * Auth: sessão, gerente ou acima (quem abre a tela de Uso de IA). A organização
 * vem da sessão, nunca do corpo. `saldo: null` = organização isenta (sem linha de
 * saldo): o chip não aparece, como a faixa vermelha também não.
 */
import { randomUUID } from "node:crypto";

import { ok } from "@/lib/api/wrappers";
import { requireRole } from "@/lib/auth/require-role";
import { logger } from "@/lib/logger";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "otis_saldo" });
  if (!authz.ok) return authz.response;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("otis_saldos")
    .select("franquia_coins, recarga_coins, franquia_concedida")
    .eq("organization_id", authz.org.orgId)
    .maybeSingle();
  // Leitura falha vira "sem saldo": o chip some em vez de mostrar um número errado.
  if (error) logger.warn("otis_saldo.leitura_falhou", { requestId, error: error.message });

  return ok(
    {
      saldo: data
        ? {
            total: data.franquia_coins + data.recarga_coins,
            franquia_concedida: data.franquia_concedida,
          }
        : null,
    },
    { requestId },
  );
}
