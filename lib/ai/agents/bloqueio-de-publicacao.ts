/**
 * O QUE AINDA IMPEDE DE PUBLICAR O AGENTE — a régua do botão "Publicar".
 *
 * ─── Os defeitos que tiraram esta regra de dentro do componente ─────────────
 *
 * **Faltar número não é o mesmo que faltar configuração.** Antes, o editor
 * tratava "nenhum número de WhatsApp escolhido" como erro de formulário, então
 * ele bloqueava o SALVAR também — numa instalação fresca, onde não existe número
 * nenhum, o dono não conseguia guardar uma linha do prompt que acabou de
 * escrever. Escolher o número é requisito para ATENDER, não para rascunhar: o
 * bloqueio vive aqui, do lado da publicação, e o `channel_session_id` virou
 * anulável no rascunho (migration 0239).
 *
 * ─── Por que função pura, fora do componente ────────────────────────────────
 *
 * Porque é a regra que decide se o agente entra no ar, e dentro do `useMemo` ela
 * não tinha um único teste. As mensagens continuam na tela (são texto de UI, e
 * passam pelo tradutor); daqui sai o CÓDIGO do motivo, que é o que se pode
 * cobrar num teste sem depender de redação.
 */

export interface NumeroDaVersao {
  /**
   * O estado do canal, como vem de `channel_sessions.status`. `null` = nenhum
   * número escolhido ainda — rascunho legítimo, bloqueio só da publicação.
   */
  estado: string | null;
}

export interface EntradaDoBloqueio {
  /** Há rascunho VIGENTE para publicar (ver `versoes-da-tela.ts`). */
  temRascunhoVigente: boolean;
  /** O formulário passa nas próprias réguas de campo. */
  formularioValido: boolean;
  /** Há edição na tela que ainda não foi salva no rascunho. */
  alteracoesNaoSalvas: boolean;
  /** A instalação tem a chave de IA da plataforma? */
  iaConfigurada: boolean;
  numero: NumeroDaVersao;
}

export type MotivoDeBloqueio =
  | { codigo: "sem_rascunho" }
  | { codigo: "formulario_invalido" }
  | { codigo: "alteracoes_nao_salvas" }
  | { codigo: "ia_nao_configurada" }
  | { codigo: "sem_numero" }
  | { codigo: "numero_desconectado"; estado: string };

/**
 * O canal está de pé? O banco grava `WORKING` em maiúsculas (é o enum do provider do canal) e
 * parte do produto normaliza para minúsculas — as duas formas são o mesmo estado,
 * e exigir só uma delas reprovaria um número que está atendendo.
 */
function canalNoAr(estado: string): boolean {
  return estado.toUpperCase() === "WORKING";
}

/**
 * O primeiro motivo que impede a publicação, ou `null` quando nada impede.
 *
 * A ordem é a da tela, de fora para dentro: existe rascunho? ele é válido? está
 * salvo? tem cérebro (chave)? tem boca (número)? Devolver só o primeiro é
 * deliberado — a dica do botão é uma frase, e listar cinco pendências de uma vez
 * é o que faz ninguém ler nenhuma.
 */
export function bloqueioDePublicacao(e: EntradaDoBloqueio): MotivoDeBloqueio | null {
  if (!e.temRascunhoVigente) return { codigo: "sem_rascunho" };
  if (!e.formularioValido) return { codigo: "formulario_invalido" };
  if (e.alteracoesNaoSalvas) return { codigo: "alteracoes_nao_salvas" };

  if (!e.iaConfigurada) return { codigo: "ia_nao_configurada" };

  if (e.numero.estado === null) return { codigo: "sem_numero" };
  if (!canalNoAr(e.numero.estado)) {
    return { codigo: "numero_desconectado", estado: e.numero.estado };
  }

  return null;
}
