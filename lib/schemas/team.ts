/**
 * EPIC-09 Team & Permissions — Zod schemas for invite, accept, role change, and api token.
 *
 * Roles are stored as `text` with a check constraint (not enum) on
 * `user_organizations.role` per project doctrine — keep this list in sync
 * with the DB constraint when adding/removing roles.
 */
import { z } from "zod";

import { PREFIXO_DA_CHAVE_DE_EXECUCAO } from "@/lib/ai/runtime/prefixo-da-chave";
import { ESCOPOS_ACEITOS } from "@/lib/api/escopos";
import { interfaceSettingsSchema, interfaceTemDestino } from "@/lib/navigation/interface";

export const ROLES = ["viewer", "agent", "manager", "admin"] as const;
export type Role = (typeof ROLES)[number];

export const inviteMemberSchema = z.object({
  invitations: z
    .array(
      z
        .object({
          email: z.string().email(),
          role: z.enum(ROLES),
          interface_settings: interfaceSettingsSchema.optional(),
        })
        .refine((v) => !v.interface_settings || interfaceTemDestino(v.interface_settings, v.role), {
          message: "Selecione ao menos uma área permitida ao papel.",
          path: ["interface_settings"],
        }),
    )
    .min(1)
    .max(20),
});
export type InviteMemberInput = z.infer<typeof inviteMemberSchema>;

export const acceptInviteSchema = z.object({
  token: z.string().min(20),
});
export type AcceptInviteInput = z.infer<typeof acceptInviteSchema>;

export const changeRoleSchema = z.object({
  role: z.enum(ROLES),
});
export type ChangeRoleInput = z.infer<typeof changeRoleSchema>;

export const createApiTokenSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2)
    .max(100)
    // A listagem esconde as chaves com este prefixo: uma chave da empresa com ele nasceria invisível.
    .refine((nome) => !nome.startsWith(PREFIXO_DA_CHAVE_DE_EXECUCAO), {
      message: "Escolha outro nome: este início é reservado ao sistema.",
    }),
  scopes: z
    .array(z.enum(ESCOPOS_ACEITOS))
    .min(1)
    .max(ESCOPOS_ACEITOS.length)
    .refine((escopos) => escopos.some((escopo) => !escopo.startsWith("role:")), {
      message: "Marque ao menos uma permissão.",
    }),
  expires_in_days: z.coerce.number().int().min(1).max(365).optional(),
});
export type CreateApiTokenInput = z.infer<typeof createApiTokenSchema>;
