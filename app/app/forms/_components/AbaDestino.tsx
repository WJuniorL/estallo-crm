"use client";

import { Grupo, Linha, Painel } from "@/components/configuracoes/PaginaDeConfiguracao";
import { SeletorDeTags } from "@/components/tags/SeletorDeTags";
import { Combobox } from "@/components/ui/combobox";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useAssignableMembers } from "@/hooks/inbox/useAssignableMembers";
import { useT } from "@/hooks/i18n/useT";
import { usePipelines, usePipelineStages } from "@/hooks/webhooks/useWebhookSources";
import { Info } from "@/lib/ui/icons";

import type { PropsDaAba } from "./EditorDoFormulario";

const SEM_FUNIL = "sem-funil";
const SEM_RESPONSAVEL = "sem-responsavel";

export function MensagemDeErro({ children, id }: { children?: string; id?: string }) {
  return children ? (
    <p id={id} className="mt-1.5 text-[13px] text-error-fg">
      {children}
    </p>
  ) : null;
}

export function AbaDestino({ form, mudar, mudarConfig, erro }: PropsDaAba) {
  const t = useT();
  const { data: funis } = usePipelines();
  const { data: quadro } = usePipelineStages(form.pipeline_id);
  const { data: equipe } = useAssignableMembers(true);
  const { config } = form;
  const etapas = (quadro?.data.stages ?? []).filter((e) => !e.is_archived);
  const responsavelSumiu =
    config.responsavel_id && equipe && !equipe.some((p) => p.user_id === config.responsavel_id);

  return (
    <div className="mx-auto flex max-w-[1040px] flex-col gap-8 pt-2">
      <Grupo titulo={t("Para onde vai quem responde")} descricao={t("Todo envio salva o contato. Com um funil escolhido, cria também um lead.")}>
        <Painel>
          <Linha titulo={t("Funil")} para="form-funil">
            <Combobox
              id="form-funil"
              value={form.pipeline_id ?? SEM_FUNIL}
              placeholder={t("Escolha o funil")}
              aria-invalid={!!erro("pipeline_id")}
              options={[
                { value: SEM_FUNIL, label: t("Sem funil, só contato") },
                ...(funis?.data ?? []).map((f) => ({ value: f.id, label: f.name })),
              ]}
              onValueChange={(v) => mudar({ pipeline_id: v === SEM_FUNIL ? null : v, stage_id: null })}
            />
            <MensagemDeErro>{erro("pipeline_id")}</MensagemDeErro>
          </Linha>
          {form.pipeline_id ? (
            <Linha titulo={t("Etapa inicial")} para="form-etapa">
              <Combobox
                id="form-etapa"
                value={form.stage_id ?? ""}
                placeholder={t("Escolha a etapa")}
                aria-invalid={!!erro("stage_id")}
                options={etapas.map((e) => ({ value: e.id, label: e.name, cor: e.color }))}
                onValueChange={(v) => mudar({ stage_id: v })}
              />
              <MensagemDeErro>{erro("stage_id")}</MensagemDeErro>
            </Linha>
          ) : (
            <p className="flex items-start gap-2 px-5 py-4 text-[13px] leading-5 text-muted-foreground">
              <Info size={18} aria-hidden className="mt-px shrink-0" />
              {t("Sem funil, quem responde fica só em Contatos. Para uma automação agir, use o gatilho “Quando um formulário for enviado”: as de lead novo não disparam.")}
            </p>
          )}
          {form.pipeline_id && (
            <Linha titulo={t("Responsável")} ajuda={t("Quem recebe os leads deste formulário.")} para="form-responsavel">
              <Combobox
                id="form-responsavel"
                value={config.responsavel_id ?? SEM_RESPONSAVEL}
                placeholder={t("Escolha o responsável")}
                aria-invalid={!!erro("config", "responsavel_id")}
                options={[
                  { value: SEM_RESPONSAVEL, label: t("Sem responsável") },
                  ...(responsavelSumiu ? [{ value: config.responsavel_id!, label: t("Pessoa que saiu da empresa") }] : []),
                  ...(equipe ?? []).map((p) => ({ value: p.user_id, label: p.full_name ?? t("Sem nome") })),
                ]}
                onValueChange={(v) => mudarConfig({ responsavel_id: v === SEM_RESPONSAVEL ? null : v })}
              />
              <MensagemDeErro>{erro("config", "responsavel_id")}</MensagemDeErro>
            </Linha>
          )}
          <Linha titulo={t("Tags automáticas")} ajuda={t("Entram no contato e no lead a cada envio.")}>
            <SeletorDeTags
              entidade="contact"
              valor={config.etiquetas}
              normalizar={(v) => v.trim().toLowerCase()}
              onChange={(etiquetas) => mudarConfig({ etiquetas })}
              rotulo={t("Adicionar tag")}
              tamanho="normal"
            />
            <MensagemDeErro>{erro("config", "etiquetas")}</MensagemDeErro>
          </Linha>
        </Painel>
      </Grupo>

      {form.pipeline_id && (
        <Grupo titulo={t("Quando a mesma pessoa responder de novo")}>
          <Painel>
            <Linha
              titulo={t("Se ela já tem um lead aberto neste funil")}
              ajuda={
                config.reenvio === "novo"
                  ? t("Cada envio vira um lead novo, mesmo com outro em andamento.")
                  : t("O lead aberto recebe as respostas novas e continua na etapa em que está.")
              }
              controle="largo"
            >
              <SegmentedControl
                ariaLabel={t("Reenvio")}
                value={config.reenvio}
                onValueChange={(reenvio) => mudarConfig({ reenvio })}
                className="max-w-full flex-wrap"
                options={[
                  { value: "novo", label: t("Criar outro lead") },
                  { value: "atualizar", label: t("Atualizar o lead aberto") },
                ]}
              />
            </Linha>
          </Painel>
        </Grupo>
      )}
    </div>
  );
}
