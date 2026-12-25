"use client";
import {
  Linha,
  PaginaDeConfiguracao,
  Painel,
  Salvar,
} from "@/components/configuracoes/PaginaDeConfiguracao";
import { Carregando } from "@/components/carregamento/Carregando";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { showApiError } from "@/components/feedback/ApiErrorToast";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";
import type { ApiSuccess } from "@/lib/api/wrappers";

interface Config {
  enabled: boolean;
  default_valid_days: number;
  default_conditions: string | null;
  avisar_no_whatsapp?: boolean;
}

export function ProposalsSettingsClient() {
  const t = useT();
  const router = useRouter();
  const [cfg, setCfg] = useState<Config | null>(null);
  // O link "Modelos de proposta" segue o valor SALVO, não o do switch ainda não
  // salvo: `onCheckedChange` muta `cfg`, e um switch virado sem salvar levaria
  // a uma tela que a rota responde 404 (issue #1889).
  const [enabledSalvo, setEnabledSalvo] = useState(false);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    apiClient.get<ApiSuccess<Config>>("/api/v1/settings/proposals").then((res) => {
      setCfg(res.data);
      setEnabledSalvo(res.data.enabled);
    });
  }, []);

  async function salvar() {
    if (!cfg) return;
    setSalvando(true);
    try {
      await apiClient.patch("/api/v1/settings/proposals", cfg);
      setEnabledSalvo(cfg.enabled);
      // O menu (sidebar, ⌘K) vem do layout de `/app`, que não re-renderiza numa
      // navegação comum: sem isto, ligar não mostra a porta e desligar deixa um
      // link que leva a 404 até o F5.
      router.refresh();
    } catch (e) {
      showApiError(e);
    } finally {
      setSalvando(false);
    }
  }

  const conteudo = !cfg ? (
    <Carregando rotulo={t("Carregando…")} />
  ) : (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void salvar();
      }}
    >
      <Painel>
        <Linha
          titulo={t("Ligar propostas comerciais para esta organização")}
          para="proposals_enabled"
          controle="chave"
        >
          <Switch
            id="proposals_enabled"
            checked={cfg.enabled}
            onCheckedChange={(v) => setCfg({ ...cfg, enabled: v })}
          />
        </Linha>
        <Linha
          titulo={t("Avisar no WhatsApp da equipe quando a IA rascunhar uma proposta")}
          ajuda={t(
            "Usa o número configurado em Aviso no WhatsApp. Sem ele configurado e ligado, nada é enviado.",
          )}
          para="proposals_avisar_whatsapp"
          controle="chave"
        >
          <Switch
            id="proposals_avisar_whatsapp"
            checked={cfg.avisar_no_whatsapp !== false}
            onCheckedChange={(v) => setCfg({ ...cfg, avisar_no_whatsapp: v })}
          />
        </Linha>
        <Linha titulo={t("Validade padrão (dias)")} para="proposals_valid_days">
          <Input
            id="proposals_valid_days"
            type="number"
            min={1}
            value={cfg.default_valid_days}
            onChange={(e) => setCfg({ ...cfg, default_valid_days: Number(e.target.value) })}
          />
        </Linha>
        <Linha titulo={t("Condições padrão")} para="proposals_conditions" controle="largo">
          <Textarea
            id="proposals_conditions"
            rows={4}
            value={cfg.default_conditions ?? ""}
            onChange={(e) => setCfg({ ...cfg, default_conditions: e.target.value || null })}
          />
        </Linha>
      </Painel>
      <Salvar salvando={salvando} sujo={false} travarLimpo={false} />
    </form>
  );

  return (
    <PaginaDeConfiguracao
      titulo={t("Propostas")}
      descricao={t("O que vale para toda proposta comercial: validade, condições e avisos.")}
      acao={
        enabledSalvo ? (
          <Button asChild variant="outline">
            <Link href="/app/settings/tenant/proposals/modelos">{t("Modelos de proposta")}</Link>
          </Button>
        ) : null
      }
    >
      {conteudo}
    </PaginaDeConfiguracao>
  );
}
