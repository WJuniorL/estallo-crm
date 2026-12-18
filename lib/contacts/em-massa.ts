import { z } from "zod";

import { listContactsHandler } from "@/app/api/v1/contacts/_handler";
import { MODOS_DE_ETIQUETA } from "@/lib/inbox/marcador-da-conversa";
import { nomeDoContato } from "@/lib/contacts/rotulo-do-contato";
import type { Contact } from "@/lib/types/contacts";

/**
 * Ações e exportação em massa na tela de Contatos.
 *
 * O alvo é OU a lista de ids marcada na tela, OU o filtro atual ("todos deste
 * filtro"). O filtro é resolvido pelo próprio `listContactsHandler`, paginando:
 * a mesma busca, as mesmas etiquetas e a mesma régua de pessoais e mesclados
 * da lista que a pessoa está vendo — nunca uma segunda cópia da consulta.
 */
export const TETO_EM_MASSA = 5000;

export const filtroDaListaSchema = z
  .object({
    search: z.string().max(200).optional(),
    tag: z.array(z.string().max(60)).max(20).optional(),
    modo: z.enum(MODOS_DE_ETIQUETA).optional(),
    source: z.union([z.string().max(60), z.array(z.string().max(60)).max(20)]).optional(),
    ganho_dias_min: z.number().int().min(0).max(36500).optional(),
    ganho_dias_max: z.number().int().min(0).max(36500).optional(),
    campo: z.array(z.string().max(300)).max(10).optional(),
    pessoais: z.boolean().optional(),
  })
  .strict();
export type FiltroDaLista = z.infer<typeof filtroDaListaSchema>;

export const alvoSchema = z.union([
  z.object({ ids: z.array(z.string().uuid()).min(1).max(TETO_EM_MASSA) }).strict(),
  z.object({ filtro: filtroDaListaSchema }).strict(),
]);
export type Alvo = z.infer<typeof alvoSchema>;

type Supa = Parameters<typeof listContactsHandler>[0];
type Ctx = Parameters<typeof listContactsHandler>[1];

/** Os contatos do filtro, até `TETO_EM_MASSA`. `truncado` diz se havia mais. */
export async function contatosDoFiltro(
  supabase: Supa,
  ctx: Ctx,
  filtro: FiltroDaLista,
): Promise<{ contatos: Contact[]; truncado: boolean }> {
  const contatos: Contact[] = [];
  let cursor: string | undefined;
  for (;;) {
    const pagina = await listContactsHandler(supabase, ctx, {
      ...filtro,
      limit: 100,
      order_by: "created_at",
      order_dir: "asc",
      ...(cursor ? { cursor } : {}),
    });
    contatos.push(...pagina.contacts);
    if (contatos.length >= TETO_EM_MASSA) {
      return { contatos: contatos.slice(0, TETO_EM_MASSA), truncado: pagina.has_more || contatos.length > TETO_EM_MASSA };
    }
    if (!pagina.has_more || !pagina.cursor) return { contatos, truncado: false };
    cursor = pagina.cursor;
  }
}

const COLUNAS: Array<[string, (c: Contact) => string]> = [
  ["nome", (c) => nomeDoContato(c) ?? ""],
  ["telefone", (c) => c.phone_number ?? ""],
  ["email", (c) => c.email ?? ""],
  ["tags", (c) => c.tags.join(";")],
  ["data_de_nascimento", (c) => c.birthdate ?? ""],
  ["origem", (c) => c.source ?? ""],
  ["criado_em", (c) => c.created_at],
  ["ultima_atividade", (c) => c.last_activity_at ?? ""],
  ["id", (c) => c.id],
];

/** Uma célula de CSV: aspas quando preciso e apóstrofo contra fórmula de planilha. */
export function celulaDeCsv(bruto: string): string {
  const v = /^(?:[=@\t\r]|[+-](?!\d))/.test(bruto) ? `'${bruto}` : bruto;
  return /[",\n\r;]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

/**
 * CSV com separador `,`, aspas quando preciso e BOM (o Excel em português abre
 * acentuado). Célula que começa com `=` ou `@` (ou `+`/`-` sem dígito depois)
 * ganha um apóstrofo: um nome "=HYPERLINK(...)" não pode virar fórmula na
 * planilha de quem exporta. O telefone "+5577…" passa intacto.
 */
export function csvDosContatos(contatos: readonly Contact[]): string {
  const celula = celulaDeCsv;
  const linhas = [COLUNAS.map(([nome]) => nome).join(",")];
  for (const c of contatos) linhas.push(COLUNAS.map(([, ler]) => celula(ler(c))).join(","));
  return "﻿" + linhas.join("\r\n") + "\r\n";
}
