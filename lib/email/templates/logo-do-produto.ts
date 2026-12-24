import { env } from "@/lib/env";
import type { LogoDoEmail } from "./base";

/**
 * O logo da Estallo servido por esta instalação, em URL absoluta: o e-mail é
 * aberto fora do app. Sem endereço público `https`, devolve null e o e-mail sai
 * com o nome escrito — imagem que não carrega é pior que ausência.
 */
export function logoDoProduto(): LogoDoEmail | null {
  const base = (env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/+$/, "");
  if (!base.startsWith("https://")) return null;
  return { claro: `${base}/assets/logo-colorida.png`, escuro: `${base}/assets/logo-reversa.png` };
}
