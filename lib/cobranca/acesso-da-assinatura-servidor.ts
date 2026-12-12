import { cache } from "react";

import { createAdminClient } from "@/lib/supabase/admin";

import { consultarAcessoDaAssinatura } from "./acesso-da-assinatura-db";

/** Recebe a organização já resolvida pelo guard da sessão ou da credencial. */
export const lerAcessoDaAssinatura = cache((organizationId: string) =>
  consultarAcessoDaAssinatura(createAdminClient(), organizationId),
);
