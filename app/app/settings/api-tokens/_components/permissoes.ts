/**
 * O que uma chave de API pode fazer, agrupado por assunto. Os `id` são os escopos que
 * as rotas cobram; esta tela é o único lugar que os concede, então escopo que falta
 * aqui é porta que ninguém consegue abrir.
 */
export interface Permissao {
  id: string;
  rotulo: string;
}

export const AREAS: readonly {
  titulo: string;
  ajuda?: string;
  permissoes: readonly Permissao[];
}[] = [
  {
    titulo: "Contatos",
    permissoes: [
      { id: "contacts:read", rotulo: "Ler contatos" },
      { id: "contacts:write", rotulo: "Criar e editar contatos" },
    ],
  },
  {
    titulo: "Leads",
    permissoes: [
      { id: "leads:read", rotulo: "Ler leads" },
      { id: "leads:write", rotulo: "Criar e editar leads" },
    ],
  },
  {
    titulo: "Mensagens",
    permissoes: [
      { id: "messages:read", rotulo: "Ler mensagens" },
      { id: "messages:write", rotulo: "Enviar mensagens" },
      { id: "messages:on_behalf", rotulo: "Enviar em nome de um atendente" },
    ],
  },
  {
    titulo: "Agentes de IA de fora (MCP)",
    ajuda:
      "Para um assistente externo, como o Claude, operar o CRM. Sem estas, nenhuma ferramenta funciona.",
    permissoes: [
      { id: "mcp:read", rotulo: "Ler o CRM" },
      { id: "mcp:write", rotulo: "Agir no CRM" },
    ],
  },
  {
    titulo: "Configuração do agente que atende",
    // Escopo PRÓPRIO, nunca `mcp:*`: chave já emitida não ganha este poder numa atualização.
    ajuda: "Exige o nível Administrador.",
    permissoes: [
      { id: "config:read", rotulo: "Ler a configuração" },
      {
        id: "config:write",
        rotulo: "Editar, testar, publicar, pausar, desligar e arquivar o agente",
      },
    ],
  },
  {
    titulo: "Auditoria",
    permissoes: [{ id: "audit:read", rotulo: "Ler o log de auditoria" }],
  },
];

/** O papel viaja junto dos escopos (`lib/mcp/auth.ts`); sem nenhum, vale atendente. */
export const NIVEIS: readonly { id: string; rotulo: string; ajuda: string }[] = [
  { id: "", rotulo: "Atendente", ajuda: "O padrão. Serve para ler e registrar." },
  {
    id: "role:manager",
    rotulo: "Gerente",
    ajuda: "Necessário para criar leads e atribuir conversas por agentes de IA.",
  },
  {
    id: "role:admin",
    rotulo: "Administrador",
    ajuda:
      "As permissões marcadas agem com poder de administrador, inclusive criar agentes e mexer na prospecção.",
  },
];

/** "Contatos, Leads (leitura)": a linha da chave diz a área, não a lista de escopos. */
export function resumoDasPermissoes(escopos: readonly string[], t: (s: string) => string): string {
  const areas = AREAS.flatMap((area) => {
    const tem = area.permissoes.filter((p) => escopos.includes(p.id));
    if (tem.length === 0) return [];
    const soLe = tem.every((p) => p.id.endsWith(":read"));
    return [soLe ? `${t(area.titulo)} (${t("leitura")})` : t(area.titulo)];
  });
  const nivel = NIVEIS.findLast((n) => n.id && escopos.includes(n.id));
  return [...(nivel ? [t(nivel.rotulo)] : []), ...areas].join(" · ") || escopos.join(", ");
}
