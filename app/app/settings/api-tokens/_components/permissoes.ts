import type { EscopoDePermissao } from "@/lib/api/escopos";

/**
 * O que uma chave de API pode fazer, agrupado por assunto. Só aparece aqui permissão que alguma
 * rota cobra de verdade (`lib/api/escopos.ts`): oferecer o que nada cobra faz a pessoa criar uma
 * chave que parece certa e responde 403.
 */
export const AREAS: readonly {
  titulo: string;
  ajuda?: string;
  permissoes: readonly { id: EscopoDePermissao; rotulo: string }[];
}[] = [
  { titulo: "Contatos", permissoes: [{ id: "contacts:read", rotulo: "Ler contatos" }] },
  { titulo: "Leads", permissoes: [{ id: "leads:write", rotulo: "Editar leads" }] },
  {
    titulo: "Mensagens",
    permissoes: [
      { id: "messages:write", rotulo: "Abrir conversas e enviar mensagens" },
      { id: "messages:on_behalf", rotulo: "Enviar em nome de um atendente" },
    ],
  },
  {
    titulo: "CRM completo e agentes de fora (MCP)",
    ajuda:
      "Para um assistente externo, como o Claude, operar o CRM. Também abre as rotas de contatos, leads e mensagens da API.",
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
];

/** Permissões que saíram da tela porque nenhuma rota as cobrava. Chaves antigas ainda as carregam. */
const SEM_EFEITO: readonly string[] = [
  "contacts:write",
  "leads:read",
  "messages:read",
  "audit:read",
];

/** O papel viaja junto dos escopos (`lib/mcp/auth.ts`); sem nenhum, vale atendente. */
export const NIVEIS: readonly {
  id: "" | "role:manager" | "role:admin";
  rotulo: string;
  ajuda: string;
}[] = [
  {
    id: "",
    rotulo: "Atendente",
    ajuda: "O padrão. Serve para ler contatos, editar leads e enviar mensagens.",
  },
  {
    id: "role:manager",
    rotulo: "Gerente",
    ajuda: "Também lista os agentes e, por agentes de fora, cria leads e atribui conversas.",
  },
  {
    id: "role:admin",
    rotulo: "Administrador",
    ajuda: "Também cria e configura agentes e opera a prospecção.",
  },
];

/** Combinação que a API recusaria: a tela avisa antes, em vez de entregar uma chave que não funciona. */
export function faltaNaChave(
  escopos: readonly EscopoDePermissao[],
  nivel: string,
  t: (s: string) => string,
): string | null {
  const tem = (id: EscopoDePermissao) => escopos.includes(id);
  if (escopos.length === 0) return t("Marque ao menos uma permissão.");
  if (tem("messages:on_behalf") && !tem("messages:write") && !tem("mcp:write")) {
    return t(
      "Para enviar em nome de um atendente, marque também “Abrir conversas e enviar mensagens”.",
    );
  }
  if ((tem("config:read") || tem("config:write")) && nivel !== "role:admin") {
    return t("A configuração do agente só funciona com o nível Administrador.");
  }
  return null;
}

/** "Contatos, Leads (leitura)": a linha da chave diz a área, não a lista de escopos. */
export function resumoDasPermissoes(escopos: readonly string[], t: (s: string) => string): string {
  const areas = AREAS.flatMap((area) => {
    const tem = area.permissoes.filter((p) => escopos.includes(p.id));
    if (tem.length === 0) return [];
    const soLe = tem.every((p) => p.id.endsWith(":read"));
    return [soLe ? `${t(area.titulo)} (${t("leitura")})` : t(area.titulo)];
  });
  const nivel = NIVEIS.findLast((n) => n.id && escopos.includes(n.id));
  if (areas.length === 0 && escopos.some((e) => SEM_EFEITO.includes(e))) {
    return t("Sem permissão válida na API. Crie outro token.");
  }
  return [...(nivel ? [t(nivel.rotulo)] : []), ...areas].join(" · ") || escopos.join(", ");
}
