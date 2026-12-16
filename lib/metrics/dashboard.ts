/**
 * DASHBOARD — o que as três abas fazem com o que as funções `fn_dashboard_*`
 * (migration 0746) devolvem. A conta pesada é do SQL; aqui ficam o período, a
 * comparação, a curva do gráfico, a busca dos filtros e o CSV.
 *
 * Duas regras: ausência é `null`, nunca 0 ("Sem base" na tela), e valor em outra
 * moeda nunca soma (quem decide é o SQL, com a moeda que a tela pede).
 */
import { diaLocalISO } from "@/lib/agenda/fuso";
import { instanteDaParede } from "@/lib/tempo/inicio-do-dia";

const DIA_MS = 86_400_000;
/** Um ano e um dia. Acima disso a comparação vira outra pergunta. */
export const PERIODO_MAXIMO_DIAS = 366;

export const ABAS = ["geral", "ia", "atendimento"] as const;
export type Aba = (typeof ABAS)[number];

export const TIPOS_DE_OPORTUNIDADE = [
  "ganhos",
  "criados",
  "fechados",
  "perda",
  "origem",
  "etapa",
  "parados",
  "sem_dono",
] as const;
export type TipoDeOportunidade = (typeof TIPOS_DE_OPORTUNIDADE)[number];

export const TIPOS_DE_CONVERSA = [
  "ia",
  "sem_humano",
  "com_humano",
  "transferidas",
  "entradas",
  "canal",
  "respondidas",
  "encerradas",
  "ativas",
  "fila",
  "faixa",
  "equipe",
] as const;
export type TipoDeConversa = (typeof TIPOS_DE_CONVERSA)[number];

// ---------------------------------------------------------------- payloads

interface Base {
  fuso: string;
  historico_desde: string | null;
  /** Quando o servidor fez a conta. */
  agora: string;
  nomes: Record<string, string | null>;
}

export interface ResumoComercial {
  criados: number;
  ganhos: number;
  perdidos: number;
  valor_ganho: number;
  valor_perdido: number;
  ciclo_minutos: number | null;
}

export interface VisaoGeralPayload extends Base {
  moeda: string;
  moedas: string[];
  opcoes_de_origem: string[];
  atual: ResumoComercial;
  anterior: ResumoComercial;
  serie: { janela: "atual" | "anterior"; dia: string; quantidade: number; valor: number }[];
  carteira: {
    quantidade: number;
    valor: number;
    sem_dono: number;
    parados: number;
    etapas: { nome: string; quantidade: number }[];
  };
  origens: { origem: string; criados: number; ganhos: number; fechados: number; valor: number }[];
  perdas: { motivo: string; quantidade: number }[];
}

export interface Oportunidade {
  id: string;
  nome: string;
  status: "open" | "won" | "lost";
  valor: number;
  moeda: string | null;
  etapa: string | null;
  funil: string | null;
  origem: string;
  owner_user_id: string | null;
  owner_agent_id: string | null;
  agente_nome: string | null;
  criado_em: string;
  fechado_em: string | null;
  na_etapa_desde: string;
  motivo: string;
}

export interface ResumoDaIa {
  conversas: number;
  encerradas: number;
  sem_humano: number;
  transferidas: number;
  creditos: number;
}

export interface IaPayload extends Base {
  atual: ResumoDaIa;
  anterior: ResumoDaIa;
  serie: { janela: "atual" | "anterior"; dia: string; conversas: number; creditos: number }[];
  com_ia_agora: number;
  agentes: (ResumoDaIa & { id: string; nome: string })[];
}

export interface ResumoDoAtendimento {
  entradas: number;
  respondidas: number;
  resposta_min: number | null;
  encerradas: number;
  duracao_min: number | null;
}

export interface LinhaDaEquipe {
  user_id: string | null;
  ativas: number;
  encerradas: number;
  respondidas: number;
  resposta_min: number | null;
}

export interface AtendimentoPayload extends Base {
  atual: ResumoDoAtendimento;
  anterior: ResumoDoAtendimento;
  serie: { dia: string; entradas: number; encerradas: number }[];
  fila: { total: number; maior_espera_min: number | null; faixas: number[] };
  ativas: number;
  equipe: LinhaDaEquipe[];
  canais: { canal: string; entradas: number }[];
}

export interface Conversa {
  conversation_id: string;
  contato: string | null;
  canal: string;
  agente_nome: string | null;
  responsavel_user_id: string | null;
  iniciado_em: string | null;
  primeira_ia_em: string | null;
  transferida_em: string | null;
  fila_em: string | null;
  primeira_resposta_em: string | null;
  encerrada_em: string | null;
  situacao: "waiting" | "active" | "closed" | "ai" | null;
  espera_desde: string | null;
}

export interface Lista<T> {
  total: number;
  linhas: T[];
  nomes: Record<string, string | null>;
}

