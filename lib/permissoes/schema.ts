/** Formato salvo em `departments.permissions` e `user_organizations.permission_overrides`. Espelho: `fn_permissoes_validas`. */
import { z } from "zod";

import { COM_RESPONSAVEL, NIVEIS, RECURSOS, type Permissoes, type Recurso } from "@/lib/permissoes/efetiva";

const regra = (recurso: Recurso) =>
  z
    .object({
      visibilidade: z.enum(COM_RESPONSAVEL.includes(recurso) ? NIVEIS : (["nenhum", "todos"] as const)),
      excluir: z.boolean(),
      exportar: z.boolean(),
    })
    .partial()
    .strict();

// Minúsculas: o banco compara o uuid como texto.
const ids = z.array(z.string().uuid().toLowerCase()).max(500);

export const permissoesSchema = z
  .object({
    recursos: z
      .object(Object.fromEntries(RECURSOS.map((r) => [r, regra(r)])) as Record<Recurso, ReturnType<typeof regra>>)
      .partial()
      .strict(),
    canais: ids,
    funis: ids,
  })
  .partial()
  .strict();

/** Lê o jsonb do banco. O CHECK já garante o formato; linha fora dele é erro, nunca "sem restrição". */
export function lerPermissoes(valor: unknown): Permissoes | null {
  return valor === null || valor === undefined ? null : (permissoesSchema.parse(valor) as Permissoes);
}
