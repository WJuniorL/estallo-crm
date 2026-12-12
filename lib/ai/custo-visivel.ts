/**
 * O custo do provedor de IA, em dinheiro, é da PLATAFORMA. A organização vê o
 * consumo em Otis Coins. Quem decide é o servidor: a rota não manda o campo, e a
 * tela só desenha o que recebeu.
 */
export function veCustoDeIa(user: { is_platform_admin?: boolean }): boolean {
  return user.is_platform_admin === true;
}

/** O objeto sem as chaves de dinheiro, para quem não é da plataforma. */
export function semCusto<T extends object>(objeto: T, user: { is_platform_admin?: boolean }, chaves: readonly string[]): T {
  if (veCustoDeIa(user)) return objeto;
  return Object.fromEntries(Object.entries(objeto).filter(([k]) => !chaves.includes(k))) as T;
}
