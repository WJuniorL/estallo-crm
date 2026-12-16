import { z } from "zod";

import { roteiroSchema } from "./schema";

export const criarRoteiroSchema = z.strictObject({
  name: z.string().trim().min(1).max(120),
});

export const alterarRoteiroSchema = z
  .strictObject({
    name: z.string().trim().min(1).max(120).optional(),
    draft: roteiroSchema.optional(),
    /** Só desliga ou religa o que já foi publicado; publicar é `/publish`. */
    status: z.enum(["active", "disabled"]).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: "nada para alterar" });
