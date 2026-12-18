/**
 * TROCAR DE PLANO — um caminho só, para a empresa (Plano e cobrança) e para o
 * dono (card do tenant). Spec da cobrança do revendedor §7e, §7g; D-3, D-4, D-13.
 *
 *   - teste grátis (estado `trial` e `trial_ate` no futuro): vale na hora; com
 *     provedor, o preço da 1ª cobrança muda junto. Divergência 44: a D-13 vale só
 *     enquanto nada foi pago — pagou dentro do teste (estado `ativa`), agenda;
 *   - a empresa só escolhe plano com `oferecido_ao_cliente` (Task 4A); o dono,
 *     qualquer um ativo (plano negociado);
 *   - depois do teste, com provedor: fica AGENDADA e vira na próxima cobrança
 *     paga (`aplicarLeitura`) — subir no dia 1 e descer no dia 28 não compensa;
 *   - teste vencido sem assinatura no provedor: vale na hora, porque o plano é só
 *     a escolha do que o Assinar vai cobrar (a régua pode já ter posto `em_atraso`);
 *   - cancelada e sem assinatura viva: vale na hora também (para assinar de novo em
 *     outro plano); com período pago correndo, a empresa não sobe de plano sem pagar;
 *   - em dívida com assinatura viva: recusa ("regularize antes");
 *   - sem cobrança valendo, com link de pagamento em aberto e sem assinatura: a sessão é
 *     expirada NO PROVEDOR e a troca vale na hora (#2609); sem a id da sessão
 *     guardada não há o que expirar, e a recusa continua até o link ser pago ou
 *     expirar (`checkout_em_aberto`);
 *   - uso acima do plano novo: recusa com a lista do que remover (D-4).
 * O provedor é chamado ANTES da escrita e fora de transação; a escrita é um
 * compare-and-set no plano E no agendamento lidos. Se a escrita não acontece
 * depois de o provedor ter aceitado, o preço volta ao que o banco registra
 * (`reconciliar`). Voltar ao plano atual (desfazer o agendamento) não passa pelas
 * portas de arquivado/oferecido/excedente: é só soltar o que já foi aceito.
 * Quem chama audita (o ator muda).
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { diferencaProporcional } from "@/lib/cobranca/diferenca";
import { adaptador as adaptadorPadrao } from "@/lib/cobranca/provedores";
import { ErroDoProvedor, type AdaptadorDeCobranca } from "@/lib/cobranca/provedores/contrato";
import { mensalidadeEquivalente } from "@/lib/cobranca/intervalo";
import { excedenteDoPlano, lerUsoDaOrganizacao } from "@/lib/cobranca/uso";
import {
  semAssinaturaViva,
  type EstadoDaAssinatura,
  type Intervalo,
  type ProvedorDeCobranca,
} from "@/lib/cobranca/vocabulario";

export type ResultadoDaTroca =
  | {
      ok: true;
      changed: boolean;
      quando: "imediato" | "agendado" | "nenhum" | "pagamento";
      planoId: string;
      planoAgendadoId: string | null;
      valeAPartirDe: string | null;
      de: string;
      /** Só em `quando: "pagamento"`: o que a rota precisa para abrir o checkout da diferença. */
      pagamento?: {
        origem: PlanoParaPagamento;
        destino: PlanoParaPagamento;
        diferencaCents: number;
      };
    }
  | { ok: false; status: number; code: string; message: string; details?: unknown };

export interface PlanoParaPagamento {
  id: string;
  nome: string;
  preco_cents: number;
  intervalo: Intervalo;
}

interface Atual {
  plano_id: string;
  plano_agendado_id: string | null;
  estado: EstadoDaAssinatura;
  trial_ate: string | null;
  provedor: ProvedorDeCobranca | null;
  provedor_assinatura_id: string | null;
  assinaturas_vivas: number;
  proximo_vencimento: string | null;
  checkout_url: string | null;
  checkout_expira_em: string | null;
  /** A id da sessão de pagamento no provedor (Stripe `cs_…`) — #2609. */
  checkout_sessao_id: string | null;
}
interface Plano {
  id: string;
  nome: string;
  preco_cents: number;
  intervalo: Intervalo;
  max_assentos: number | null;
  max_canais: number | null;
  max_pipelines: number | null;
  max_etapas_por_pipeline: number | null;
  max_leads: number | null;
  max_automacoes: number | null;
  max_webhooks: number | null;
  arquivado_em: string | null;
  oferecido_ao_cliente: boolean;
}

