/**
 * O CATÁLOGO DA API PÚBLICA: o que `/developer/documentation` mostra.
 *
 * Só entra aqui rota que aceita `Authorization: Bearer dsk_…` e que o proxy deixa passar.
 * `lib/api/catalogo-da-api.test.ts` lê o código das rotas e reprova quando os dois lados divergem:
 * rota nova sem documentação, método, escopo ou nível diferente do que o código cobra.
 *
 * Os textos passam por `t()` na página; o mesmo teste cobra espanhol e inglês de cada um.
 */
import type { EscopoDePermissao } from "@/lib/api/escopos";

export const URL_DA_API = "https://crm.estallo.com.br";

export type Metodo = "GET" | "POST" | "PATCH" | "DELETE";
export type Nivel = "viewer" | "agent" | "manager" | "admin";

export interface Parametro {
  nome: string;
  local: "caminho" | "query" | "cabeçalho" | "corpo";
  tipo: string;
  obrigatorio?: boolean;
  descricao: string;
}

export interface Endpoint {
  id: string;
  metodo: Metodo;
  caminho: string;
  titulo: string;
  descricao: string;
  /** Basta UM deles. */
  escopos: readonly EscopoDePermissao[];
  /** Nível mínimo da chave. */
  nivel: Nivel;
  parametros: readonly Parametro[];
  /** Corpo JSON do exemplo. Ausente em leitura e no envio de arquivo. */
  corpo?: Record<string, unknown>;
  /** Arquivo de exemplo, quando o corpo é `multipart/form-data`. */
  arquivo?: string;
  /** Querystring do exemplo, sem `?`. */
  consulta?: string;
  resposta: { status: 200 | 201; corpo: unknown };
  erros: readonly { status: number; codigo: string; quando: string }[];
}

const ID_CONTATO = "5b0c7f0e-3a8e-4a53-9f0a-0c7a4d1e2b11";
const ID_CONVERSA = "9f6f0f0a-52b1-4a86-8a51-3f2f6a1f7c20";
const ID_CANAL = "1d6b7d0e-7f43-4c0e-9f5a-6a2b1c3d4e5f";
const ID_AGENTE = "c2a4e6f8-1b3d-4f5a-8c7e-9d0b1a2c3e4f";
const ID_VERSAO = "7e8f9a0b-1c2d-4e3f-a5b6-c7d8e9f0a1b2";
const ID_LEAD = "3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f";
const ID_FUNIL = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";
const ID_ETAPA = "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e";
const ID_CAMPANHA = "d4e5f6a7-b8c9-4d0e-9f1a-2b3c4d5e6f7a";
const ID_ORGANIZACAO = "e5f6a7b8-c9d0-4e1f-8a2b-3c4d5e6f7a8b";
export const CHAVE_DE_IDEMPOTENCIA = "0f8fad5b-d9cb-469f-a165-70867728950e";

const id = (nome: string, descricao: string): Parametro => ({
  nome,
  local: "caminho",
  tipo: "uuid",
  obrigatorio: true,
  descricao,
});
const idempotencia: Parametro = {
  nome: "Idempotency-Key",
  local: "cabeçalho",
  tipo: "uuid",
  descricao:
    "Opcional. Repetir a chamada com a mesma chave e o mesmo corpo em até 24 horas devolve a primeira resposta, sem repetir a ação.",
};
const NAO_ENCONTRADO = (quando: string) => ({ status: 404, codigo: "not_found", quando });
const CORPO_INVALIDO = {
  status: 422,
  codigo: "validation_failed",
  quando: "Algum campo falta ou é inválido. Veja error.details.",
};
const CORPO_INVALIDO_MENSAGENS = {
  status: 422,
  codigo: "validation_error",
  quando: "Algum campo falta ou é inválido. Veja error.details.",
};
const LIMITE_DO_PLANO = {
  status: 409,
  codigo: "plan_limit_reached",
  quando: "O valor pedido passa do limite do plano da empresa.",
};
const NOME_REPETIDO = {
  status: 409,
  codigo: "conflict",
  quando: "Já existe um agente com este nome.",
};
const CHAVE_REPETIDA = [
  {
    status: 409,
    codigo: "idempotency_conflict",
    quando: "A mesma Idempotency-Key já foi usada com outro conteúdo.",
  },
  {
    status: 409,
    codigo: "idempotency_in_progress",
    quando:
      "A primeira chamada com esta chave ainda está em andamento. Tente de novo em instantes.",
  },
];

const AGENTE = {
  id: ID_AGENTE,
  name: "Atendente do site",
  description: null,
  kind: "mcp_agent",
  is_active: true,
  priority: 0,
  operation_mode: "automatic",
  paused_at: null,
  published_version_id: ID_VERSAO,
  archived_at: null,
  created_at: "2026-12-01T12:00:00.000Z",
  updated_at: "2026-12-10T09:30:00.000Z",
};
const VERSAO = {
  id: ID_VERSAO,
  agent_id: ID_AGENTE,
  version_number: 3,
  status: "draft",
  system_prompt: "Você atende os clientes da loja com clareza e cordialidade.",
  tool_ids: [],
  channel_session_id: null,
  max_steps: 10,
  history_message_window: 20,
  handoff_keywords: ["falar com humano"],
  published_at: null,
  created_at: "2026-12-10T09:30:00.000Z",
};