export interface Credito {
  em: string;
  conversation_id: string | null;
  agente_nome: string | null;
  creditos: number;
}

// ---------------------------------------------------------------- período

export const somarDias = (dia: string, n: number): string =>
  new Date(Date.parse(`${dia}T12:00:00Z`) + n * DIA_MS).toISOString().slice(0, 10);

export const contarDias = (de: string, ate: string): number =>
  Math.round((Date.parse(ate) - Date.parse(de)) / DIA_MS) + 1;

/** O intervalo anterior, de mesma duração. */
export function periodoAnterior(de: string, ate: string): { de: string; ate: string } {
  return { de: somarDias(de, -contarDias(de, ate)), ate: somarDias(de, -1) };
}

/** A comparação só existe com o intervalo anterior inteiro dentro do histórico. */
export function temHistorico(de: string, ate: string, desde: string | null, fuso: string): boolean {
  return desde !== null && periodoAnterior(de, ate).de >= diaLocalISO(new Date(desde), fuso);
}

const meiaNoite = (dia: string, fuso: string): Date => {
  const [y, m, d] = dia.split("-").map(Number) as [number, number, number];
  return instanteDaParede(y, m, d, 0, fuso);
};

/**
 * Dias do fuso da organização → instantes, com fim exclusivo. Período que termina
 * hoje vai até agora, e o anterior é recortado no mesmo horário: comparar um dia
 * pela metade com um dia inteiro mostraria queda onde não houve.
 */
export function janelasDoPeriodo(de: string, ate: string, fuso: string, agora: Date) {
  const antes = periodoAnterior(de, ate);
  const hoje = ate === diaLocalISO(agora, fuso);
  const decorrido = agora.getTime() - meiaNoite(ate, fuso).getTime();
  return {
    from: meiaNoite(de, fuso),
    to: hoje ? agora : meiaNoite(somarDias(ate, 1), fuso),
    prevFrom: meiaNoite(antes.de, fuso),
    prevTo: hoje ? new Date(meiaNoite(antes.ate, fuso).getTime() + decorrido) : meiaNoite(de, fuso),
  };
}

export interface Ponto {
  dia: string;
  valor: number;
}

/** Um ponto por dia do intervalo. Dia sem registro é zero medido, não lacuna. */
export function serieDiaria<T extends { dia: string }>(
  linhas: readonly T[],
  de: string,
  ate: string,
  campo: (linha: T) => number,
): Ponto[] {
  const porDia = new Map(linhas.map((l) => [l.dia, campo(l)]));
  return Array.from({ length: contarDias(de, ate) }, (_, i) => {
    const dia = somarDias(de, i);
    return { dia, valor: porDia.get(dia) ?? 0 };
  });
}

// ---------------------------------------------------------------- comparação

export const razao = (parte: number, todo: number): number | null =>
  todo === 0 ? null : (parte / todo) * 100;

export type Diferenca =
  | { tipo: "sem_comparacao" | "sem_base" | "sem_variacao" }
  | { tipo: "variou"; valor: number; melhorou: boolean };

/** Taxa compara em pontos percentuais; volume e valor, em percentual. */
export function diferenca(
  atual: number | null,
  anterior: number | null,
  { pontos = false, menorMelhor = false } = {},
): Diferenca {
  if (atual === null || anterior === null) return { tipo: "sem_comparacao" };
  if (anterior === 0 && !pontos) return { tipo: atual === 0 ? "sem_variacao" : "sem_base" };
  const valor = pontos ? atual - anterior : ((atual - anterior) / Math.abs(anterior)) * 100;
  if (Math.abs(valor) < 0.05) return { tipo: "sem_variacao" };
  return { tipo: "variou", valor, melhorou: menorMelhor ? valor < 0 : valor > 0 };
}

/** Tempo corrido em minutos → "2 d 3 h", "1 h 5 min", "40 s". */
export function duracao(minutos: number | null | undefined): string | null {
  if (minutos == null || !Number.isFinite(minutos) || minutos < 0) return null;
  if (minutos > 0 && minutos < 1) return `${Math.max(1, Math.round(minutos * 60))} s`;
  const total = Math.round(minutos);
  const dias = Math.floor(total / 1440);
  const horas = Math.floor((total % 1440) / 60);
  const resto = total % 60;
  if (dias) return `${dias} d${horas ? ` ${horas} h` : ""}`;
  if (horas) return `${horas} h${resto ? ` ${resto} min` : ""}`;
  return `${total} min`;
}

// ---------------------------------------------------------------- gráfico

/** O topo do eixo: meio passo da ordem de grandeza; contagem usa múltiplo de 4. */
export function tetoDoEixo(valores: readonly number[], dinheiro: boolean): number {
  const maior = Math.max(4, ...valores);
  const ordem = 10 ** Math.floor(Math.log10(maior));
  const teto = (Math.ceil((maior / ordem) * 2) / 2) * ordem;
  return dinheiro ? teto : Math.max(4, Math.ceil(teto / 4) * 4);
}