const EM_DIVIDA: readonly EstadoDaAssinatura[] = ["em_atraso", "cancelada"];
const recusa = (
  status: number,
  code: string,
  message: string,
  details?: unknown,
): ResultadoDaTroca => ({
  ok: false,
  status,
  code,
  message,
  ...(details === undefined ? {} : { details }),
});

/**
 * #2609 — melhor esforço: a sessão já expirou no provedor, e esta é a ÚLTIMA
 * chance de tirar o link morto da linha antes da recusa que se segue. O filtro na
 * `checkout_sessao_id` é o compare-and-set: linha que já gravou OUTRA sessão (ou
 * uma reserva em andamento, que zera a id) não é tocada.
 */
async function limparSessaoExpirada(
  admin: SupabaseClient,
  orgId: string,
  sessaoId: string,
  agora: Date,
): Promise<void> {
  try {
    await admin
      .from("cobranca_assinaturas")
      .update({
        checkout_url: null,
        checkout_expira_em: null,
        checkout_sessao_id: null,
        updated_at: agora.toISOString(),
      })
      .eq("organization_id", orgId)
      .eq("checkout_sessao_id", sessaoId);
  } catch {
    // A recusa seguinte já diz que nada mudou; não jogue 500 por cima dela.
  }
}

async function lerPlanoCompleto(admin: SupabaseClient, id: string): Promise<Plano | null | "erro"> {
  const { data, error } = await admin
    .from("cobranca_planos")
    .select(
      "id, nome, preco_cents, intervalo, max_assentos, max_canais, max_pipelines, max_etapas_por_pipeline, max_leads, max_automacoes, max_webhooks, arquivado_em, oferecido_ao_cliente",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) return "erro";
  return (data as Plano | null) ?? null;
}