const camposDaVersao: readonly Parametro[] = [
  {
    nome: "system_prompt",
    local: "corpo",
    tipo: "string (10 a 20000)",
    obrigatorio: true,
    descricao: "Instruções que o agente segue.",
  },
  {
    nome: "channel_session_id",
    local: "corpo",
    tipo: "uuid | null",
    obrigatorio: true,
    descricao:
      "Número por onde o agente atende. Use null enquanto não escolher; publicar exige um número.",
  },
  {
    nome: "tool_ids",
    local: "corpo",
    tipo: "string[]",
    descricao: "Ferramentas que o agente pode usar.",
  },
  {
    nome: "max_steps",
    local: "corpo",
    tipo: "integer (1 a 25)",
    descricao: "Máximo de passos por resposta. Padrão: 10.",
  },
  {
    nome: "history_message_window",
    local: "corpo",
    tipo: "integer (0 a 200)",
    descricao: "Quantas mensagens anteriores o agente lê. Padrão: 20.",
  },
  {
    nome: "handoff_keywords",
    local: "corpo",
    tipo: "string[]",
    descricao: "Frases do cliente que passam a conversa para uma pessoa.",
  },
  {
    nome: "pipeline_ids",
    local: "corpo",
    tipo: "uuid[]",
    descricao: "Funis em que o agente pode escrever. Vazio: nenhum.",
  },
  {
    nome: "knowledge_source_ids",
    local: "corpo",
    tipo: "uuid[]",
    descricao: "Materiais que o agente consulta. Vazio: nenhum.",
  },
];

