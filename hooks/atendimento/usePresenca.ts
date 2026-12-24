"use client";

/**
 * PRESENÇA GLOBAL (migration 0722) — leitura, escrita e o ciclo automático.
 *
 * - `usePresencaDaEquipe`: o status (online/ausente/offline) de cada pessoa da
 *   organização, lido de `GET /api/v1/attendants/presence/status` e mantido em
 *   tempo real pelo canal de `attendant_availability` (está na publicação desde
 *   a 0722). O sinal de 60 s também chega pelo canal; só invalida quando o
 *   STATUS mudou, senão cada batida de cada colega viraria uma releitura.
 * - `useMudarPresenca`: o PUT. A regra ("entrada não religa quem saiu de
 *   propósito", "ausente só a partir de online") mora em `fn_presenca_definir`.
 * - `useCicloDePresenca`: abrir o CRM liga (login ou entrada), 30 min sem
 *   interação vira ausente e abre o aviso, que só fecha no clique. A interação
 *   é compartilhada entre abas pelo localStorage: mexer numa aba não deixa a
 *   outra declarar a pessoa ausente.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";

import { showApiError } from "@/components/feedback/ApiErrorToast";
import { useActiveOrg, useUser } from "@/hooks/auth/AuthProvider";
import { useRealtimeChannel } from "@/hooks/realtime/useRealtimeChannel";
import { apiClient } from "@/lib/api/client";
import {
  decidirInatividade,
  INATIVIDADE_AUSENTE_MS,
  motivoDaAbertura,
  type StatusDePresenca,
} from "@/lib/atendimento/presenca";
import { sessaoDoUsuario } from "@/lib/supabase/browser";

export const PRESENCA_KEY = ["presenca", "equipe"] as const;
const ATTENDANTS_KEY = ["team", "attendants"] as const;

export type MotivoDePresenca = "entrada" | "login" | "inatividade" | "manual" | "logout";

/** Mapa user_id → status de toda a organização ativa. */
export function usePresencaDaEquipe(ativo = true) {
  const org = useActiveOrg();
  const qc = useQueryClient();

  const query = useQuery({
    queryKey: PRESENCA_KEY,
    enabled: ativo && !!org,
    queryFn: async () =>
      apiClient.get<{ data: Array<{ user_id: string; status: StatusDePresenca }> }>(
        "/api/v1/attendants/presence/status",
      ),
    select: (res) => new Map(res.data.map((r) => [r.user_id, r.status] as const)),
    // O "sem sinal há 5 min = offline" é derivado na LEITURA: sem uma releitura
    // periódica, quem fechou o navegador ficaria "online" até a varredura.
    refetchInterval: 60_000,
    staleTime: 15_000,
  });

  const onChange = useCallback(
    (payload: unknown) => {
      const linha = (payload as { new?: { user_id?: string; presence_status?: string } }).new;
      const antes = qc.getQueryData<{ data: Array<{ user_id: string; status: string }> }>(PRESENCA_KEY);
      const atual = antes?.data.find((r) => r.user_id === linha?.user_id)?.status;
      if (linha?.presence_status && linha.presence_status === atual) return;
      void qc.invalidateQueries({ queryKey: PRESENCA_KEY });
      void qc.invalidateQueries({ queryKey: ATTENDANTS_KEY });
    },
    [qc],
  );

  useRealtimeChannel({
    name: org ? `presenca-equipe-${org.orgId}` : "presenca-equipe-off",
    postgresChanges: org
      ? {
          event: "*",
          schema: "public",
          table: "attendant_availability",
          filter: `organization_id=eq.${org.orgId}`,
        }
      : undefined,
    onChange,
    enabled: ativo && !!org,
  });

  return query;
}

/** Muda a presença (a própria, ou a de outra pessoa sendo gestor). */
export function useMudarPresenca(opts: { silencioso?: boolean } = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { status: StatusDePresenca; motivo: MotivoDePresenca; userId?: string }) =>
      apiClient.put<{ data: { user_id: string; status: StatusDePresenca; changed: boolean } }>(
        "/api/v1/attendants/presence/status",
        { status: input.status, motivo: input.motivo, ...(input.userId ? { user_id: input.userId } : {}) },
        { automatica: input.motivo !== "manual" },
      ),
    onError: (err) => {
      if (!opts.silencioso) showApiError(err);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: PRESENCA_KEY });
      void qc.invalidateQueries({ queryKey: ATTENDANTS_KEY });
    },
  });
}

const CHAVE_INTERACAO = "presenca:ultima-interacao";
const CHECAGEM_MS = 30_000;
/** Gravar a interação no máximo a cada 15 s: o storage não é um log de mouse. */
const GRAVAR_INTERACAO_MS = 15_000;

