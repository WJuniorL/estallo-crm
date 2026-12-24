/** As duas iniciais de quem usa o CRM; sem nome, o começo do e-mail. */
export function iniciaisDaPessoa(nome: string | null, email: string): string {
  if (nome?.trim())
    return nome
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0])
      .join("")
      .toUpperCase();
  return email.slice(0, 2).toUpperCase();
}