export const GRUPOS: readonly {
  id: string;
  titulo: string;
  descricao: string;
  endpoints: readonly Endpoint[];
}[] = [
  {
    id: "contatos",
    titulo: "Contatos",
    descricao: "Consulta dos contatos da empresa.",
    endpoints: [
      {
        id: "listar-contatos",
        metodo: "GET",
        caminho: "/api/v1/contacts",
        titulo: "Listar contatos",
        descricao: "Devolve os contatos em páginas, com busca, filtros e ordenação.",
        escopos: ["mcp:read", "contacts:read"],
        nivel: "viewer",
        parametros: [
          {
            nome: "search",
            local: "query",
            tipo: "string",
            descricao:
              "Busca por nome, e-mail, telefone ou CPF. Mínimo de 2 caracteres; abaixo disso a lista vem vazia.",
          },
          {
            nome: "tag",
            local: "query",
            tipo: "string",
            descricao: "Filtra por etiqueta. Repita o parâmetro para usar várias (até 20).",
          },
          {
            nome: "modo",
            local: "query",
            tipo: "e | ou",
            descricao: "Com várias etiquetas: e exige todas, ou aceita qualquer uma. Padrão: e.",
          },
          {
            nome: "source",
            local: "query",
            tipo: "string",
            descricao: "Filtra pela origem do contato. Pode repetir.",
          },
          {
            nome: "campo",
            local: "query",
            tipo: "chave:eq|contem:valor",
            descricao: "Filtra por campo personalizado. Pode repetir (até 10).",
          },
          {
            nome: "ganho_dias_min",
            local: "query",
            tipo: "integer",
            descricao: "Último ganho há pelo menos este número de dias.",
          },
          {
            nome: "ganho_dias_max",
            local: "query",
            tipo: "integer",
            descricao: "Último ganho há no máximo este número de dias.",
          },
          {
            nome: "pessoais",
            local: "query",
            tipo: "true | false",
            descricao:
              "true lista só os contatos marcados como pessoais. Por padrão eles ficam de fora.",
          },
          {
            nome: "order_by",
            local: "query",
            tipo: "string",
            descricao:
              "last_activity_at (padrão), created_at, display_name, email, phone_number, won_total_cents, won_avg_cents ou last_won_at.",
          },
          {
            nome: "order_dir",
            local: "query",
            tipo: "asc | desc",
            descricao: "Sentido da ordenação. Padrão: desc.",
          },
          {
            nome: "limit",
            local: "query",
            tipo: "integer (1 a 100)",
            descricao: "Itens por página. Padrão: 50.",
          },
          {
            nome: "cursor",
            local: "query",
            tipo: "string",
            descricao: "Valor de meta.cursor da página anterior.",
          },
        ],
        consulta: "search=maria&limit=20",
        resposta: {
          status: 200,
          corpo: {
            data: [
              {
                id: ID_CONTATO,
                name: "Maria Souza",
                display_name: "Maria",
                email: "maria@exemplo.com.br",
                phone_number: "+5511999990000",
                tags: ["vip"],
                source: "manual",
                custom_fields: { cidade: "Campinas" },
                is_blocked: false,
                won_total_cents: 125000,
                last_won_at: "2026-11-20T15:00:00.000Z",
                created_at: "2026-10-02T13:20:00.000Z",
                last_activity_at: "2026-12-18T18:05:00.000Z",
              },
            ],
            meta: { cursor: "eyJzb3J0IjoiMjAyNi0xMi0xOCIsImlkIjoi…", has_more: true },
          },
        },
        erros: [
          {
            status: 400,
            codigo: "invalid_cursor",
            quando: "O cursor não é válido ou veio de outra ordenação.",
          },
          {
            status: 422,
            codigo: "validation_failed",
            quando: "Algum parâmetro da consulta é inválido.",
          },
        ],
      },
    ],
  },
  {
    id: "leads",
    titulo: "Leads",
    descricao: "Atualização dos negócios que já estão no funil.",
    endpoints: [
      {
        id: "atualizar-lead",
        metodo: "PATCH",
        caminho: "/api/v1/leads/{id}",
        titulo: "Atualizar lead",
        descricao: "Altera só os campos enviados. Não move o lead de etapa.",
        escopos: ["mcp:write", "leads:write"],
        nivel: "agent",
        parametros: [
          id("id", "Identificador do lead."),
          {
            nome: "title",
            local: "corpo",
            tipo: "string (2 a 200)",
            descricao: "Nome do negócio.",
          },
          {
            nome: "description",
            local: "corpo",
            tipo: "string | null",
            descricao: "Descrição, até 2000 caracteres.",
          },
          {
            nome: "value_cents",
            local: "corpo",
            tipo: "integer | null",
            descricao: "Valor em centavos.",
          },
          {
            nome: "currency",
            local: "corpo",
            tipo: "string",
            descricao: "Moeda com 3 letras, como BRL.",
          },
          {
            nome: "contact_id",
            local: "corpo",
            tipo: "uuid | null",
            descricao: "Contato vinculado, da mesma empresa.",
          },
          {
            nome: "owner_user_id",
            local: "corpo",
            tipo: "uuid | null",
            descricao: "Atendente responsável. Não envie junto com owner_agent_id.",
          },
          {
            nome: "owner_agent_id",
            local: "corpo",
            tipo: "uuid | null",
            descricao: "Agente de IA responsável. Não envie junto com owner_user_id.",
          },
          {
            nome: "expected_close_date",
            local: "corpo",
            tipo: "YYYY-MM-DD | null",
            descricao: "Previsão de fechamento.",
          },
          {
            nome: "tags",
            local: "corpo",
            tipo: "string[]",
            descricao: "Substitui todas as etiquetas do lead. Até 200.",
          },
          {
            nome: "custom_fields",
            local: "corpo",
            tipo: "object",
            descricao: "Campos personalizados do funil. Até 32 KB.",
          },
        ],
        corpo: { value_cents: 250000, tags: ["orçamento enviado"] },
        resposta: {
          status: 200,
          corpo: {
            data: {
              id: ID_LEAD,
              title: "Plano anual",
              status: "open",
              pipeline_id: ID_FUNIL,
              stage_id: ID_ETAPA,
              contact_id: ID_CONTATO,
              value_cents: 250000,
              currency: "BRL",
              tags: ["orçamento enviado"],
              custom_fields: {},
              updated_at: "2026-12-20T14:00:00.000Z",
            },
          },
        },
        erros: [NAO_ENCONTRADO("O lead não existe nesta empresa."), CORPO_INVALIDO_MENSAGENS],
      },
    ],
  },
  {
    id: "mensagens",
    titulo: "Conversas e mensagens",
    descricao:
      "O caminho para falar com alguém: abra a conversa, envie o arquivo se houver um e mande a mensagem.",
    endpoints: [
      {
        id: "abrir-conversa",
        metodo: "POST",
        caminho: "/api/v1/conversations/open-with-contact",
        titulo: "Abrir conversa",
        descricao:
          "Encontra ou cria o contato e devolve a conversa dele. Não envia mensagem. Informe contact_id ou phone_number.",
        escopos: ["mcp:write", "messages:write"],
        nivel: "agent",
        parametros: [
          {
            nome: "phone_number",
            local: "corpo",
            tipo: "string (8 a 32)",
            descricao: "Telefone com código do país. Cria o contato se ele não existir.",
          },
          { nome: "contact_id", local: "corpo", tipo: "uuid", descricao: "Contato já cadastrado." },
          {
            nome: "name",
            local: "corpo",
            tipo: "string",
            descricao: "Nome usado ao criar o contato.",
          },
          {
            nome: "channel_session_id",
            local: "corpo",
            tipo: "uuid",
            descricao:
              "Número por onde a conversa envia. Sem ele, usamos um número conectado da empresa.",
          },
        ],
        corpo: { phone_number: "+5511999990000", name: "Maria Souza" },
        resposta: {
          status: 200,
          corpo: { data: { conversation_id: ID_CONVERSA, contact_id: ID_CONTATO } },
        },
        erros: [
          { status: 403, codigo: "forbidden", quando: "O contato está marcado como pessoal." },
          NAO_ENCONTRADO("O contato ou o número de envio não existe nesta empresa."),
          CORPO_INVALIDO_MENSAGENS,
        ],
      },
      {
        id: "enviar-mensagem",
        metodo: "POST",
        caminho: "/api/v1/messages",
        titulo: "Enviar mensagem",
        descricao:
          "Envia uma mensagem na conversa. A resposta confirma que a mensagem foi aceita; acompanhe a entrega pelo campo status.",
        escopos: ["mcp:write", "messages:write"],
        nivel: "agent",
        parametros: [
          idempotencia,
          {
            nome: "conversation_id",
            local: "corpo",
            tipo: "uuid",
            obrigatorio: true,
            descricao: "Conversa de destino.",
          },
          {
            nome: "type",
            local: "corpo",
            tipo: "text | image | video | audio | document | contact | template",
            descricao: "Tipo da mensagem. Sem este campo, vale text.",
          },
          {
            nome: "body",
            local: "corpo",
            tipo: "string (1 a 4096)",
            descricao: "Texto da mensagem ou legenda do arquivo.",
          },
          {
            nome: "media_storage_path",
            local: "corpo",
            tipo: "string",
            descricao: "Caminho devolvido por Enviar arquivo, para mensagem com mídia.",
          },
          {
            nome: "media_url",
            local: "corpo",
            tipo: "url",
            descricao: "Endereço público do arquivo, se você não usar Enviar arquivo.",
          },
          {
            nome: "media_mime",
            local: "corpo",
            tipo: "string",
            descricao: "Tipo do arquivo, como image/jpeg.",
          },
          {
            nome: "template_name",
            local: "corpo",
            tipo: "string",
            descricao: "Só com type template: nome do modelo aprovado.",
          },
          {
            nome: "template_language",
            local: "corpo",
            tipo: "string",
            descricao: "Só com type template: idioma do modelo, como pt_BR.",
          },
          {
            nome: "template_values",
            local: "corpo",
            tipo: "object",
            descricao: "Só com type template: valor de cada variável do modelo.",
          },
          {
            nome: "reply_to_message_id",
            local: "corpo",
            tipo: "uuid",
            descricao: "Mensagem da mesma conversa que esta responde.",
          },
          {
            nome: "on_behalf_of_user_id",
            local: "corpo",
            tipo: "uuid",
            descricao:
              "Atendente em nome de quem a mensagem sai. Exige também a permissão messages:on_behalf.",
          },
        ],
        corpo: { conversation_id: ID_CONVERSA, body: "Olá, Maria! Seu pedido saiu para entrega." },
        resposta: {
          status: 201,
          corpo: {
            data: {
              id: "4e5f6a7b-8c9d-4e0f-9a1b-2c3d4e5f6a7b",
              conversation_id: ID_CONVERSA,
              contact_id: ID_CONTATO,
              channel_session_id: ID_CANAL,
              type: "text",
              direction: "outbound",
              status: "sent",
              body: "Olá, Maria! Seu pedido saiu para entrega.",
              error_code: null,
              error_message: null,
              sent_at: "2026-12-20T14:00:01.000Z",
              created_at: "2026-12-20T14:00:00.000Z",
            },
          },
        },
        erros: [
          { status: 400, codigo: "validation_error", quando: "A Idempotency-Key não é um UUID." },
          {
            status: 403,
            codigo: "forbidden",
            quando:
              "O contato bloqueou o recebimento, é pessoal, ou falta a permissão messages:on_behalf.",
          },
          NAO_ENCONTRADO("A conversa não existe nesta empresa."),
          ...CHAVE_REPETIDA,
          {
            status: 422,
            codigo: "janela_fechada",
            quando:
              "O canal oficial exige um modelo aprovado: passaram 24 horas da última mensagem do cliente.",
          },
          CORPO_INVALIDO_MENSAGENS,
        ],
      },
      {
        id: "enviar-arquivo",
        metodo: "POST",
        caminho: "/api/v1/conversations/{id}/media",
        titulo: "Enviar arquivo",
        descricao:
          "Guarda o arquivo para usar em Enviar mensagem. Sozinho, não envia nada ao cliente. Limite: 16 MB.",
        escopos: ["mcp:write", "messages:write"],
        nivel: "agent",
        parametros: [
          id("id", "Conversa que vai receber o arquivo."),
          {
            nome: "file",
            local: "corpo",
            tipo: "multipart/form-data",
            obrigatorio: true,
            descricao: "Imagem, vídeo, áudio, PDF, Word, Excel, PowerPoint, TXT, CSV ou ZIP.",
          },
        ],
        arquivo: "catalogo.pdf",
        resposta: {
          status: 200,
          corpo: {
            data: {
              storage_path: `${ID_ORGANIZACAO}/${ID_CONVERSA}/out-6f7a8b9c.pdf`,
              media_mime: "application/pdf",
              media_size_bytes: 48213,
              kind: "document",
            },
          },
        },
        erros: [
          NAO_ENCONTRADO("A conversa não existe nesta empresa."),
          { status: 413, codigo: "payload_too_large", quando: "O arquivo passa de 16 MB." },
          {
            status: 415,
            codigo: "unsupported_media_type",
            quando: "O tipo do arquivo não é aceito.",
          },
          {
            status: 422,
            codigo: "validation_failed",
            quando: "Falta o campo file ou o arquivo está vazio.",
          },
        ],
      },
      {
        id: "criar-rascunho",
        metodo: "POST",
        caminho: "/api/v1/conversations/{id}/drafts",
        titulo: "Sugerir rascunho",
        descricao:
          "Deixa um texto pronto na conversa e devolve o endereço dele no CRM. Nada é enviado até um atendente revisar e clicar em enviar.",
        escopos: ["mcp:write", "messages:write"],
        nivel: "agent",
        parametros: [
          id("id", "Conversa que recebe o rascunho."),
          idempotencia,
          {
            nome: "texto",
            local: "corpo",
            tipo: "string (1 a 4096)",
            obrigatorio: true,
            descricao: "Texto sugerido.",
          },
          {
            nome: "origem",
            local: "corpo",
            tipo: "string (1 a 64)",
            descricao: "Nome do sistema que sugeriu, mostrado ao atendente. Padrão: integracao.",
          },
          {
            nome: "expira_em_horas",
            local: "corpo",
            tipo: "integer (1 a 720)",
            descricao: "Validade do rascunho. Padrão: 24.",
          },
        ],
        corpo: { texto: "Oi, Maria! Sua fatura vence amanhã.", origem: "ERP" },
        resposta: {
          status: 201,
          corpo: {
            data: {
              draft_id: "8b9c0d1e-2f3a-4b5c-8d6e-7f8a9b0c1d2e",
              url: `/app/inbox?id=${ID_CONVERSA}&rascunho=8b9c0d1e-2f3a-4b5c-8d6e-7f8a9b0c1d2e`,
            },
          },
        },
        erros: [
          { status: 400, codigo: "validation_error", quando: "A Idempotency-Key não é um UUID." },
          NAO_ENCONTRADO("A conversa não existe nesta empresa."),
          ...CHAVE_REPETIDA,
          CORPO_INVALIDO_MENSAGENS,
        ],
      },
    ],
  },
  {
    id: "agentes",
    titulo: "Agentes de IA",
    descricao:
      "Configuração dos agentes que atendem. Cada mudança vira um rascunho de versão, que só passa a valer depois de publicada.",
    endpoints: [
      {
        id: "listar-agentes",
        metodo: "GET",
        caminho: "/api/v1/ai/agents",
        titulo: "Listar agentes",
        descricao: "Devolve os agentes da empresa, do mais novo para o mais antigo. Sem paginação.",
        escopos: ["mcp:read"],
        nivel: "manager",
        parametros: [
          {
            nome: "include_archived",
            local: "query",
            tipo: "true | false",
            descricao: "true inclui os agentes arquivados.",
          },
        ],
        resposta: { status: 200, corpo: { data: [AGENTE] } },
        erros: [],
      },
      {
        id: "criar-agente",
        metodo: "POST",
        caminho: "/api/v1/ai/agents",
        titulo: "Criar agente",
        descricao:
          "Cria o agente com a primeira versão em rascunho. Ele só atende depois de publicado.",
        escopos: ["mcp:write"],
        nivel: "admin",
        parametros: [
          {
            nome: "name",
            local: "corpo",
            tipo: "string (1 a 120)",
            obrigatorio: true,
            descricao: "Nome do agente.",
          },
          {
            nome: "description",
            local: "corpo",
            tipo: "string",
            descricao: "Descrição, até 2000 caracteres.",
          },
          {
            nome: "priority",
            local: "corpo",
            tipo: "integer (0 a 1000)",
            descricao: "Desempate entre agentes. Padrão: 0.",
          },
          {
            nome: "version",
            local: "corpo",
            tipo: "object",
            obrigatorio: true,
            descricao: "Conteúdo da primeira versão, com os mesmos campos de Criar versão.",
          },
        ],
        corpo: {
          name: "Atendente do site",
          version: {
            system_prompt: "Você atende os clientes da loja com clareza e cordialidade.",
            channel_session_id: null,
          },
        },
        resposta: {
          status: 201,
          corpo: {
            data: {
              agent: { ...AGENTE, published_version_id: null },
              version: { ...VERSAO, version_number: 1 },
            },
          },
        },
        erros: [NOME_REPETIDO, LIMITE_DO_PLANO, CORPO_INVALIDO],
      },
      {
        id: "ver-agente",
        metodo: "GET",
        caminho: "/api/v1/ai/agents/{id}",
        titulo: "Consultar agente",
        descricao: "Devolve um agente.",
        escopos: ["config:read"],
        nivel: "admin",
        parametros: [id("id", "Identificador do agente.")],
        resposta: { status: 200, corpo: { data: AGENTE } },
        erros: [NAO_ENCONTRADO("O agente não existe nesta empresa.")],
      },
      {
        id: "atualizar-agente",
        metodo: "PATCH",
        caminho: "/api/v1/ai/agents/{id}",
        titulo: "Atualizar ou pausar agente",
        descricao:
          "Altera nome, prioridade e modo de operação, e pausa ou retoma o atendimento. Vale na hora.",
        escopos: ["config:write"],
        nivel: "admin",
        parametros: [
          id("id", "Identificador do agente."),
          { nome: "name", local: "corpo", tipo: "string (2 a 120)", descricao: "Nome do agente." },
          {
            nome: "description",
            local: "corpo",
            tipo: "string | null",
            descricao: "Descrição, até 500 caracteres.",
          },
          {
            nome: "is_active",
            local: "corpo",
            tipo: "boolean",
            descricao: "Liga ou desliga o agente.",
          },
          {
            nome: "paused_at",
            local: "corpo",
            tipo: "datetime | null",
            descricao: "Data e hora em UTC para pausar; null para retomar.",
          },
          {
            nome: "operation_mode",
            local: "corpo",
            tipo: "automatic | assisted",
            descricao: "automatic responde sozinho; assisted sugere a resposta ao atendente.",
          },
          {
            nome: "priority",
            local: "corpo",
            tipo: "integer (0 a 1000)",
            descricao: "Desempate entre agentes. Padrão: 0.",
          },
        ],
        corpo: { paused_at: "2026-12-20T14:00:00.000Z" },
        resposta: {
          status: 200,
          corpo: { data: { ...AGENTE, paused_at: "2026-12-20T14:00:00.000Z" } },
        },
        erros: [
          NAO_ENCONTRADO("O agente não existe nesta empresa."),
          {
            status: 409,
            codigo: "state_conflict",
            quando: "As instruções de um agente publicado só mudam por uma nova versão.",
          },
          NOME_REPETIDO,
          LIMITE_DO_PLANO,
          CORPO_INVALIDO,
        ],
      },
      {
        id: "arquivar-agente",
        metodo: "DELETE",
        caminho: "/api/v1/ai/agents/{id}",
        titulo: "Arquivar agente",
        descricao: "Tira o agente do atendimento e o arquiva. O histórico é preservado.",
        escopos: ["config:write"],
        nivel: "admin",
        parametros: [id("id", "Identificador do agente.")],
        resposta: {
          status: 200,
          corpo: { data: { id: ID_AGENTE, archived: true, is_active: false } },
        },
        erros: [
          NAO_ENCONTRADO("O agente não existe nesta empresa."),
          {
            status: 409,
            codigo: "state_conflict",
            quando: "O agente padrão da empresa não pode ser arquivado.",
          },
        ],
      },
      {
        id: "listar-versoes",
        metodo: "GET",
        caminho: "/api/v1/ai/agents/{id}/versions",
        titulo: "Listar versões",
        descricao: "Devolve as versões do agente, da mais nova para a mais antiga. Sem paginação.",
        escopos: ["mcp:read"],
        nivel: "manager",
        parametros: [id("id", "Identificador do agente.")],
        resposta: { status: 200, corpo: { data: [VERSAO] } },
        erros: [],
      },
      {
        id: "criar-versao",
        metodo: "POST",
        caminho: "/api/v1/ai/agents/{id}/versions",
        titulo: "Criar versão",
        descricao:
          "Cria um rascunho com a configuração enviada. O agente continua com a versão publicada.",
        escopos: ["mcp:write"],
        nivel: "admin",
        parametros: [id("id", "Identificador do agente."), ...camposDaVersao],
        corpo: {
          system_prompt: "Você atende os clientes da loja com clareza e cordialidade.",
          channel_session_id: null,
        },
        resposta: { status: 201, corpo: { data: VERSAO } },
        erros: [
          NAO_ENCONTRADO("O agente não existe nesta empresa."),
          LIMITE_DO_PLANO,
          CORPO_INVALIDO,
        ],
      },
      {
        id: "ver-versao",
        metodo: "GET",
        caminho: "/api/v1/ai/agents/{id}/versions/{version_id}",
        titulo: "Consultar versão",
        descricao: "Devolve uma versão do agente.",
        escopos: ["config:read"],
        nivel: "admin",
        parametros: [
          id("id", "Identificador do agente."),
          id("version_id", "Identificador da versão."),
        ],
        resposta: { status: 200, corpo: { data: VERSAO } },
        erros: [NAO_ENCONTRADO("A versão não existe neste agente.")],
      },
      {
        id: "editar-versao",
        metodo: "PATCH",
        caminho: "/api/v1/ai/agents/{id}/versions/{version_id}",
        titulo: "Editar rascunho",
        descricao:
          "Altera só os campos enviados. Aceita os mesmos campos de Criar versão, todos opcionais.",
        escopos: ["config:write"],
        nivel: "admin",
        parametros: [
          id("id", "Identificador do agente."),
          id("version_id", "Identificador da versão."),
          ...camposDaVersao.map((campo) => ({ ...campo, obrigatorio: false })),
        ],
        corpo: { max_steps: 12 },
        resposta: { status: 200, corpo: { data: { ...VERSAO, max_steps: 12 } } },
        erros: [
          { status: 400, codigo: "invalid_request", quando: "O corpo está vazio ou não é JSON." },
          NAO_ENCONTRADO("A versão não existe neste agente."),
          {
            status: 409,
            codigo: "version_immutable",
            quando: "A versão já foi publicada. Crie outra.",
          },
          LIMITE_DO_PLANO,
          CORPO_INVALIDO,
        ],
      },
      {
        id: "testar-versao",
        metodo: "POST",
        caminho: "/api/v1/ai/agents/{id}/versions/{version_id}/test",
        titulo: "Testar versão",
        descricao: "Simula a resposta do agente a uma mensagem. Nada é enviado a cliente.",
        escopos: ["config:write"],
        nivel: "admin",
        parametros: [
          id("id", "Identificador do agente."),
          id("version_id", "Identificador da versão."),
          {
            nome: "sample_message",
            local: "corpo",
            tipo: "string (1 a 4000)",
            obrigatorio: true,
            descricao: "Mensagem do cliente no teste.",
          },
          {
            nome: "sample_contact",
            local: "corpo",
            tipo: "{ name?, phone? }",
            descricao: "Dados do cliente no teste.",
          },
        ],
        corpo: { sample_message: "Qual é o horário de atendimento?" },
        resposta: {
          status: 200,
          corpo: {
            data: {
              run_id: "2f3a4b5c-6d7e-4f8a-9b0c-1d2e3f4a5b6c",
              status: "ok",
              latency_ms: 2140,
              final_text: "Atendemos de segunda a sexta, das 9h às 18h.",
              tool_calls: [],
            },
          },
        },
        erros: [
          NAO_ENCONTRADO("A versão não existe neste agente."),
          { status: 422, codigo: "preview_failed", quando: "O teste não pôde ser concluído." },
          CORPO_INVALIDO,
        ],
      },
      {
        id: "publicar-versao",
        metodo: "POST",
        caminho: "/api/v1/ai/agents/{id}/publish",
        titulo: "Publicar versão",
        descricao: "Põe a versão no ar. O agente passa a atender com ela imediatamente.",
        escopos: ["config:write"],
        nivel: "admin",
        parametros: [
          id("id", "Identificador do agente."),
          {
            nome: "version_id",
            local: "corpo",
            tipo: "uuid",
            obrigatorio: true,
            descricao: "Versão a publicar.",
          },
        ],
        corpo: { version_id: ID_VERSAO },
        resposta: {
          status: 200,
          corpo: {
            data: {
              agent_id: ID_AGENTE,
              version_id: ID_VERSAO,
              previous_version_id: null,
              published_at: "2026-12-20T14:00:00.000Z",
            },
          },
        },
        erros: [
          { status: 404, codigo: "version_not_found", quando: "A versão não existe neste agente." },
          LIMITE_DO_PLANO,
          {
            status: 422,
            codigo: "channel_session_not_found",
            quando: "A versão não tem um número de atendimento válido.",
          },
          {
            status: 422,
            codigo: "agent_archived",
            quando: "O agente está arquivado.",
          },
          {
            status: 422,
            codigo: "version_invalid_state",
            quando: "A versão já está publicada ou foi descartada.",
          },
          {
            status: 422,
            codigo: "channel_session_offline",
            quando: "O número de atendimento da versão está desconectado.",
          },
          {
            status: 422,
            codigo: "tool_id_invalid",
            quando: "A versão usa uma ferramenta que não existe mais.",
          },
          {
            status: 422,
            codigo: "credential_missing",
            quando: "A inteligência artificial está indisponível no momento. Tente mais tarde.",
          },
          CORPO_INVALIDO,
        ],
      },
    ],
  },
  {
    id: "prospeccao",
    titulo: "Prospecção",
    descricao:
      "Pesquisa de empresas para prospectar. Iniciar e retomar campanhas só é possível na tela, porque isso envia mensagens.",
    endpoints: [
      {
        id: "ver-prospeccao",
        metodo: "GET",
        caminho: "/api/v1/prospecting",
        titulo: "Consultar prospecção",
        descricao:
          "Devolve as 50 campanhas mais recentes, as empresas encontradas e as opções de configuração.",
        escopos: ["mcp:read"],
        nivel: "admin",
        parametros: [],
        resposta: {
          status: 200,
          corpo: {
            data: {
              configured: true,
              campaigns: [],
              candidates: [],
              agents: [],
              channels: [],
              stages: [],
            },
          },
        },
        erros: [],
      },
      {
        id: "operar-prospeccao",
        metodo: "POST",
        caminho: "/api/v1/prospecting",
        titulo: "Pesquisar ou pausar",
        descricao:
          "A ação vai no campo action: configure, search ou pause. As demais devolvem 403.",
        escopos: ["mcp:write"],
        nivel: "admin",
        parametros: [
          {
            nome: "action",
            local: "corpo",
            tipo: "configure | search | pause",
            obrigatorio: true,
            descricao: "O que fazer.",
          },
          {
            nome: "api_key",
            local: "corpo",
            tipo: "string",
            descricao: "Em configure: chave do serviço de pesquisa.",
          },
          {
            nome: "request_id",
            local: "corpo",
            tipo: "uuid",
            descricao: "Em search: identificador único do pedido, para não pesquisar duas vezes.",
          },
          {
            nome: "search",
            local: "corpo",
            tipo: "object",
            descricao:
              "Em search: name, niche, location, limit (1 a 100), budget_usd (0.5 a 10) e enrich.",
          },
          {
            nome: "id",
            local: "corpo",
            tipo: "uuid",
            descricao: "Em pause: campanha em execução.",
          },
        ],
        corpo: { action: "pause", id: ID_CAMPANHA },
        resposta: { status: 200, corpo: { data: { paused: true } } },
        erros: [
          { status: 403, codigo: "forbidden", quando: "A ação exige a tela." },
          {
            status: 404,
            codigo: "prospecting_unavailable",
            quando: "Não há campanha em execução com este id.",
          },
          { status: 422, codigo: "validation_failed", quando: "Algum campo falta ou é inválido." },
        ],
      },
    ],
  },
];