/** O ciclo automático, montado uma vez na casca do app (agent+). */
export function useCicloDePresenca(ativo: boolean): {
  aviso: boolean;
  voltar: () => void;
  continuar: () => void;
} {
  const user = useUser();
  const org = useActiveOrg();
  const orgId = org?.orgId ?? null;
  const equipe = usePresencaDaEquipe(ativo);
  const { mutateAsync } = useMudarPresenca({ silencioso: true });
  const meuStatus = equipe.data?.get(user.id) ?? null;
  const [aviso, setAviso] = useState(false);
  const chaveAusente = `presenca:ausente-por-inatividade:${orgId}:${user.id}`;
  // O status da última vez que a pessoa esteve ativa (ver `decidirInatividade`).
  const statusAtivoRef = useRef<StatusDePresenca | null>(meuStatus);
  useEffect(() => {
    const ultima = Number(localStorage.getItem(CHAVE_INTERACAO) ?? Date.now());
    if (Date.now() - ultima < INATIVIDADE_AUSENTE_MS) statusAtivoRef.current = meuStatus;
  }, [meuStatus]);

  // Abertura: login (sessão nova) ou entrada (mesma sessão).
  useEffect(() => {
    if (!ativo || !orgId) return;
    let cancelado = false;
    void (async () => {
      const chave = `presenca:sessao:${orgId}:${user.id}`;
      const sessao = await sessaoDoUsuario();
      if (cancelado) return;
      const motivo = motivoDaAbertura(localStorage.getItem(chave), sessao);
      try {
        const { data } = await mutateAsync({ status: "online", motivo });
        if (sessao) localStorage.setItem(chave, sessao);
        // Recarregou ainda ausente por inatividade: o aviso volta junto.
        const chaveDoAviso = `presenca:ausente-por-inatividade:${orgId}:${user.id}`;
        if (data.status === "online") localStorage.removeItem(chaveDoAviso);
        setAviso(localStorage.getItem(chaveDoAviso) === "1");
      } catch {
        // Silencioso: a próxima abertura tenta de novo, e a tela segue usável.
      }
    })();
    return () => {
      cancelado = true;
    };
  }, [ativo, orgId, user.id, mutateAsync]);

  // Inatividade.
  useEffect(() => {
    if (!ativo || !orgId) return;
    let gravadaEm = 0;

    const ultimaInteracao = () => Number(localStorage.getItem(CHAVE_INTERACAO) ?? Date.now());

    const avaliar = () => {
      const status = statusAtivoRef.current;
      if (!status || localStorage.getItem(chaveAusente) === "1") return;
      const decisao = decidirInatividade({ status, ultimaInteracaoEm: ultimaInteracao(), agoraEm: Date.now() });
      if (!decisao) return;
      localStorage.setItem(chaveAusente, "1");
      setAviso(true);
      // Silencioso: sem rede, o servidor tira a pessoa sozinho pelo sinal parado.
      void mutateAsync({ status: decisao, motivo: "inatividade" }).catch(() => {});
    };

    const interagiu = () => {
      const agora = Date.now();
      if (agora - gravadaEm < GRAVAR_INTERACAO_MS) return;
      gravadaEm = agora;
      // ANTES de gravar: quem volta do computador suspenso mexe no mouse antes
      // de o relógio rodar, e gravar primeiro apagaria a inatividade.
      avaliar();
      localStorage.setItem(CHAVE_INTERACAO, String(agora));
    };
    // Outra aba respondeu ao aviso.
    const respondido = (e: StorageEvent) => {
      if (e.key === chaveAusente) setAviso(e.newValue === "1");
    };
    window.addEventListener("storage", respondido);

    localStorage.setItem(CHAVE_INTERACAO, String(Date.now()));
    const eventos = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
    for (const e of eventos) window.addEventListener(e, interagiu, { passive: true });
    const tique = window.setInterval(avaliar, CHECAGEM_MS);
    return () => {
      for (const e of eventos) window.removeEventListener(e, interagiu);
      window.removeEventListener("storage", respondido);
      window.clearInterval(tique);
    };
  }, [ativo, orgId, chaveAusente, mutateAsync]);

  const responder = (status: StatusDePresenca) => {
    localStorage.removeItem(chaveAusente);
    localStorage.setItem(CHAVE_INTERACAO, String(Date.now()));
    statusAtivoRef.current = status;
    setAviso(false);
    void mutateAsync({ status, motivo: "manual" }).catch(showApiError);
  };

  return { aviso, voltar: () => responder("online"), continuar: () => responder("ausente") };
}

export interface SessaoDePresenca {
  id: string;
  started_at: string;
  ended_at: string | null;
  ended_reason: string | null;
  away_seconds: number;
}

/** Histórico de sessões de uma pessoa (a própria, ou de outra sendo gestor). */
export function useSessoesDePresenca(userId: string | null) {
  return useQuery({
    queryKey: ["presenca", "sessoes", userId],
    enabled: !!userId,
    queryFn: async () =>
      apiClient.get<{ data: SessaoDePresenca[] }>(
        `/api/v1/attendants/presence/sessions?user_id=${encodeURIComponent(userId ?? "")}`,
      ),
    select: (res) => res.data,
  });
}
