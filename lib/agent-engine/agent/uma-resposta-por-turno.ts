/**
 * UM TURNO, UMA RESPOSTA.
 *
 * ## O defeito (medido em produção, 2026-12-17 a 26)
 *
 * Em 26 de 826 turnos o cliente recebeu a mesma resposta duas ou três vezes, com
 * outras palavras: "Bom dia, Marcos! 😊" e, 3 s depois, "Bom dia, Marcos! Como posso
 * te ajudar?". Não são dois turnos: é o MESMO. O modelo chama `send_message`, recebe
 * "enviada", ganha mais uma etapa do laço e responde de novo. A trava de texto
 * idêntico não vê paráfrase, e o teto por turno (3) deixa passar.
 *
 * ## A régua
 *
 * Depois de um envio aceito, outro só sai em dois casos:
 *
 *  1. a primeira mensagem foi PROVISÓRIA ("vou confirmar e já te retorno") e uma
 *     ferramenta terminou depois dela: aí a segunda é a resposta de verdade, e
 *     barrá-la deixaria o cliente esperando para sempre;
 *  2. leva as fotos de um produto que ainda não foi enviado: cada chamada carrega
 *     um só `produto_codigo`, e o cliente pode ter pedido dois aparelhos.
 *
 * Comparar a semelhança dos textos foi recusado: "Vou confirmar se temos o 15 azul"
 * e "Temos o 15 azul" são quase iguais, e a segunda é justamente a que importa.
 *
 * Os envios do turno andam em fila. O SDK executa em paralelo as chamadas de uma
 * mesma etapa, e duas em voo passariam as duas antes de a primeira ser anotada.
 *
 * Bolhas (`split_messages`) não contam: são UMA chamada, partida pelo motor.
 */
import type { ToolSet } from 'ai';

const PROVISORIA = new RegExp(
  [
    // pt/es/en: "vou confirmar", "deixa eu ver", "voy a consultar", "let me check"
    String.raw`\b(vou|vamos|deixa eu|deixe me|voy a|dejame|let me|i ll|i will)( \w+){0,2} (confirmar|verificar|consultar|conferir|checar|procurar|buscar|pesquisar|olhar|ver|revisar|check|verify|confirm|look)\b`,
    String.raw`\bja (te|lhe) (retorno|respondo|aviso|digo|falo|passo)\b`,
    String.raw`\b(um|so um|un) (momento|momentinho|instante|minuto|minutinho)\b`,
  ].join('|'),
);

/** A mensagem só avisa que a resposta vem depois. */
export function mensagemProvisoria(texto: string): boolean {
  return PROVISORIA.test(
    texto
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, ' '),
  );
}

type Execute = (input: unknown, options: unknown) => unknown;

const deuCerto = (r: unknown): boolean =>
  typeof r === 'object' && r !== null && (r as { ok?: unknown }).ok === true;

/** Envolve as tools de UM turno: o estado vive neste closure e morre com ele. */
export function umaRespostaPorTurno(tools: ToolSet): ToolSet {
  let ultima: string | null = null;
  let ferramentaDepois = false;
  const produtosEnviados = new Set<string>();
  let fila: Promise<unknown> = Promise.resolve();

  const enviar = async (execute: Execute, input: unknown, options: unknown): Promise<unknown> => {
    const { body = '', produto_codigo = '' } = (input ?? {}) as {
      body?: string;
      produto_codigo?: string;
    };
    const produto = produto_codigo.trim();
    const outroProduto = produto !== '' && !produtosEnviados.has(produto);
    if (ultima !== null && !outroProduto && !(mensagemProvisoria(ultima) && ferramentaDepois)) {
      return {
        ok: false,
        error: {
          code: 'resposta_ja_enviada',
          message:
            'O cliente já recebeu a sua resposta deste turno; esta NÃO foi enviada. NÃO chame send_message de novo: ' +
            'termine as ações pendentes, se houver, e encerre o turno. O que faltou dizer fica para depois da resposta do cliente.',
        },
      };
    }
    // Zerado ANTES do envio, e não depois: uma consulta chamada na mesma etapa termina
    // enquanto o envio ainda espera a pausa humana, e conta como feita depois dele.
    const antes = ferramentaDepois;
    ferramentaDepois = false;
    const resultado = await execute(input, options);
    if (!deuCerto(resultado)) {
      ferramentaDepois ||= antes; // vetado: o modelo reescreve, com o mesmo direito de enviar
      return resultado;
    }
    ultima = body;
    if (produto !== '') produtosEnviados.add(produto);
    return {
      ...(resultado as object),
      proximo_passo:
        'O cliente já recebeu esta resposta. Não a repita nem a complete com outra mensagem: termine as ações pendentes, se houver, e encerre o turno.',
    };
  };

  return Object.fromEntries(
    Object.entries(tools).map(([nome, definicao]) => {
      const original = definicao.execute as Execute | undefined;
      if (original === undefined || nome === 'send_template') return [nome, definicao];
      const execute: Execute =
        nome === 'send_message'
          ? (input, options) => {
              const vez = fila.then(() => enviar(original, input, options));
              fila = vez.catch(() => undefined);
              return vez;
            }
          : async (input, options) => {
              const resultado = await original(input, options);
              ferramentaDepois = true;
              return resultado;
            };
      return [nome, { ...definicao, execute }];
    }),
  ) as ToolSet;
}
