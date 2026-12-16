/**
 * O que os ROTEIROS de atendimento coletaram de um contato, para a tela — a
 * ficha do contato e o painel da conversa (achado 1 da prova prática do #1130:
 * o dado ia para o banco e não aparecia em tela nenhuma).
 *
 * O valor vem de `contacts.custom_fields` (onde o roteiro grava) e o
 * rótulo e a ordem, da versão publicada do roteiro. Sem modelo: o resumo é
 * montado dos campos (decisão do titular, 23/09).
 */
import { checklistDoRoteiro, lerRoteiro, valoresDoChecklist } from "./roteiro";

export interface CampoDoRoteiro {
  key: string;
  label: string;
  /** `null` = o cliente ainda não respondeu (ou a pergunta foi encerrada). */
  valor: string | null;
}

export interface RoteiroDoContato {
  execucao_id: string;
  nome: string;
  status: string;
  iniciado_em: string;
  concluido_em: string | null;
  campos: CampoDoRoteiro[];
}

export interface LinhaDoRoteiro {
  id: string;
  status: string;
  started_at: string;
  completed_at: string | null;
  nome: string;
  definition: unknown;
}

/** Puro: as linhas do banco viram o que a tela mostra, na ordem das perguntas. */
export function montarRoteirosDoContato(
  linhas: readonly LinhaDoRoteiro[],
  customFields: unknown,
): RoteiroDoContato[] {
  const saida: RoteiroDoContato[] = [];
  for (const linha of linhas) {
    const roteiro = lerRoteiro(linha.definition);
    if (roteiro === null) continue;
    const checklist = checklistDoRoteiro(roteiro);
    const valores = valoresDoChecklist(checklist, customFields);
    saida.push({
      execucao_id: linha.id,
      nome: linha.nome,
      status: linha.status,
      iniciado_em: linha.started_at,
      concluido_em: linha.completed_at,
      campos: checklist.passos.flatMap((p) =>
        p.tipo === "pergunta" ? [{ key: p.key, label: p.label, valor: valores[p.key] ?? null }] : [],
      ),
    });
  }
  return saida;
}
