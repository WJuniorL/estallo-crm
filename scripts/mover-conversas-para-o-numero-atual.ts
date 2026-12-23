/**
 * Retroativo de `lib/channels/conversas-seguem-o-numero.ts`.
 *
 * A rotina nova roda no momento em que a instância nova passa a valer. Quem já
 * reconectou ANTES dela existir ficou com conversas apontando para a instância
 * velha, e nada vai dispará-la de novo — este script faz a varredura uma vez.
 *
 * Duas passadas, ambas só sobre canal WAHA ativo e em WORKING:
 *   1. canal com número gravado: procura, na mesma organização, outro canal com
 *      aquele número que esteja arquivado ou fora de WORKING;
 *   2. canal SEM número gravado (o caso em que a instância velha ainda estava
 *      ativa e a trava de número único impediu a nova de gravá-lo): pergunta ao
 *      transporte qual número ele atende e repete a procura. Só com
 *      `--consultar-waha`, porque fala com o WAHA uma vez por canal.
 *
 * Uso (na VPS, com o .env da instalação):
 *   npx tsx --env-file=.env scripts/mover-conversas-para-o-numero-atual.ts            # mostra o que faria
 *   npx tsx --env-file=.env scripts/mover-conversas-para-o-numero-atual.ts --gravar   # move
 *   ... --consultar-waha    # inclui a segunda passada
 *
 * Idempotente: rodar de novo não acha mais nada a mover. Filtra por organização
 * em todo comando, como o resto do código que usa a service role.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { CHANNEL_PROVIDER_WAHA } from "@/lib/channels/capabilities";
import {
  canaisQuePerderamONumero,
  conversasSeguemONumero,
  type CanalCandidato,
} from "@/lib/channels/conversas-seguem-o-numero";
import { numeroObservadoDaSessao } from "@/lib/channels/numero-observado";
import { getWahaClient } from "@/lib/waha/client";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !chave) {
  console.error("✗ falta NEXT_PUBLIC_SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY no ambiente");
  process.exit(2);
}
const gravar = process.argv.includes("--gravar");
const consultarWaha = process.argv.includes("--consultar-waha");
const db: SupabaseClient = createClient(url, chave, { auth: { persistSession: false } });

interface CanalVivo {
  id: string;
  organization_id: string;
  phone_number: string | null;
  waha_session_name: string | null;
}

async function canaisVivos(): Promise<CanalVivo[]> {
  const todos: CanalVivo[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await db
      .from("channel_sessions")
      .select("id, organization_id, phone_number, waha_session_name")
      .eq("provider", CHANNEL_PROVIDER_WAHA)
      .eq("status", "WORKING")
      .is("archived_at", null)
      .order("id")
      .range(de, de + 999);
    if (error) throw new Error(error.message);
    todos.push(...((data ?? []) as CanalVivo[]));
    if (!data || data.length < 1000) return todos;
  }
}

async function main() {
  const vivos = await canaisVivos();
  const waha = consultarWaha ? getWahaClient() : null;
  if (consultarWaha && !waha) {
    console.error("✗ --consultar-waha pede WAHA_API_BASE_URL e WAHA_API_KEY no ambiente");
    process.exit(2);
  }

  let aMover = 0;
  let movidas = 0;

  for (const canal of vivos) {
    let numero = canal.phone_number;
    if (!numero && waha && canal.waha_session_name) {
      try {
        const remoto = await waha.getVerifiedSession(canal.waha_session_name);
        numero = numeroObservadoDaSessao({
          jid: typeof remoto?.me?.id === "string" ? remoto.me.id : null,
          statusAoVivo: remoto?.status ?? null,
          gravado: null,
        });
      } catch (err) {
        console.warn(
          `! ${canal.id}: WAHA não respondeu (${err instanceof Error ? err.message : err})`,
        );
      }
    }
    if (!numero) continue;

    const { data: candidatos, error } = await db
      .from("channel_sessions")
      .select("id, status, archived_at")
      .eq("organization_id", canal.organization_id)
      .eq("provider", CHANNEL_PROVIDER_WAHA)
      .eq("phone_number", numero)
      .neq("id", canal.id);
    if (error) throw new Error(error.message);

    for (const antigoId of canaisQuePerderamONumero(
      (candidatos ?? []) as CanalCandidato[],
      canal.id,
    )) {
      const { count, error: contErr } = await db
        .from("conversations")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", canal.organization_id)
        .eq("channel_session_id", antigoId)
        .eq("channel", "whatsapp")
        .eq("is_group", false);
      if (contErr) throw new Error(contErr.message);
      if (!count) continue;
      aMover += count;
      console.info(
        `org ${canal.organization_id}: ${count} conversa(s) de ${antigoId} → ${canal.id}`,
      );
    }

    if (gravar) {
      const r = await conversasSeguemONumero(db, {
        organizationId: canal.organization_id,
        canalNovoId: canal.id,
        numero,
      });
      movidas += r.movidas;
    }
  }

  console.info(
    gravar
      ? `✓ ${movidas} conversa(s) movida(s) em ${vivos.length} canal(is) vivo(s) verificado(s)`
      : `→ ${aMover} conversa(s) a mover em ${vivos.length} canal(is) vivo(s). Rode com --gravar para mover.`,
  );
}

main().catch((err) => {
  console.error("✗", err instanceof Error ? err.message : err);
  process.exit(1);
});
