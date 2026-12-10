/**
 * O RETRATO da instalação, montado num lugar só.
 *
 * Nasceu dentro da rota `/api/v1/system/instalacao` e saiu de lá quando o
 * wizard passou a precisar da mesma resposta: uma tela que faz `fetch` na
 * própria aplicação para saber algo que o servidor já sabe paga uma volta de
 * rede por nada — e, pior, cria uma segunda montagem do mesmo retrato, que é
 * como as respostas do produto começaram a divergir em primeiro lugar.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { chaveDaPlataforma } from "@/lib/ai/modelo-da-plataforma";
import { lerAmbiente, nomeAindaEhPlaceholder, type FonteDeAmbiente } from "@/lib/instalacao/ambiente";

export interface RetratoDaInstalacao {
  empresa: { nome: string | null; aindaSemNomeProprio: boolean };
  /** A chave da instalação existe? A organização não vê qual motor é. */
  inteligencia: { configurada: boolean };
  whatsapp: { transporteApontado: boolean; canais: { total: number; conectados: number } | null };
  email: { configurado: boolean };
  funil: { id: string; nome: string } | null;
}

export interface DependenciasDoRetrato {
  /** Client com a sessão do usuário — o RLS faz o escopo. */
  supabase: SupabaseClient;
  orgId: string;
  /** Injetável para teste; em produção é o `process.env` do servidor. */
  ambiente?: FonteDeAmbiente;
  /**
   * Como contar os números conectados. Injetado porque a listagem canônica
   * exige o client de serviço, e este módulo não deve escolher isso sozinho.
   */
  contarCanais?: () => Promise<{ total: number; conectados: number } | null>;
}

export async function lerRetratoDaInstalacao(
  deps: DependenciasDoRetrato,
): Promise<RetratoDaInstalacao> {
  const { supabase, orgId } = deps;
  const ambiente = lerAmbiente(deps.ambiente);

  const { data: orgRow } = await supabase
    .from("organizations")
    .select("slug, display_name, settings")
    .eq("id", orgId)
    .maybeSingle();

  const { data: funil } = await supabase
    .from("crm_pipelines")
    .select("id, name")
    .eq("organization_id", orgId)
    .eq("is_default", true)
    .eq("is_archived", false)
    .maybeSingle();

  return {
    empresa: {
      nome: (orgRow?.display_name as string | null) ?? null,
      aindaSemNomeProprio: nomeAindaEhPlaceholder(orgRow ?? {}),
    },
    inteligencia: { configurada: chaveDaPlataforma(deps.ambiente ?? process.env) !== null },
    whatsapp: {
      transporteApontado: ambiente.transporteDeWhatsapp.apontado && ambiente.transporteDeWhatsapp.comChave,
      canais: deps.contarCanais ? await deps.contarCanais() : null,
    },
    email: { configurado: ambiente.email },
    funil: funil ? { id: funil.id as string, nome: funil.name as string } : null,
  };
}
