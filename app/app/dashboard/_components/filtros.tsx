"use client";

import { useT } from "@/hooks/i18n/useT";
import { useTeamMembers } from "@/hooks/team/useTeamMembers";

import { useDashboard } from "./contexto";
import { Filtro } from "./pecas";

/** Quem atende: entrou na equipe, não saiu e não é só leitura. `GET /team` é manager+. */
export function useAtendentes(gestor = true): { id: string; nome: string | null }[] {
  const { data } = useTeamMembers({ enabled: gestor });
  return (data?.data ?? [])
    .filter((m) => m.accepted_at && !m.revoked_at && m.role !== "viewer")
    .map((m) => ({ id: m.user_id, nome: m.full_name || m.email }));
}

export function FiltroDeResponsavel() {
  const t = useT();
  const { filtros, mudarFiltros } = useDashboard();
  const equipe = useAtendentes();
  return (
    <Filtro
      rotulo={t("Responsável")}
      todos={t("Toda a equipe")}
      icone="users"
      opcoes={[
        ...equipe.map((m) => ({ valor: m.id, rotulo: m.nome ?? t("Pessoa sem nome") })),
        { valor: "sem", rotulo: t("Sem responsável") },
      ]}
      valor={filtros.responsavel}
      aoMudar={(responsavel) => mudarFiltros({ ...filtros, responsavel })}
    />
  );
}

const CANAIS = [
  { valor: "whatsapp", rotulo: "WhatsApp" },
  { valor: "instagram", rotulo: "Instagram" },
  { valor: "facebook", rotulo: "Facebook" },
];

export function FiltroDeCanal() {
  const t = useT();
  const { filtros, mudarFiltros } = useDashboard();
  return (
    <Filtro
      rotulo={t("Origem ou canal")}
      todos={t("Todos os canais")}
      icone="source"
      opcoes={CANAIS}
      valor={filtros.canal}
      aoMudar={(canal) => mudarFiltros({ ...filtros, canal })}
    />
  );
}

export const canaisDoFiltro = (canal: string | undefined) =>
  CANAIS.filter((c) => !canal || c.valor === canal);