export const ENDPOINTS: readonly Endpoint[] = GRUPOS.flatMap((grupo) => grupo.endpoints);

/** Códigos que qualquer rota pode devolver. Os de cada rota ficam na rota. */
export const ERROS_COMUNS: readonly { status: number; codigo: string; quando: string }[] = [
  {
    status: 400,
    codigo: "body_malformed",
    quando: "O corpo não é um JSON válido. Nas rotas de agentes, o código é invalid_request.",
  },
  {
    status: 401,
    codigo: "unauthenticated",
    quando: "A chave falta, é inválida, foi revogada ou venceu.",
  },
  {
    status: 403,
    codigo: "forbidden_role",
    quando: "A chave não tem a permissão ou o nível de acesso da rota.",
  },
  {
    status: 403,
    codigo: "plan_feature_unavailable",
    quando: "O plano da empresa não inclui a API.",
  },
  { status: 403, codigo: "org_suspended", quando: "A conta da empresa está suspensa." },
  {
    status: 429,
    codigo: "rate_limited",
    quando: "Chamadas demais. Espere o tempo do cabeçalho Retry-After.",
  },
  {
    status: 500,
    codigo: "internal_error",
    quando: "Falha nossa. Tente de novo e, se continuar, envie o X-Request-Id ao suporte.",
  },
];

