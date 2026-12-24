"use client";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { updateTenant } from "@/app/actions/settings/updateTenant";
import { useT } from "@/hooks/i18n/useT";
import { IDIOMAS_VISIVEIS } from "@/lib/i18n/registro";
import { MOEDAS_SERVIDAS, simboloDaMoeda, type MoedaServida } from "@/lib/money";
import { paisesOferecidos, perfilDoPais } from "@/lib/legal/perfil-do-pais";
import { tenantSchema, type Locale, type TenantInput } from "@/lib/schemas/settings";
import { FUSOS_OFERECIDOS } from "@/lib/tempo/fusos";

interface Props {
  initial: TenantInput;
  /**
   * Quem grava. Padrão: a server action do próprio tenant (Configurações ›
   * Empresa). A gestão de tenants do admin da plataforma passa a rota dela —
   * mesmos campos, mesma validação, outra autoridade.
   */
  onSave?: (dados: TenantInput) => Promise<{ ok: true } | { ok: false; error: string }>;
  /** Chamado depois de gravar com sucesso (ex.: fechar o diálogo do admin). */
  onSaved?: () => void;
}

export function TenantForm({ initial, onSave, onSaved }: Props) {
  const t = useT();
  const [form, setForm] = useState<TenantInput>(initial);
  const [salvo, setSalvo] = useState<TenantInput>(initial);
  const [isPending, startTransition] = useTransition();

  // O rótulo do nome legal e do número da empresa vem do PERFIL DO PAÍS
  // (issue #1946, item 4): a mesma troca de país que muda o documento do
  // contato muda estes dois rótulos. Escrevê-los aqui em duro mostrava
  // "Razão social"/"CNPJ" para uma organização em Portugal.
  const perfil = perfilDoPais(form.country);

  function set<K extends keyof TenantInput>(key: K, value: TenantInput[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = tenantSchema.safeParse(form);
    if (!parsed.success) {
      toast.error(t("Dados inválidos."));
      return;
    }
    startTransition(async () => {
      const r = await (onSave ?? updateTenant)(parsed.data);
      if (r.ok) {
        setSalvo(form);
        toast.success(t("Organização atualizada."));
        onSaved?.();
      } else toast.error(`${t("Erro")}: ${r.error}`);
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5">
      <NaSecao id="empresa">
        <Grupo
          titulo={t("Dados da empresa")}
          descricao={t("Como a empresa aparece no CRM e nos documentos.")}
        >
          <Painel>
            <Linha
              titulo={t("Nome de exibição")}
              ajuda={t("O nome que a equipe vê no menu.")}
              para="display_name"
            >
              <Input
                id="display_name"
                value={form.display_name}
                onChange={(e) => set("display_name", e.target.value)}
                required
              />
            </Linha>
            <Linha titulo={t(perfil.empresa.rotuloNomeLegal)} para="legal_name">
              <Input
                id="legal_name"
                value={form.legal_name}
                onChange={(e) => set("legal_name", e.target.value)}
                required
              />
            </Linha>
            <Linha titulo={t(perfil.empresa.rotuloNumero)} para="cnpj">
              <Input
                id="cnpj"
                value={form.cnpj ?? ""}
                onChange={(e) => set("cnpj", e.target.value || null)}
              />
            </Linha>
            <Linha
              titulo={t("País")}
              ajuda={t("Define o documento pedido ao contato e a lei de proteção de dados citada nos relatórios.")}
              para="country"
            >
              <Select value={form.country ?? "BR"} onValueChange={(v) => set("country", v)}>
                <SelectTrigger id="country">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {paisesOferecidos().map((pais) => (
                    <SelectItem key={pais.codigo} value={pais.codigo}>
                      {pais.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Linha>
          </Painel>
          {/* Quem responde pelo documento precisa saber que a revisão foi
              feita por IA (doc 88). O texto fala de Portugal: só o perfil PT
              declara `revisadaPorIa`, e um teste prende isso. */}
          {perfil.lei?.revisadaPorIa && (
            <p
              role="note"
              data-testid="aviso-revisao-por-ia"
              className="mt-3 rounded-[10px] border border-warning bg-warning-bg p-3 text-xs text-warning-fg"
            >
              {t(
                "A citação do RGPD (artigo 15.º do Regulamento (UE) 2016/679) foi conferida contra o texto oficial numa revisão feita por IA, sem advogado em Portugal. Os prazos do sistema (7 e 15 dias úteis) são mais curtos que o prazo legal de um mês, e o relatório de acesso ainda não traz todas as informações do art. 15.º. Trocar o país muda a regra do documento do contato: a partir daí, CPF enviado por API, importação ou integração é recusado como NIF inválido. O sistema não substitui o seu encarregado da proteção de dados: confirme com ele os textos enviados aos titulares, sobretudo nas campanhas de marketing, que em Portugal, em regra, exigem consentimento prévio (Lei 41/2004, art. 13.º-A).",
              )}
            </p>
          )}
        </Grupo>
      </NaSecao>

      <NaSecao id="regiao">
        <Grupo
          titulo={t("Região e moeda")}
          descricao={t("Valem para quem não escolheu outra opção no próprio perfil.")}
        >
          <Painel>
            <Linha titulo={t("Fuso horário")} para="timezone">
              <Select value={form.timezone} onValueChange={(v) => set("timezone", v)}>
                <SelectTrigger id="timezone">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FUSOS_OFERECIDOS.map((f) => (
                    <SelectItem key={f.codigo} value={f.codigo}>
                      {t(f.rotulo)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Linha>
            <Linha titulo={t("Idioma")} para="locale">
              <Select value={form.locale} onValueChange={(v) => set("locale", v as Locale)}>
                <SelectTrigger id="locale">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {IDIOMAS_VISIVEIS.map(({ codigo, nomeNativo }) => (
                    <SelectItem key={codigo} value={codigo}>
                      {nomeNativo}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Linha>
            <Linha
              titulo={t("Moeda")}
              ajuda={t("Vale para todo preço do catálogo. Produto já cadastrado guarda a moeda com que nasceu.")}
              para="currency"
            >
              <Select
                value={form.currency}
                onValueChange={(v) => set("currency", v as MoedaServida)}
              >
                <SelectTrigger id="currency">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MOEDAS_SERVIDAS.map((moeda) => (
                    <SelectItem key={moeda} value={moeda}>
                      {moeda} · {simboloDaMoeda(moeda)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Linha>
          </Painel>
        </Grupo>
      </NaSecao>

      <NaSecao id="privacidade">
        <Grupo
          titulo={t("Proteção de dados")}
          descricao={t("Quem responde pelos dados dos clientes e onde está a sua política.")}
        >
          <Painel>
            <Linha titulo={t("E-mail do encarregado de dados (DPO)")} para="dpo_email">
              <Input
                id="dpo_email"
                type="email"
                value={form.dpo_email ?? ""}
                onChange={(e) => set("dpo_email", e.target.value || null)}
              />
            </Linha>
            <Linha titulo={t("Link da política de privacidade")} para="privacy_policy_url">
              <Input
                id="privacy_policy_url"
                type="url"
                placeholder="https://…"
                value={form.privacy_policy_url ?? ""}
                onChange={(e) => set("privacy_policy_url", e.target.value || null)}
              />
            </Linha>
          </Painel>
        </Grupo>
        <Grupo
          titulo={t("Mídia das conversas")}
          descricao={t("Fotos, áudios e documentos recebidos e enviados.")}
        >
          <Painel>
            <Linha
              titulo={t("Limpeza automática de mídia antiga")}
              ajuda={
                form.media_retention_enforced
                  ? t(
                      "Ligado: apaga a mídia e o anexo de nota interna com mais de {n} dias.",
                    ).replace("{n}", String(form.media_retention_days))
                  : t(
                      "Desligado: a mídia das conversas e os anexos de nota interna não são apagados por idade.",
                    )
              }
              para="media_retention_enforced"
              controle="chave"
            >
              <Switch
                id="media_retention_enforced"
                checked={form.media_retention_enforced}
                onCheckedChange={(v) => {
                  if (v && !form.media_retention_enforced) {
                    if (
                      window.confirm(
                        t(
                          "Ao ligar, a mídia de mensagem e o anexo de nota interna com mais de {n} dias começarão a ser apagados.",
                        ).replace("{n}", String(form.media_retention_days)),
                      )
                    ) {
                      set("media_retention_enforced", true);
                    }
                  } else {
                    set("media_retention_enforced", v);
                  }
                }}
              />
            </Linha>
            <Linha
              titulo={t("Retenção de mídia (dias)")}
              ajuda={t("De 30 a 3.650 dias.")}
              para="media_retention_days"
            >
              <Input
                id="media_retention_days"
                type="number"
                min={30}
                max={3650}
                value={form.media_retention_days}
                onChange={(e) => set("media_retention_days", Number(e.target.value))}
              />
            </Linha>
          </Painel>
        </Grupo>
      </NaSecao>

      <NaSecao id={["empresa", "regiao", "privacidade"]}>
        <Salvar
          salvando={isPending}
          sujo={JSON.stringify(form) !== JSON.stringify(salvo)}
          travarLimpo={false}
        />
      </NaSecao>
    </form>
  );
}
