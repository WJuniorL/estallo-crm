/** Item de envio (texto ou anexo) das ações de mensagem das Regras. Veio do motor Follow-up, removido. */
import { z } from "zod";

/** Tipos de anexo que um bloco de mensagens envia — os mesmos do envio da caixa de entrada. */
export const TIPOS_DE_ANEXO = ['image', 'video', 'audio', 'document'] as const;
export type TipoDeAnexo = (typeof TIPOS_DE_ANEXO)[number];

/**
 * Teto de LEITURA de um grafo já salvo. O de envio (16 MB) é cobrado no upload e no envio;
 * apertar aqui faria um fluxo antigo com anexo grande deixar de abrir inteiro.
 */
const TAMANHO_MAXIMO_DO_ANEXO = 50 * 1024 * 1024;

/**
 * Um envio dentro do bloco de mensagens: um texto OU um anexo. O anexo guarda o CAMINHO do arquivo
 * (o upload da tela devolve `{org}/flow-assets/{uuid}/{arquivo}`), nunca URL nem bytes — quem copia
 * para a pasta da conversa e assina a URL curta é o envio, como em toda mídia.
 */
export const itemDeEnvioSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('text'),
    body: z.string().min(1, 'Escreva o texto ou remova este envio.').max(4000),
  }),
  z.strictObject({
    kind: z.enum(TIPOS_DE_ANEXO),
    path: z.string().min(1).max(400),
    mime: z.string().min(1).max(120),
    filename: z.string().min(1).max(200),
    size_bytes: z.number().int().positive().max(TAMANHO_MAXIMO_DO_ANEXO),
    /** Legenda (imagem, vídeo, documento). Áudio não tem legenda no WhatsApp. */
    caption: z.string().max(1024).optional(),
  }),
]);
export type ItemDeEnvio = z.infer<typeof itemDeEnvioSchema>;

/** Quantos envios cabem num bloco: acima disso é outro fluxo, e o canal estranha rajada. */
export const MAX_ITENS_DO_ENVIO = 10;