export const PERMISSOES: Record<EscopoDePermissao, string> = {
  "contacts:read": "Ler contatos",
  "leads:write": "Editar leads",
  "messages:write": "Abrir conversas, enviar arquivos, mensagens e rascunhos",
  "messages:on_behalf": "Enviar em nome de um atendente (junto com a permissão de envio)",
  "mcp:read": "Ler o CRM pelas rotas de leitura e pelo servidor MCP",
  "mcp:write": "Agir no CRM pelas rotas de escrita e pelo servidor MCP",
  "config:read": "Ler a configuração dos agentes de IA",
  "config:write": "Editar, testar, publicar, pausar, desligar e arquivar agentes de IA",
};

/** O caminho do exemplo: identificadores preenchidos e a consulta, se houver. */
function urlDoExemplo(e: Endpoint): string {
  const exemplo: Record<string, string> = {
    id: e.caminho.startsWith("/api/v1/leads")
      ? ID_LEAD
      : e.caminho.includes("/agents/")
        ? ID_AGENTE
        : ID_CONVERSA,
    version_id: ID_VERSAO,
  };
  const caminho = e.caminho.replace(/\{(\w+)\}/g, (_, nome: string) => exemplo[nome]!);
  return `${URL_DA_API}${caminho}${e.consulta ? `?${e.consulta}` : ""}`;
}

