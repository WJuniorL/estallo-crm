import { z } from "zod";

import { agentCreateSchema } from "@/lib/ai/guardrails-schema";
import { createAutomationRuleSchema } from "@/lib/schemas/webhooks";

const funil = z.strictObject({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(280).nullable(),
});

export const propostaDoOtisSchema = z.discriminatedUnion("acao", [
  z.object({ acao: z.literal("criar_funil"), dados: funil }),
  z.object({ acao: z.literal("criar_agente"), dados: agentCreateSchema }),
  z.object({ acao: z.literal("criar_automacao"), dados: createAutomationRuleSchema }),
  z.object({
    acao: z.literal("editar_automacao"),
    dados: z.object({ id: z.string().uuid(), name: z.string(), regra: createAutomationRuleSchema }),
  }),
]);

export type PropostaDoOtis = z.infer<typeof propostaDoOtisSchema>;
