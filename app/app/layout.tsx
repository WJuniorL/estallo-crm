import { InterfaceRefresh } from "@/hooks/auth/InterfaceRefresh";
import { redirect } from "next/navigation";
import { isMfaEnrolled, loadAuthUser, requiresMfa, resolveActiveOrg } from "@/lib/auth/server";
import { DEFAULT_VISIBILITY_MODE, roleAtLeast, type VisibilityMode } from "@/lib/auth/types";
import { clientePelaAgendaLigado } from "@/lib/schemas/settings";
import { AuthProvider } from "@/hooks/auth/AuthProvider";
import { ProvedorDeCoresDasEtiquetas } from "@/components/tags/CoresDasEtiquetas";
import { AppShell } from "./_components/AppShell";
import { EstiloDaMarcaDaOrganizacao } from "./_components/EstiloDaMarcaDaOrganizacao";
import { MfaEnrollGate } from "@/components/auth/MfaEnrollGate";
import { createAdminClient } from "@/lib/supabase/admin";
import { modulosLigados } from "@/lib/instalacao/modulos";
import { capacidadesLigadas } from "@/lib/organizacao/capacidades";
import { ehOperante, podeConsultarOrganizacao, tipoDaSuspensao } from "@/lib/organizacao/operante";
import { ImpersonateBanner } from "@/components/app/ImpersonateBanner";
import { ConexaoCaidaBanner } from "@/components/app/ConexaoCaidaBanner";
import { ReavaliaConexoes } from "@/components/app/ReavaliaConexoes";
import { FaixaDaCobranca } from "@/components/cobranca/FaixaDaCobranca";
import { FaixaSemCoins } from "@/components/otis/FaixaSemCoins";
import { FaixasDoTopo } from "@/components/app/FaixasDoTopo";
import { ModalPlanoExpirado } from "@/components/cobranca/ModalPlanoExpirado";
import { coinsBloqueiam } from "@/lib/otis/gate";
import { coinsDaChamada } from "@/lib/otis/precos";
import { faixaDaCobranca, type FaixaDaCobranca as Faixa } from "@/lib/cobranca/faixa";
import { acessoDaAssinatura } from "@/lib/cobranca/acesso-da-assinatura";
import { logger } from "@/lib/logger";
import { IdiomaProvider } from "@/lib/i18n/IdiomaProvider";
import { listarConexoesCaidas, type ConexaoCaida } from "@/lib/channels/health";
import { VoiceCallProvider } from "@/components/voice/VoiceCallContext";
import { ProvedorDaOcupacaoDoRodape } from "@/lib/ui/rodape-ocupado";
import { acessoFoiRevogado } from "@/lib/auth/vinculo-revogado";
import { env } from "@/lib/env";
import { minhaPermissao } from "@/lib/permissoes/servidor";
import { RECURSOS } from "@/lib/permissoes/efetiva";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await loadAuthUser();
  if (!user) redirect("/login");

  let activeOrg = await resolveActiveOrg(user);

  // Sem organização ativa existem DOIS estados, e eles pedem telas opostas:
  //
  //  - nunca teve  → provisionamento que falhou no signup. `/get-started`
  //                  existe exatamente para isso e continua sendo o caminho.
  //  - teve e foi revogada → precisa SABER disso. Até 2026-09-10 essa pessoa
  //                  caía aqui mesmo, via a casca vazia e a oferta "Configure
  //                  sua organização" — uma revogação virando criação de
  //                  tenant. Medido numa instalação real.
  //
  // A consulta só roda neste ramo, que é o raro: quem tem organização não paga
  // nada por ela.
  if (!activeOrg && !user.support && (await acessoFoiRevogado(user.id))) {
    redirect("/acesso-revogado");
  }

  // A identidade é fixa: CSS por organização não pinta o shell do SaaS.
  const cssDaOrganizacao: string | null = null;

  // EPIC-02: gate /app/* on completed onboarding.
  // EPIC-11: gate /app/* on org not being suspended (S-11.08).
  let conexoesCaidas: ConexaoCaida[] = [];
  let faixa: Faixa = null;
  let somenteLeitura = false;
  let semCoins = false;
  let emTeste = false;
  let orgFuso: string | null = null;
  let enrolled = false;
  let needsMfaGate = false;

  if (activeOrg) {
    const admin = createAdminClient();
    /**
     * As cinco consultas que TODA página de `/app` paga, disparadas juntas.
     *
     * Elas eram sequenciais e independentes: cada uma esperava a anterior sem
     * precisar do resultado dela, e a soma aparecia como a tela que não reage ao
     * clique. Em paralelo, o custo passa a ser o da mais lenta.
     *
     * Duas consequências que valem estar escritas, porque não são acidente:
     *
     *  - `listarConexoesCaidas` e `requiresMfa` agora rodam ANTES dos `redirect`
     *    de onboarding e de suspensão. Quem vai ser redirecionado paga duas
     *    consultas a mais — um caminho raro, que termina numa navegação de
     *    qualquer forma. O caminho normal, que é todo render de todo usuário,
     *    deixa de pagar três esperas em fila.
     *  - A consulta das conexões continua morando no seam
     *    (`lib/channels/health`), não aqui: tela que monta o select de
     *    `channel_sessions` à mão foi o que deixou três seletores oferecendo
     *    canal arquivado (invariante `canais-selecionaveis`), e de quebra o
     *    filtro de estados fica LITERALMENTE o mesmo que decide o aviso da
     *    Central. Vigiado por
     *    `tests/unit/faixa-de-conexao-caida-vem-do-seam.test.tsx`, que EXECUTA
     *    este layout — a cerca anterior lia o texto-fonte e reprovava esta
     *    refatoração sem que nada tivesse quebrado.
     */
    const [orgRes, conexoes, isEnrolled, mfaRequired, modulos] = await Promise.all([
      admin
        .from("organizations")
        .select("onboarded_at, status, suspended_kind, settings, timezone")
        .eq("id", activeOrg.orgId)
        .maybeSingle(),
      listarConexoesCaidas(admin, activeOrg.orgId),
      isMfaEnrolled(),
      requiresMfa(activeOrg.role, user.is_platform_admin, user.id, activeOrg.orgId),
      // Da INSTALAÇÃO: decide se a porta de um módulo opcional entra no menu.
      modulosLigados(admin),
    ]);

    const orgRow = orgRes.data;
    // Erro de leitura LANÇA: `orgRow` nulo passava por "sem onboarding pendente
    // e não suspensa" e renderizava a casca de uma org que ninguém conseguiu ler.
    if (orgRes.error) {
      throw new Error(`organizacao_ilegivel: ${orgRes.error.message}`);
    }
    conexoesCaidas = conexoes;
    enrolled = isEnrolled;
    needsMfaGate = mfaRequired;

    // Suspensão ANTES de onboarding: a org suspensa que nunca terminou o
    // onboarding ia para `/onboarding` e escapava da tela da suspensão.
    if (!podeConsultarOrganizacao(orgRow?.status, orgRow?.suspended_kind)) redirect("/account-suspended");
    somenteLeitura = tipoDaSuspensao(orgRow?.status, orgRow?.suspended_kind) === "cobranca";
    if (ehOperante(orgRow?.status) && !orgRow?.onboarded_at && !user.support && env.ONBOARDING_GUIADO === "ligado") redirect("/onboarding");
    // G4-02: expõe visibility_mode ao client (inbox decide visões visíveis).
    // Fonte confiável (admin client, org do cookie validado) — nunca do body.
    const mode = (orgRow?.settings as { visibility_mode?: VisibilityMode } | null)?.visibility_mode;
    activeOrg = {
      ...activeOrg,
      org_status: orgRow?.status ?? null,
      suspended_kind: orgRow?.suspended_kind ?? null,
      visibility_mode: mode ?? DEFAULT_VISIBILITY_MODE,
      // Mesma linha de `settings` já lida acima — nenhuma consulta a mais.
      cliente_pela_agenda: clientePelaAgendaLigado(orgRow?.settings),
      modulos_ligados: modulos,
      // Mesma linha de `settings` já lida acima — nenhuma consulta a mais.
      capacidades_ligadas: capacidadesLigadas(orgRow?.settings, modulos),
    };

    // Módulos com "Sem acesso" pela permissão da pessoa: o menu esconde e a casca recusa a página.
    // Falha aberta na APRESENTAÇÃO — o dado continua barrado pela RLS e por `recusaDoRecorte`.
    const permissao = await minhaPermissao(activeOrg.orgId).catch(() => null);
    if (permissao?.recorte) {
      const bloqueados = RECURSOS.filter((r) => permissao.recursos[r].visibilidade === "nenhum");
      if (bloqueados.length) activeOrg = { ...activeOrg, interface_settings: { ...(activeOrg.interface_settings ?? { preset: "completa" }), bloqueados } };
    }

    // A faixa do teste grátis (spec da cobrança §9): uma consulta a mais SÓ com
    // a cobrança ligada (quem não administra só vê o atraso). Falha aberta na INFORMAÇÃO: sem a
    // leitura, nenhuma faixa — o que ela diz não trava nada.
    if (modulos.includes("cobranca")) {
      const { data, error } = await admin
        .from("cobranca_assinaturas")
        .select(
          "estado, trial_ate, vencida_desde, cancela_no_fim, proximo_vencimento, link_de_pagamento, provedor",
        )
        .eq("organization_id", activeOrg.orgId)
        .maybeSingle();
      if (error) {
        logger.warn("app: assinatura ilegível — sem faixa da cobrança", {
          organization_id: activeOrg.orgId,
          codigo: error.code,
        });
      } else {
        orgFuso = orgRow?.timezone ?? null;
        const agora = new Date();
        somenteLeitura ||= acessoDaAssinatura(data ? {
          estado: data.estado,
          trialAte: data.trial_ate,
          vencidaDesde: data.vencida_desde,
          proximoVencimento: data.proximo_vencimento,
        } : null, agora).tipo === "somente_leitura";
        emTeste = data?.estado === "trial" && !!data.trial_ate && Date.parse(data.trial_ate) > agora.getTime();
        if (!somenteLeitura) faixa = faixaDaCobranca(data, agora, roleAtLeast(activeOrg.role, "admin"));
      }
    }

    // Sem Otis Coins e bloqueando: a faixa diz por que o automático parou.
    // Organização sem linha de saldo é isenta; erro de leitura não mostra nada.
    if (coinsBloqueiam()) {
      const { data } = await admin
        .from("otis_saldos")
        .select("franquia_coins, recarga_coins")
        .eq("organization_id", activeOrg.orgId)
        .maybeSingle();
      semCoins = !!data && data.franquia_coins + data.recarga_coins < coinsDaChamada("agent_turn");
    }

    // A conta mantém seus dados, mas não substitui a identidade do SaaS.
    activeOrg = { ...activeOrg, marca: undefined };
  } else {
    const [isEnrolled, mfaRequired] = await Promise.all([
      isMfaEnrolled(),
      requiresMfa(undefined, user.is_platform_admin, user.id, undefined),
    ]);
    enrolled = isEnrolled;
    needsMfaGate = mfaRequired;
  }

  const impersonating = user.support
    ? {
        tenantId: user.support.organization_id,
        tenantName: user.support.name,
        expiresAt: user.support.expires_at,
        accessMode: user.support.access_mode,
      }
    : null;

  // O CONTRATO DE OCUPAÇÃO DO RODAPÉ (issue #1305) envolve a casca E as peças de
  // voz. O `VoiceCallProvider` desenha o painel de chamada DEPOIS dos children,
  // ou seja: o painel é IRMÃO do `AppShell`, não filho dele. Um provedor por
  // dentro do `VoiceCallProvider` deixaria o painel de fora — ele declararia o
  // que ocupa e ninguém descontaria, que é exatamente o defeito da #1305.
  const shell = (
    <ProvedorDaOcupacaoDoRodape>
      <VoiceCallProvider>
        <AppShell
          podeAtender={Boolean(activeOrg && roleAtLeast(activeOrg.role, "agent"))}
          semCoins={semCoins}
          // Uma vez por pessoa, só durante o teste grátis da empresa (components/tour).
          abrirTour={emTeste && !user.support && !user.tour_visto}
        >
          {children}
        </AppShell>
      </VoiceCallProvider>
    </ProvedorDaOcupacaoDoRodape>
  );

  return (
    // O idioma envolve a árvore inteira e recebe o código PRONTO — ele não
    // pergunta quem está logado. Ver `lib/i18n/IdiomaProvider`: foi o
    // acoplamento com a autenticação que derrubou 32 casos.
    <IdiomaProvider locale={user.idioma}>
      <AuthProvider user={user} activeOrg={activeOrg}>
        {/*
        A COR DA ETIQUETA, uma leitura por tela.

        O chip aparece em LISTA — uma fila de duzentas conversas desenha quatro
        centenas deles — e todos consultam o mesmo mapa, montado uma vez aqui.
        Um `useQuery` por chip seria o mesmo cache (o react-query deduplica a
        rede), mas cada atualização acordaria todas as assinaturas.

        Dentro do `AuthProvider` porque a leitura é da organização ativa, e FORA
        do `AppShell` porque o gate de MFA substitui a casca: o mapa precisa
        sobreviver ao portão, e não ser relido quando ele sai.
      */}
        <ProvedorDeCoresDasEtiquetas>
          <InterfaceRefresh userId={user.id} org={activeOrg} support={!!user.support} />
          {/*
        O MARCADOR da marca da organização — o elemento cuja existência define o
        escopo `body:has([data-marca-org])` (lib/branding/css.ts).

        `contents` não gera caixa: no box tree os filhos continuam sendo filhos
        diretos do `<body>`, então nada de layout, `position` ou `flex` muda. O
        que este elemento existe para fazer é EXISTIR — e sumir junto com esta
        subárvore quando o logout navega para `/login`.

        Envolve TUDO, e não a div do `AppShell`, porque aquela div é irmã dos dois
        banners e é SUBSTITUÍDA quando o `MfaEnrollGate` bloqueia (ele renderiza
        um `fixed inset-0` no lugar dos children). O admin de tenant recém-criado
        veria a tela de cadastro de MFA — a PRIMEIRA tela dele — com a cor da
        instalação, e depois o resto do produto com a dele.
      */}
          <div data-marca-org="" className="contents">
            <EstiloDaMarcaDaOrganizacao css={cssDaOrganizacao} />
            <FaixasDoTopo>
              <ImpersonateBanner impersonating={impersonating} />
              <ConexaoCaidaBanner caidas={conexoesCaidas} />
              <ReavaliaConexoes />
              {faixa !== null && <FaixaDaCobranca faixa={faixa} fuso={orgFuso} />}
              {semCoins && activeOrg && <FaixaSemCoins admin={roleAtLeast(activeOrg.role, "admin")} />}
              <ModalPlanoExpirado somenteLeitura={somenteLeitura} emSuporte={!!user.support} />
            </FaixasDoTopo>
            {needsMfaGate ? (
              // Gate always mounted for MFA-required roles; it latches the blocking
              // decision client-side so the enroll Server Action's revalidation
              // can't tear down the recovery-codes screen mid-flow.
              <MfaEnrollGate enrolled={enrolled}>{shell}</MfaEnrollGate>
            ) : (
              shell
            )}
          </div>
        </ProvedorDeCoresDasEtiquetas>
      </AuthProvider>
    </IdiomaProvider>
  );
}
