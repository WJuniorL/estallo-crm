"use server";

import { loadAuthUser } from "@/lib/auth/server";
import { logger } from "@/lib/logger";
import { createClient } from "@/lib/supabase/server";

/**
 * Marca, NA PESSOA (`user_metadata`, como o idioma), que o tour de boas-vindas já
 * foi visto ou pulado: ele não volta em outro navegador nem em outra empresa.
 * Falha só faz o tour reaparecer no próximo acesso, então não interrompe ninguém.
 */
export async function concluirTour(): Promise<void> {
  const user = await loadAuthUser();
  if (!user || user.support || user.tour_visto) return;
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({
    data: { tour_visto_em: new Date().toISOString() },
  });
  if (error) logger.warn("tour: não gravou que a pessoa já viu", { codigo: error.code ?? null });
}