export async function trocarPlanoDaOrg(
  admin: SupabaseClient,
  orgId: string,
  planoId: string,
  deps: {
    adaptador?: (id: ProvedorDeCobranca) => AdaptadorDeCobranca;
    agora?: () => Date;
    origem?: "empresa" | "dono";
  } = {},
): Promise<ResultadoDaTroca> {
  const agora = (deps.agora ?? (() => new Date()))();
  const { data: lida, error } = await admin
    .from("cobranca_assinaturas")
    .select(
      "plano_id, plano_agendado_id, estado, trial_ate, provedor, provedor_assinatura_id, assinaturas_vivas, proximo_vencimento, checkout_url, checkout_expira_em, checkout_sessao_id",
    )
    .eq("organization_id", orgId)
    .maybeSingle();
  if (error) return recusa(500, "internal_error", "Não foi possível ler a assinatura.");
  const atual = lida as Atual | null;
  if (!atual) return recusa(404, "not_found", "Esta empresa não tem assinatura (é isenta).");

  const nada = (quando: "nenhum" | "agendado"): ResultadoDaTroca => ({
    ok: true,
    changed: false,
    quando,
    planoId: atual.plano_id,
    planoAgendadoId: atual.plano_agendado_id,
    valeAPartirDe: quando === "agendado" ? atual.proximo_vencimento : null,
    de: atual.plano_id,
  });
  if (planoId === atual.plano_id && atual.plano_agendado_id === null) return nada("nenhum");
  if (planoId === atual.plano_agendado_id) return nada("agendado");
  // Sem assinatura viva (teste vencido, ou cancelada) não há dívida de um plano
  // contratado, e travar aqui prenderia a empresa no plano antigo.
  const semCobranca = semAssinaturaViva(atual);
  // A id de uma assinatura morta não trava intervalo nem leva preço ao provedor.
  const assinaturaRef = semCobranca ? null : atual.provedor_assinatura_id;
  if (!semCobranca && EM_DIVIDA.includes(atual.estado))
    return recusa(409, "pagamento_pendente", "Regularize o pagamento antes de trocar de plano.");
  const emTeste =
    atual.estado === "trial" &&
    atual.trial_ate !== null &&
    Date.parse(atual.trial_ate) > agora.getTime();
  const valeNaHora = emTeste || semCobranca;

  const [novo, antigo] = await Promise.all([
    lerPlanoCompleto(admin, planoId),
    lerPlanoCompleto(admin, atual.plano_id),
  ]);
  if (novo === "erro" || antigo === "erro")
    return recusa(500, "internal_error", "Não foi possível ler o plano.");
  const desfazendo = novo !== null && novo.id === atual.plano_id;
  // O intervalo (mensal, semestral, anual) só trava com assinatura VIVA no provedor:
  // antes do primeiro pagamento ele é só a escolha do que o Assinar vai cobrar.
  // ponytail: trocar intervalo de assinatura viva pede proração entre períodos; até lá, cancelar e assinar de novo.
  const intervaloTravado = assinaturaRef !== null;
  if (
    !novo ||
    !antigo ||
    (!desfazendo &&
      (novo.arquivado_em !== null || (intervaloTravado && novo.intervalo !== antigo.intervalo)))
  ) {
    return recusa(
      422,
      "plano_invalido",
      "Escolha um plano ativo com o mesmo intervalo de cobrança.",
    );
  }
  // Enquanto houver link de pagamento em aberto, o plano não muda — a menos que
  // dê para expirá-lo no provedor (#2609): aí a troca vale na hora e o link
  // antigo deixa de valer. Sem a id da sessão guardada (linha anterior à 0641)
  // não há o que expirar, e o link continuaria valendo FORA: vale a recusa.
  const linkEmAberto =
    atual.checkout_url !== null &&
    atual.checkout_expira_em !== null &&
    Date.parse(atual.checkout_expira_em) > agora.getTime();
  const bloqueia =
    !desfazendo && valeNaHora && atual.provedor !== null && assinaturaRef === null && linkEmAberto;
  // O `atual.provedor !== null` repete uma condição de `bloqueia` de propósito:
  // é ele que estreita o tipo aqui embaixo (`bloqueia` sozinho não estreita nada).
  const sessaoAExperrar =
    bloqueia && atual.provedor !== null && atual.checkout_sessao_id !== null
      ? { provedor: atual.provedor, id: atual.checkout_sessao_id }
      : null;
  if (bloqueia && sessaoAExperrar === null) {
    return recusa(
      409,
      "checkout_em_aberto",
      "Há um link de pagamento em aberto com o plano atual. Conclua o pagamento ou aguarde o link expirar para trocar de plano.",
    );
  }
  if (!desfazendo) {
    // Plano negociado: só o dono atribui (a tela da empresa nem o lista).
    if ((deps.origem ?? "empresa") === "empresa" && !novo.oferecido_ao_cliente) {
      return recusa(
        422,
        "plano_invalido",
        "Este plano não está disponível para troca. Fale com quem administra o sistema.",
      );
    }
    // O acesso segue até o fim do que foi pago (§7f): subir agora daria o plano maior de graça até lá.
    const pagoAte =
      atual.estado === "cancelada" &&
      atual.proximo_vencimento !== null &&
      Date.parse(atual.proximo_vencimento) > agora.getTime();
    if (
      pagoAte &&
      (deps.origem ?? "empresa") === "empresa" &&
      mensalidadeEquivalente(novo.preco_cents, novo.intervalo) >
        mensalidadeEquivalente(antigo.preco_cents, antigo.intervalo)
    ) {
      return recusa(
        409,
        "state_conflict",
        "Seu período pago ainda está valendo. Um plano maior pode ser escolhido quando ele terminar.",
      );
    }
    const uso = await lerUsoDaOrganizacao(admin, orgId);
    if (!uso) return recusa(500, "internal_error", "Não foi possível medir o uso da empresa.");
    const excedente = excedenteDoPlano(uso, novo);
    if (Object.keys(excedente).length > 0) {
      return recusa(409, "plan_limit_reached", "O uso atual não cabe no plano escolhido.", {
        excedente,
      });
    }
  }

  // ─── Plano PAGO (`ativa`: pagou no provedor, ou foi liberado e pago por fora) ───
  // Como nos sistemas de assinatura em geral: SUBIR vale na hora e paga a diferença
  // proporcional ao que falta do período; DESCER vale na renovação, sem devolução.
  // Subir sem pagar concedia limites e Otis Coins do plano novo de graça, porque o
  // gatilho do saldo concede a franquia no instante em que `plano_id` muda.
  if (atual.estado === "ativa" && !desfazendo && (deps.origem ?? "empresa") === "empresa") {
    if (novo.intervalo !== antigo.intervalo) {
      return recusa(
        422,
        "plano_invalido",
        "Para mudar o período da assinatura, fale com a Estallo. Aqui é possível trocar de plano no mesmo período.",
      );
    }
    const subida =
      mensalidadeEquivalente(novo.preco_cents, novo.intervalo) >
      mensalidadeEquivalente(antigo.preco_cents, antigo.intervalo);
    if (subida) {
      const dif = diferencaProporcional({
        precoAtualCents: antigo.preco_cents,
        precoNovoCents: novo.preco_cents,
        intervalo: antigo.intervalo,
        proximoVencimento: atual.proximo_vencimento ? new Date(atual.proximo_vencimento) : null,
        agora,
      });
      if (!dif.ok) {
        return dif.motivo === "pouco_tempo"
          ? recusa(
              409,
              "troca_muito_perto_da_renovacao",
              "Falta menos de um dia para a renovação. Escolha o plano novo logo depois dela, ou fale com a Estallo.",
            )
          : recusa(
              409,
              "pagamento_necessario",
              "Não conseguimos calcular a diferença do seu período. Fale com a Estallo para mudar de plano.",
            );
      }
      return {
        ok: true,
        changed: false,
        quando: "pagamento",
        planoId: atual.plano_id,
        planoAgendadoId: atual.plano_agendado_id,
        valeAPartirDe: null,
        de: atual.plano_id,
        pagamento: { origem: antigo, destino: novo, diferencaCents: dif.cents },
      };
    }
    // Descer: com assinatura no provedor, agenda para a próxima cobrança (abaixo). Plano lançado à
    // mão não tem cobrança que o aplique na renovação: quem renova é a Estallo.
    if (semCobranca) {
      return recusa(
        409,
        "pagamento_necessario",
        "Seu plano foi contratado direto com a Estallo. Para reduzir o plano, fale com a Estallo: a mudança vale na renovação.",
      );
    }
  }

  const provedorDaTroca =
    atual.provedor && assinaturaRef ? { provedor: atual.provedor, ref: assinaturaRef } : null;
  const aoProvedor = (p: Plano) =>
    (deps.adaptador ?? adaptadorPadrao)(provedorDaTroca!.provedor).trocarPlano({
      assinaturaRef: provedorDaTroca!.ref,
      plano: { id: p.id, nome: p.nome, precoCents: p.preco_cents, intervalo: p.intervalo },
    });
  // O preço no provedor tem de ser o do que o banco registra (agendado, senão o atual).
  // Relê a linha (outra troca pode ter vencido a corrida); se a leitura falha, vale o que líamos.
  // Devolve false quando não conseguiu desfazer: aí a divergência fica dita na resposta.
  const reconciliar = async (): Promise<boolean> => {
    let alvo = atual.plano_agendado_id ?? atual.plano_id;
    const { data: relida } = await admin
      .from("cobranca_assinaturas")
      .select("plano_id, plano_agendado_id")
      .eq("organization_id", orgId)
      .maybeSingle();
    if (relida) alvo = (relida as Atual).plano_agendado_id ?? (relida as Atual).plano_id;
    const p = await lerPlanoCompleto(admin, alvo);
    if (!p || p === "erro") return false;
    try {
      await aoProvedor(p);
      return true;
    } catch {
      return false;
    }
  };
  const divergiu =
    "O preço no provedor de pagamento pode estar diferente do plano registrado; confira com quem administra o sistema.";

  // #2609 — a sessão de pagamento aberta expira NO PROVEDOR antes da escrita,
  // como todo chamado ao provedor (fora de transação, §7). Se ele não confirmar,
  // a troca NÃO segue: o link antigo continuaria vivo com o preço do plano velho,
  // que é exatamente o que a recusa `checkout_em_aberto` protegia. Transitório →
  // 503 (tente de novo); o resto → a mesma recusa de sempre (o link continua em aberto).
  if (sessaoAExperrar !== null) {
    try {
      await (deps.adaptador ?? adaptadorPadrao)(sessaoAExperrar.provedor).expirarSessao(
        sessaoAExperrar.id,
      );
    } catch (e) {
      if (!(e instanceof ErroDoProvedor)) throw e;
      if (e.transitorio) {
        return recusa(
          503,
          "provedor_indisponivel",
          "O provedor de pagamento não respondeu. A troca não foi feita; tente de novo.",
        );
      }
      return recusa(
        409,
        "checkout_em_aberto",
        "Há um link de pagamento em aberto com o plano atual. Conclua o pagamento ou aguarde o link expirar para trocar de plano.",
      );
    }
  }

  if (provedorDaTroca) {
    try {
      await aoProvedor(novo);
    } catch (e) {
      if (!(e instanceof ErroDoProvedor)) throw e;
      if (e.transitorio) {
        // A resposta pode ter se perdido com o preço já mudado: não afirme "nada mudou".
        const ok = await reconciliar();
        return recusa(
          503,
          "provedor_indisponivel",
          ok
            ? "O provedor de pagamento não respondeu. A troca não foi feita; tente de novo."
            : `O provedor de pagamento não respondeu e não foi possível confirmar a troca. ${divergiu}`,
        );
      }
      return recusa(502, "provedor_recusou", "O provedor de pagamento recusou a troca.");
    }
  } else if (!valeNaHora) {
    return recusa(
      409,
      "state_conflict",
      "A assinatura ainda não foi criada no provedor. Conclua o pagamento antes de trocar.",
    );
  }

  const campos = valeNaHora
    ? {
        plano_id: novo.id,
        plano_agendado_id: null,
        updated_at: agora.toISOString(),
        // O link em aberto sem assinatura foi EXPIRADO no provedor (#2609); o que
        // sobra sai junto, e o próximo "Assinar" parte do plano gravado.
        ...(atual.checkout_url && !provedorDaTroca
          ? { checkout_url: null, checkout_expira_em: null, checkout_sessao_id: null }
          : {}),
      }
    : {
        plano_agendado_id: novo.id === atual.plano_id ? null : novo.id,
        updated_at: agora.toISOString(),
      };
  let pedido = admin
    .from("cobranca_assinaturas")
    .update(campos)
    .eq("organization_id", orgId)
    .eq("plano_id", atual.plano_id);
  pedido = atual.plano_agendado_id
    ? pedido.eq("plano_agendado_id", atual.plano_agendado_id)
    : pedido.is("plano_agendado_id", null);
  pedido = atual.provedor ? pedido.eq("provedor", atual.provedor) : pedido.is("provedor", null);
  // Na troca imediata, o link (ou a reserva dele) gravado depois da leitura faz esta troca perder.
  if (valeNaHora) {
    pedido = atual.checkout_expira_em
      ? pedido.eq("checkout_expira_em", atual.checkout_expira_em)
      : pedido.is("checkout_expira_em", null);
  }
  const { data: gravada, error: erroDaGravacao } = await pedido
    .select("organization_id")
    .maybeSingle();
  if (erroDaGravacao || !gravada) {
    // A sessão já morreu no provedor, mas a linha mudou no meio: o link local não
    // pode sobreviver apontando para uma sessão morta (o "Assinar" devolveria um
    // link morto). Limpa SÓ a linha que ainda carrega ESTA sessão — quem já gravou
    // outra não tem o que perder. Melhor esforço: a recusa abaixo vale sozinha.
    if (sessaoAExperrar) await limparSessaoExpirada(admin, orgId, sessaoAExperrar.id, agora);
    // O provedor já aceitou o preço novo e o banco não o registrou: desfaz no provedor.
    const desfeito = !provedorDaTroca || (await reconciliar());
    const aviso = desfeito ? "" : ` ${divergiu}`;
    return erroDaGravacao
      ? recusa(500, "internal_error", `Não foi possível trocar o plano.${aviso}`)
      : recusa(
          409,
          "state_conflict",
          `A assinatura mudou enquanto você trocava o plano. Recarregue e tente de novo.${aviso}`,
        );
  }

  return valeNaHora
    ? {
        ok: true,
        changed: true,
        quando: "imediato",
        planoId: novo.id,
        planoAgendadoId: null,
        valeAPartirDe: null,
        de: atual.plano_id,
      }
    : {
        ok: true,
        changed: true,
        quando: "agendado",
        planoId: atual.plano_id,
        planoAgendadoId: novo.id === atual.plano_id ? null : novo.id,
        valeAPartirDe: atual.proximo_vencimento,
        de: atual.plano_id,
      };
}
