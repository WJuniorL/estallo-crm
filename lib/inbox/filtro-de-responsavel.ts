import { roleAtLeast } from "@/lib/auth/types";

/**
 * Filtrar a Inbox por OUTRA pessoa é de gerente para cima.
 *
 * `me` e `unassigned` seguem livres para todo papel (são as abas "Minhas" e a
 * fila); um id é livre só quando é o do próprio usuário. Qualquer outro id exige
 * manager+ (ou super-admin da plataforma). A RLS continua recortando o escopo de
 * leitura — esta regra só impede que agent/viewer use a consulta para varrer a
 * carteira dos colegas. Uma regra, usada pela lista e pelas contagens.
 */
export function podeFiltrarPorResponsavel(
  assignedTo: string | null | undefined,
  userId: string,
  role: string | null | undefined,
  platformAdmin = false,
): boolean {
  if (!assignedTo || assignedTo === "me" || assignedTo === "unassigned" || assignedTo === userId) {
    return true;
  }
  return platformAdmin || roleAtLeast(role, "manager");
}
