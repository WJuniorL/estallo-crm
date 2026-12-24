import { baseDoStorage, caminhoBateComPrefixo, urlPublicaDoLogo } from "@/lib/branding/logo";

/**
 * A foto de quem usa o CRM, enviada em Configurações › Perfil.
 *
 * Mora no bucket público de imagens (`brand-logos`) e o CAMINHO fica no cadastro da
 * pessoa, em `foto_path`. Chave própria, e não `avatar_url`: quem entra pelo Google
 * tem o `avatar_url` reescrito a cada login, e a foto escolhida aqui se perderia.
 */
export const CHAVE_DA_FOTO = "foto_path";

export const prefixoDaFoto = (userId: string): string => `avatares/${userId}/`;

/** A URL a mostrar, ou `null` para cair nas iniciais. `foto_path: ""` é "tirei a foto". */
export function fotoDoUsuario(
  userId: string,
  meta: Record<string, unknown> | null | undefined,
): string | null {
  const caminho = meta?.[CHAVE_DA_FOTO];
  if (typeof caminho === "string") {
    const base = baseDoStorage();
    return base && caminhoBateComPrefixo(caminho, prefixoDaFoto(userId))
      ? urlPublicaDoLogo(caminho, base)
      : null;
  }
  const doLogin = meta?.avatar_url;
  return typeof doLogin === "string" && /^https?:\/\//i.test(doLogin) ? doLogin : null;
}