/** Cúbica monotônica: passa por todos os pontos e não inventa pico entre eles. */
export function curva(pontos: readonly { x: number; y: number }[]): string {
  const f = (n: number) => Number(n.toFixed(2));
  const primeiro = pontos[0];
  if (!primeiro) return "";
  const inicio = `M${f(primeiro.x)},${f(primeiro.y)}`;
  if (pontos.length === 1) return inicio;
  const inclinacao = pontos.slice(1).map((p, i) => (p.y - pontos[i]!.y) / (p.x - pontos[i]!.x));
  const tangente = pontos.map((_, i) => {
    if (i === 0) return inclinacao[0]!;
    if (i === pontos.length - 1) return inclinacao[i - 1]!;
    const [a, b] = [inclinacao[i - 1]!, inclinacao[i]!];
    return a * b <= 0 ? 0 : (a + b) / 2;
  });
  inclinacao.forEach((s, i) => {
    if (s === 0) {
      tangente[i] = 0;
      tangente[i + 1] = 0;
      return;
    }
    const a = tangente[i]! / s;
    const b = tangente[i + 1]! / s;
    const norma = Math.hypot(a, b);
    if (norma > 3) {
      tangente[i] = (3 / norma) * a * s;
      tangente[i + 1] = (3 / norma) * b * s;
    }
  });
  return (
    inicio +
    pontos
      .slice(1)
      .map((p, i) => {
        const antes = pontos[i]!;
        const h = (p.x - antes.x) / 3;
        return ` C${f(antes.x + h)},${f(antes.y + tangente[i]! * h)} ${f(p.x - h)},${f(p.y - tangente[i + 1]! * h)} ${f(p.x)},${f(p.y)}`;
      })
      .join("")
  );
}

// ---------------------------------------------------------------- busca dos filtros

export const normalizar = (texto: string): string =>
  texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const SINONIMOS: Record<string, string> = {
  whatsapp: "whats zap wpp mensagem conversa",
  instagram: "insta direct",
  facebook: "messenger face",
  site: "web website formulario chat",
  indicacao: "recomendacao referencia",
  comercial: "vendas vendedor negociacao",
  "pos venda": "relacionamento retencao fidelizacao",
  "sem responsavel": "nao atribuido nenhum sem dono unassigned",
  "toda a equipe": "todos vendedores atendentes time",
  "todas as origens": "todos canais fontes",
  "todos os funis": "todas pipelines",
};

/** Uma letra trocada, a mais, a menos ou invertida com a vizinha. */
function quaseIgual(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const [x, y] = [a.slice(i), b.slice(i)];
  return (
    x.slice(1) === y.slice(1) ||
    x.slice(1) === y ||
    x === y.slice(1) ||
    (x.length > 1 && x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2))
  );
}

/** Quanto a opção responde à busca; 0 = não aparece. */
export function relevancia(rotulo: string, busca: string): number {
  const q = normalizar(busca);
  if (!q) return 1;
  const alvo = normalizar(rotulo);
  if (alvo === q) return 1000;
  if (alvo.startsWith(q)) return 900;
  if (alvo.includes(q)) return 800;
  const parentes = SINONIMOS[alvo] ?? "";
  if (` ${parentes} `.includes(` ${q} `)) return 700;
  let total = 0;
  for (const termo of q.split(" ")) {
    let melhor = 0;
    for (const [palavras, peso] of [
      [alvo.split(" "), 1],
      [parentes.split(" "), 0.7],
    ] as const) {
      for (const palavra of palavras) {
        const nota =
          palavra === termo
            ? 100
            : palavra.startsWith(termo)
              ? 80
              : termo.length < 4
                ? 0
                : palavra.includes(termo)
                  ? 60
                  : palavra.length >= 4 && quaseIgual(termo, palavra)
                    ? 40
                    : 0;
        melhor = Math.max(melhor, nota * peso);
      }
    }
    if (!melhor) return 0;
    total += melhor;
  }
  return total;
}

// ---------------------------------------------------------------- CSV

export type Celula = string | number | null;

/** Texto que a planilha leria como fórmula ganha apóstrofo: nome de contato vem de fora. */
function celula(valor: Celula): string {
  let texto = valor === null ? "" : String(valor);
  if (typeof valor === "string" && /^[\s﻿]*[=+\-@\t\r\n]/.test(texto)) texto = `'${texto}`;
  return `"${texto.replace(/"/g, '""')}"`;
}

/** Com BOM e ponto e vírgula, para o Excel em português abrir direito. */
export const montarCsv = (linhas: readonly (readonly Celula[])[]): string =>
  `﻿${linhas.map((l) => l.map(celula).join(";")).join("\r\n")}`;

export const nomeDeArquivo = (titulo: string): string =>
  `estallo-${normalizar(titulo).replace(/ /g, "-") || "dashboard"}.csv`;
