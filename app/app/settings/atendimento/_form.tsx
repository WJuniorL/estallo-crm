"use client";
/**
 * O formulário da tela de distribuição de atendimento (issue #144).
 *
 * A cópia é a parte que importa aqui, não o layout: quem instala este produto
 * numa VPS não sabe o que é "round robin" nem "visibility mode". Cada opção diz
 * o que ACONTECE com o cliente e com o atendente, e cada modo tem a sua
 * consequência escrita — inclusive a ruim.
 */
import { useState, useTransition } from "react";
import { toast } from "sonner";

import {
  Grupo,
  Linha,
  NaSecao,
  Painel,
  Salvar,
} from "@/components/configuracoes/PaginaDeConfiguracao";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { apiClient } from "@/lib/api/client";
import type { VisibilityMode } from "@/lib/auth/types";
import { PRAZO_MAX_MINUTOS, PRAZO_MIN_MINUTOS } from "@/lib/escalacao/devolucao-automatica";
import { PRAZO_PADRAO_DO_SILENCIO_MINUTOS } from "@/lib/escalacao/atendimento-manual";
import { ROUTING_MODES, VISIBILITY_MODES, type RoutingMode } from "@/lib/schemas/routing";
import { useT } from "@/hooks/i18n/useT";

export interface AtendimentoConfig {
  mode: RoutingMode;
  max_retries: number;
  backoff_seconds: number;
  visibility_mode: VisibilityMode;
  /** `null` = nunca devolve sozinho (o padrão do produto). */
  handoff_return_after_minutes: number | null;
  /** "A conversa fica com quem atendeu" — desligado é o padrão do produto. */
  conversation_stays_with_attendant: boolean;
  /** Minutos de silêncio da IA após resposta pelo celular. `null` = o padrão de 60. */
  manual_reply_silence_minutes: number | null;
}

const MODO_COPY: Record<RoutingMode, { titulo: string; corpo: string }> = {
  manual: {
    titulo: "Cada um pega o que quiser",
    corpo:
      "Todo cliente novo cai numa fila aberta e o primeiro atendente que clicar assume. " +
      "Simples, e é onde nasce a discussão de quem furou a fila.",
  },
  round_robin: {
    titulo: "Rodízio automático entre os atendentes",
    corpo:
      "Cliente 1 vai para o atendente A, cliente 2 para o B, e ao acabar a lista volta ao " +
      "primeiro. Quem recebe é sempre quem está há mais tempo sem receber — entre os que " +
      "estão disponíveis e dentro do horário. Ninguém escolhe, então não há fila furada.",
  },
  load: {
    titulo: "Vai para quem tem menos conversas na mão",
    corpo:
      "Cada cliente novo cai com quem está com MENOR número de conversas em aberto. Em caso " +
      "de empate vale o rodízio — quem está há mais tempo sem receber leva. Entre os que estão " +
      "disponíveis e dentro do horário, como nos outros modos. É o modo para time grande, " +
      "onde deixar uma pessoa com tudo e outra parada custa caro.",
  },
};

const VISIBILIDADE_COPY: Record<VisibilityMode, { titulo: string; corpo: string }> = {
  all: {
    titulo: "Todos veem tudo",
    corpo: "Qualquer atendente abre a conversa e o lead de qualquer colega.",
  },
  own_and_unassigned: {
    titulo: "Os seus, mais os que ainda não têm dono",
    corpo:
      "O atendente vê a própria carteira e a fila de quem chegou agora. Não vê o que já é " +
      "de um colega.",
  },
  own: {
    titulo: "Só os seus",
    corpo:
      "O atendente vê apenas o que foi direcionado a ele — nem a fila. Combine com o " +
      "rodízio: sem alguém distribuindo, ninguém recebe nada e as telas ficam vazias.",
  },
};

function Escolha({
  nome,
  valor,
  atual,
  titulo,
  corpo,
  onPick,
  disabled,
}: {
  nome: string;
  valor: string;
  atual: string;
  titulo: string;
  corpo: string;
  onPick: (v: string) => void;
  disabled: boolean;
}) {
  const marcado = atual === valor;
  return (
    <label
      data-testid={`opcao-${nome}-${valor}`}
      data-marcada={marcado ? "sim" : "nao"}
      className={`flex cursor-pointer items-start gap-3 px-5 py-4 transition-colors first:rounded-t-[13px] last:rounded-b-[13px] ${
        marcado ? "bg-(--color-accent-soft)" : "hover:bg-surface-elevated"
      }`}
    >
      <input
        type="radio"
        name={nome}
        value={valor}
        checked={marcado}
        onChange={() => onPick(valor)}
        disabled={disabled}
        className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
        aria-label={titulo}
      />
      <span className="space-y-1">
        <span className="block text-sm font-semibold">{titulo}</span>
        <span className="block max-w-[68ch] text-[13px] leading-5 text-muted-foreground">
          {corpo}
        </span>
      </span>
    </label>
  );
}

