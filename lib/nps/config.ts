import { z } from "zod";

/**
 * Configuração do NPS de uma organização (`nps_configuracoes`, migration 0760).
 * Os padrões abaixo espelham os `default` da tabela: a organização que nunca
 * abriu a tela não tem linha, e a tela mostra isto.
 */
const texto = z.string().trim().min(1).max(500);

export const npsConfigSchema = z
  .object({
    habilitada: z.boolean(),
    publico: z.enum(["humano", "ia", "todos"]),
    atraso_minutos: z.number().int().min(1).max(1440),
    expira_em_horas: z.number().int().min(1).max(168),
    intervalo_dias_por_contato: z.number().int().min(0).max(365),
    texto_pergunta: texto,
    pedir_motivo: z.boolean(),
    motivo_abaixo_de: z.number().int().min(1).max(10),
    texto_motivo: texto,
    agradecer: z.boolean(),
    texto_agradecimento: texto,
    avisar_ao_expirar: z.boolean(),
    texto_expiracao: texto,
  })
  .strict();

export type NpsConfig = z.infer<typeof npsConfigSchema>;

export const NPS_CONFIG_PADRAO: NpsConfig = {
  habilitada: false,
  publico: "humano",
  atraso_minutos: 15,
  expira_em_horas: 24,
  intervalo_dias_por_contato: 30,
  texto_pergunta:
    "Como foi o seu atendimento? Responda com uma nota de 0 a 10, sendo 0 muito ruim e 10 excelente.",
  pedir_motivo: true,
  motivo_abaixo_de: 7,
  texto_motivo: "Obrigado pela sua nota. O que podemos melhorar?",
  agradecer: true,
  texto_agradecimento: "Obrigado pela sua avaliação!",
  avisar_ao_expirar: false,
  texto_expiracao: "Tudo bem, encerramos a pesquisa por aqui. Obrigado pelo seu tempo!",
};

/** As colunas editáveis, na ordem do schema — o que a API lê e grava. */
export const NPS_COLUNAS = Object.keys(NPS_CONFIG_PADRAO).join(", ");