const usaIdempotencia = (e: Endpoint) => e.parametros.some((p) => p.nome === idempotencia.nome);

export function exemploEmCurl(e: Endpoint): string {
  return [
    `curl${e.metodo === "GET" ? "" : ` -X ${e.metodo}`} "${urlDoExemplo(e)}"`,
    `-H "Authorization: Bearer $ESTALLO_TOKEN"`,
    ...(usaIdempotencia(e) ? [`-H "Idempotency-Key: ${CHAVE_DE_IDEMPOTENCIA}"`] : []),
    ...(e.arquivo ? [`-F "file=@${e.arquivo};type=application/pdf"`] : []),
    ...(e.corpo
      ? [`-H "Content-Type: application/json"`, `-d '${JSON.stringify(e.corpo, null, 2)}'`]
      : []),
  ].join(" \\\n  ");
}

export function exemploEmJavaScript(e: Endpoint): string {
  const cabecalhos = [
    "Authorization: `Bearer ${process.env.ESTALLO_TOKEN}`,",
    ...(usaIdempotencia(e) ? [`"Idempotency-Key": "${CHAVE_DE_IDEMPOTENCIA}",`] : []),
    ...(e.corpo ? [`"Content-Type": "application/json",`] : []),
  ].map((linha) => `    ${linha}`);
  const antes = e.arquivo
    ? [
        `import { openAsBlob } from "node:fs";`,
        "",
        "const form = new FormData();",
        `const arquivo = await openAsBlob("${e.arquivo}", { type: "application/pdf" });`,
        `form.append("file", arquivo, "${e.arquivo}");`,
        "",
      ]
    : [];
  return [
    ...antes,
    `const res = await fetch("${urlDoExemplo(e)}", {`,
    ...(e.metodo === "GET" ? [] : [`  method: "${e.metodo}",`]),
    "  headers: {",
    ...cabecalhos,
    "  },",
    ...(e.arquivo ? ["  body: form,"] : []),
    ...(e.corpo
      ? [`  body: JSON.stringify(${JSON.stringify(e.corpo, null, 2).replaceAll("\n", "\n  ")}),`]
      : []),
    "});",
    "",
    "const json = await res.json();",
    "if (!res.ok) throw new Error(`${json.error.code}: ${json.error.message}`);",
    "console.log(json.data);",
  ].join("\n");
}