export function AtendimentoForm({ initial }: { initial: AtendimentoConfig }) {
  const t = useT();
  const [form, setForm] = useState<AtendimentoConfig>(initial);
  const [salvo, setSalvo] = useState<AtendimentoConfig>(initial);
  const [isPending, startTransition] = useTransition();

  const sujo = JSON.stringify(form) !== JSON.stringify(salvo);

  /**
   * O aviso que evita o pior par de escolhas. Não é decoração: "só os seus" com
   * distribuição manual significa que ninguém enxerga a fila para pegar, então
   * nada é atendido — e a tela de todo mundo fica vazia sem explicação.
   */
  const combinacaoMorta = form.visibility_mode === "own" && form.mode === "manual";

  const devolveSozinho = form.handoff_return_after_minutes !== null;

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      try {
        await apiClient.patch("/api/v1/settings/routing", form);
        setSalvo(form);
        toast.success(t("Distribuição de atendimento salva."));
      } catch (err) {
        toast.error(err instanceof Error ? t(err.message) : t("Não consegui salvar."));
      }
    });
  }

  return (
    <form onSubmit={salvar} className="flex flex-col gap-5" data-testid="form-atendimento">
      <NaSecao id="distribuicao">
        <Grupo
          titulo={t("Quem recebe o cliente novo")}
          descricao={t("Vale para conversa que chega sem dono.")}
        >
          <Painel>
            {ROUTING_MODES.map((m) => (
              <Escolha
                key={m}
                nome="modo"
                valor={m}
                atual={form.mode}
                titulo={t(MODO_COPY[m].titulo)}
                corpo={t(MODO_COPY[m].corpo)}
                disabled={isPending}
                onPick={(v) => setForm((f) => ({ ...f, mode: v as RoutingMode }))}
              />
            ))}
          </Painel>
          {form.mode !== "manual" ? (
            <Painel className="mt-3">
              <Linha
                titulo={t("Tentativas antes de desistir")}
                ajuda={t("Quando não há ninguém disponível, o sistema tenta de novo mais tarde. Se o prazo acabar, a conversa fica na fila esperando alguém.")}
                para="max_retries"
              >
                <Input
                  id="max_retries"
                  type="number"
                  min={0}
                  max={20}
                  value={form.max_retries}
                  disabled={isPending}
                  onChange={(e) => setForm((f) => ({ ...f, max_retries: Number(e.target.value) }))}
                />
              </Linha>
              <Linha titulo={t("Espera entre tentativas (segundos)")} para="backoff_seconds">
                <Input
                  id="backoff_seconds"
                  type="number"
                  min={1}
                  max={3600}
                  value={form.backoff_seconds}
                  disabled={isPending}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, backoff_seconds: Number(e.target.value) }))
                  }
                />
              </Linha>
            </Painel>
          ) : null}
        </Grupo>

        <Grupo
          titulo={t("O que cada atendente enxerga")}
          descricao={
            <>
              {t("Restringe apenas quem tem o papel")} <strong>{t("Atendente")}</strong>.{" "}
              {t("Gerente e administrador continuam vendo a operação inteira.")}{" "}
              {t(
                "Vale só para quem não tem departamento nem ajuste individual: esses seguem o que o administrador definiu em Equipe › Departamentos.",
              )}
            </>
          }
        >
          <Painel>
            {VISIBILITY_MODES.map((v) => (
              <Escolha
                key={v}
                nome="visibilidade"
                valor={v}
                atual={form.visibility_mode}
                titulo={t(VISIBILIDADE_COPY[v].titulo)}
                corpo={t(VISIBILIDADE_COPY[v].corpo)}
                disabled={isPending}
                onPick={(x) => setForm((f) => ({ ...f, visibility_mode: x as VisibilityMode }))}
              />
            ))}
          </Painel>
          {combinacaoMorta ? (
            <p
              data-testid="aviso-combinacao-morta"
              className="mt-3 rounded-[10px] border border-warning bg-warning-bg p-3 text-[13px] text-warning-fg"
            >
              {t("Com")} <strong>&ldquo;{t("só os seus")}&rdquo;</strong>{" "}
              {t(
                "e distribuição manual, ninguém enxerga a fila para pegar — e nenhum cliente é atendido. Ligue o rodízio para que alguém receba.",
              )}
            </p>
          ) : null}
        </Grupo>
      </NaSecao>

      <NaSecao id="ia">
        <Grupo
          titulo={t("Quando a pessoa some, a IA volta?")}
          descricao={t("Quando alguém assume uma conversa, o agente de IA para de responder nela até ser devolvido. Se ninguém devolve, o cliente que escreve de novo fica sem resposta.")}
          data-testid="devolucao-ao-agente"
        >
          <Painel>
            <Linha
              titulo={t("Devolver ao agente sozinho depois de um tempo sem resposta da equipe")}
              ajuda={t("O tempo conta a partir da última ação de uma pessoa na conversa: assumir ou responder pela tela ou pelo celular. Só devolve onde há agente publicado. Desligado, a IA só volta quando alguém clica em Devolver.")}
              para="devolver-sozinho"
              controle="chave"
            >
              <Switch
                id="devolver-sozinho"
                data-testid="devolver-sozinho"
                checked={devolveSozinho}
                disabled={isPending}
                onCheckedChange={(ligado) =>
                  setForm((f) => ({ ...f, handoff_return_after_minutes: ligado ? 60 : null }))
                }
              />
            </Linha>
            {devolveSozinho ? (
              <Linha
                titulo={t("Minutos sem resposta da equipe")}
                ajuda={t("Entre 5 minutos e 24 horas. Sessenta minutos é a ordem de grandeza de um atendimento humano.")}
                para="handoff_return_after_minutes"
              >
                <Input
                  id="handoff_return_after_minutes"
                  type="number"
                  min={PRAZO_MIN_MINUTOS}
                  max={PRAZO_MAX_MINUTOS}
                  value={form.handoff_return_after_minutes ?? 60}
                  disabled={isPending}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, handoff_return_after_minutes: Number(e.target.value) }))
                  }
                />
              </Linha>
            ) : null}
          </Painel>
        </Grupo>

        <Grupo
          titulo={t("Quando alguém responde pelo celular, a IA espera quanto tempo?")}
          descricao={t("Quando alguém da equipe responde o cliente direto pelo celular, fora do sistema, o agente de IA fica calado naquela conversa por este tempo. Cada nova resposta pelo celular recomeça a contagem.")}
          data-testid="silencio-apos-resposta-pelo-celular"
        >
          <Painel>
            <Linha
              titulo={t("Minutos de silêncio da IA depois de uma resposta pelo celular")}
              ajuda={t("Entre 5 minutos e 24 horas. O padrão é 60. Quem atende o dia inteiro pelo celular costuma preferir um prazo curto, como 15, para a IA voltar a responder entre um atendimento e outro.")}
              para="manual_reply_silence_minutes"
            >
              <Input
                id="manual_reply_silence_minutes"
                type="number"
                min={PRAZO_MIN_MINUTOS}
                max={PRAZO_MAX_MINUTOS}
                value={form.manual_reply_silence_minutes ?? PRAZO_PADRAO_DO_SILENCIO_MINUTOS}
                disabled={isPending}
                onChange={(e) =>
                  setForm((f) => ({ ...f, manual_reply_silence_minutes: Number(e.target.value) }))
                }
              />
            </Linha>
          </Painel>
        </Grupo>

        <Grupo
          titulo={t("Conversa encerrada volta para quem atendeu?")}
          descricao={t("Responder pelo Inbox numa conversa sem responsável sempre a passa para quem respondeu. Desligado, a conversa encerrada que recebe mensagem nova volta para a fila.")}
          data-testid="conversa-fica-com-quem-atendeu"
        >
          <Painel>
            <Linha
              titulo={t("A conversa fica com quem atendeu")}
              ajuda={t("Quando o cliente escreve numa conversa encerrada, ela volta direto para o último atendente, sem passar pela distribuição, se ele ainda faz parte da equipe.")}
              para="fica-com-quem-atendeu"
              controle="chave"
            >
              <Switch
                id="fica-com-quem-atendeu"
                data-testid="fica-com-quem-atendeu"
                checked={form.conversation_stays_with_attendant}
                disabled={isPending}
                onCheckedChange={(ligado) =>
                  setForm((f) => ({ ...f, conversation_stays_with_attendant: ligado }))
                }
              />
            </Linha>
          </Painel>
        </Grupo>
      </NaSecao>

      <NaSecao id={["distribuicao", "ia"]}>
        <Salvar salvando={isPending} sujo={sujo} />
      </NaSecao>
    </form>
  );
}
