import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { LogotipoDoProduto } from "@/components/branding/MarcaDoProduto";
import {
  CHAVE_DE_IDEMPOTENCIA,
  ENDPOINTS,
  ERROS_COMUNS,
  exemploEmCurl,
  exemploEmJavaScript,
  GRUPOS,
  PERMISSOES,
  URL_DA_API,
  type Endpoint,
  type Parametro,
} from "@/lib/api/catalogo-da-api";
import { ESCOPOS_DE_PERMISSAO } from "@/lib/api/escopos";
import { TOKEN_FAILURE_LIMITS } from "@/lib/auth/rate-limit";
import { ROTULO_DO_PAPEL } from "@/lib/auth/types";
import { DEFAULT_APP_NAME } from "@/lib/branding";
import { traduzir } from "@/lib/i18n/dicionario";
import { IdiomaProvider } from "@/lib/i18n/IdiomaProvider";
import { idiomaDoVisitante } from "@/lib/i18n/idiomaAnonimo";
import {
  TETO_DE_ESCRITA,
  TETO_POR_ORGANIZACAO,
  TETO_POR_TOKEN,
  TETO_REST_POR_TOKEN,
} from "@/lib/mcp/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { HEADER_ASSINATURA_DE_ENTRADA } from "@/lib/webhooks/assinatura";

import { BlocoDeCodigo } from "./_components/BlocoDeCodigo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Documentação da API",
  description: `Referência da API REST do ${DEFAULT_APP_NAME}: autenticação, endpoints, erros, limites e exemplos.`,
};

type T = (texto: string) => string;

const LOCAIS: Record<Parametro["local"], string> = {
  caminho: "Caminho",
  query: "Consulta",
  cabeçalho: "Cabeçalho",
  corpo: "Corpo",
};

const SECOES = [
  { id: "introducao", titulo: "Introdução" },
  { id: "autenticacao", titulo: "Autenticação" },
  { id: "permissoes", titulo: "Permissões" },
  { id: "url-base", titulo: "URL base e versão" },
  { id: "requisicoes", titulo: "Requisições" },
  { id: "respostas", titulo: "Respostas" },
  { id: "erros", titulo: "Erros" },
  { id: "paginacao", titulo: "Paginação e filtros" },
  { id: "limites", titulo: "Limites de requisição" },
] as const;

const SECOES_FINAIS = [
  { id: "captacao", titulo: "Captação de leads" },
  { id: "avisos", titulo: "Avisos para o seu sistema" },
  { id: "mcp", titulo: "Agentes de fora (MCP)" },
  { id: "indisponivel", titulo: "O que a API não faz" },
] as const;

/** O que alguém procura numa API de CRM e hoje não existe aqui, com o caminho que resolve. */
const INDISPONIVEL = [
  {
    recurso: "Criar, editar ou excluir contatos",
    caminho:
      "Abrir conversa cria o contato pelo telefone. A captação de leads cria contato e lead juntos.",
  },
  {
    recurso: "Listar, criar ou mover leads de etapa",
    caminho: "Use a captação de leads para criar. Um agente de fora (MCP) lista e move.",
  },
  {
    recurso: "Listar conversas, mensagens ou funis",
    caminho: "Disponível só para agentes de fora (MCP).",
  },
  { recurso: "Ler ou criar tarefas", caminho: "Só pela tela do CRM." },
  {
    recurso: "Chamar a API direto do navegador",
    caminho:
      "Chame do seu servidor. Além de o navegador bloquear, a chave ficaria exposta a qualquer visitante.",
  },
] as const;

const json = (valor: unknown) => JSON.stringify(valor, null, 2);

function Secao({ id, titulo, children }: { id: string; titulo: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-titulo`} className="scroll-mt-20 space-y-4">
      <h2 id={`${id}-titulo`} className="font-display text-xl font-semibold tracking-tight">
        {titulo}
      </h2>
      {children}
    </section>
  );
}

function Tabela({
  colunas,
  linhas,
}: {
  colunas: readonly string[];
  linhas: readonly ReactNode[][];
}) {
  return (
    <div
      className="overflow-x-auto rounded-[10px] border bg-card"
      tabIndex={0}
      role="region"
      aria-label={colunas.join(", ")}
    >
      <table className="w-full text-left text-[13px] leading-5 max-sm:block sm:min-w-[560px]">
        <thead className="border-b text-muted-foreground max-sm:sr-only">
          <tr>
            {colunas.map((coluna) => (
              <th key={coluna} scope="col" className="px-4 py-2.5 font-medium whitespace-nowrap">
                {coluna}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y max-sm:block">
          {linhas.map((linha, i) => (
            // No celular a linha vira um cartão: a descrição desce em vez de sumir para o lado.
            <tr
              key={i}
              className="align-top max-sm:flex max-sm:flex-wrap max-sm:items-baseline max-sm:gap-x-3 max-sm:gap-y-1 max-sm:px-4 max-sm:py-3"
            >
              {linha.map((celula, j) => (
                <td key={j} className="max-sm:last:basis-full sm:px-4 sm:py-2.5">
                  {celula}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const Codigo = ({ children }: { children: ReactNode }) => (
  <code className="rounded-sm bg-muted px-1 py-0.5 font-mono text-[0.92em] break-words">
    {children}
  </code>
);

const Metodo = ({ children }: { children: string }) => (
  <span className="inline-block shrink-0 rounded-md border bg-muted px-2 py-0.5 font-mono text-xs font-semibold">
    {children}
  </span>
);

function tabelaDeErros(erros: readonly { status: number; codigo: string; quando: string }[], t: T) {
  return (
    <Tabela
      colunas={[t("Status"), t("Código"), t("Quando acontece")]}
      linhas={erros.map((e) => [e.status, <Codigo key="c">{e.codigo}</Codigo>, t(e.quando)])}
    />
  );
}

function ReferenciaDoEndpoint({ e, t }: { e: Endpoint; t: T }) {
  return (
    <article
      id={e.id}
      aria-labelledby={`${e.id}-titulo`}
      className="scroll-mt-20 space-y-4 border-t pt-8"
    >
      <div>
        <h4 id={`${e.id}-titulo`} className="font-display text-base font-semibold">
          {t(e.titulo)}
        </h4>
        <p className="mt-2 flex flex-wrap items-center gap-2">
          <Metodo>{e.metodo}</Metodo>
          <code className="font-mono text-[13px] break-all">{e.caminho}</code>
        </p>
        <p className="mt-3 max-w-[68ch]">{t(e.descricao)}</p>
        <p className="mt-2 text-[13px] text-muted-foreground">
          {t("Permissão:")}{" "}
          {e.escopos.map((escopo, i) => (
            <span key={escopo}>
              {i > 0 && ` ${t("ou")} `}
              <Codigo>{escopo}</Codigo>
            </span>
          ))}
          {" · "}
          {t("Nível mínimo:")} {t(ROTULO_DO_PAPEL[e.nivel])}
        </p>
      </div>

      {e.parametros.length > 0 && (
        <Tabela
          colunas={[t("Parâmetro"), t("Onde vai"), t("Tipo"), t("Descrição")]}
          linhas={e.parametros.map((p) => [
            <span key="n">
              <Codigo>{p.nome}</Codigo>
              {p.obrigatorio && (
                <span className="mt-0.5 block text-xs font-medium">{t("obrigatório")}</span>
              )}
            </span>,
            t(LOCAIS[p.local]),
            <span key="t" className="font-mono text-xs">
              {p.tipo}
            </span>,
            t(p.descricao),
          ])}
        />
      )}

      <BlocoDeCodigo
        rotulo={`${t("Exemplo:")} ${t(e.titulo)}`}
        versoes={[
          { nome: "cURL", codigo: exemploEmCurl(e) },
          { nome: "JavaScript", codigo: exemploEmJavaScript(e) },
        ]}
      />
      <BlocoDeCodigo
        rotulo={`${t("Resposta:")} ${t(e.titulo)}`}
        versoes={[
          { nome: `${t("Resposta")} ${e.resposta.status}`, codigo: json(e.resposta.corpo) },
        ]}
      />
      {e.erros.length > 0 && tabelaDeErros(e.erros, t)}
    </article>
  );
}

function Indice({ t }: { t: T }) {
  const link =
    "block rounded-md px-2 py-1.5 text-muted-foreground hover:bg-(--ui-hover-bg) hover:text-foreground";
  return (
    <ul className="space-y-0.5 text-[13px]">
      {SECOES.map((s) => (
        <li key={s.id}>
          <a href={`#${s.id}`} className={link}>
            {t(s.titulo)}
          </a>
        </li>
      ))}
      <li className="pt-3">
        <a href="#endpoints" className={`${link} font-semibold text-foreground`}>
          {t("Endpoints")}
        </a>
      </li>
      {GRUPOS.map((g) => (
        <li key={g.id}>
          <a href={`#${g.id}`} className={link}>
            {t(g.titulo)}
          </a>
          <ul className="ml-2 border-l pl-2">
            {g.endpoints.map((e) => (
              <li key={e.id}>
                <a href={`#${e.id}`} className={link}>
                  {t(e.titulo)}
                </a>
              </li>
            ))}
          </ul>
        </li>
      ))}
      <li aria-hidden className="pt-3" />
      {SECOES_FINAIS.map((s) => (
        <li key={s.id}>
          <a href={`#${s.id}`} className={link}>
            {t(s.titulo)}
          </a>
        </li>
      ))}
    </ul>
  );
}

const PRIMEIRA = ENDPOINTS[0]!;
const ENVIAR = ENDPOINTS.find((e) => e.id === "enviar-mensagem")!;

const PAGINACAO_EM_JAVASCRIPT = `const base = "${URL_DA_API}/api/v1/contacts?limit=100";
let cursor = null;

do {
  const url = cursor ? \`\${base}&cursor=\${encodeURIComponent(cursor)}\` : base;
  const res = await fetch(url, {
    headers: { Authorization: \`Bearer \${process.env.ESTALLO_TOKEN}\` },
  });
  if (res.status === 429) {
    const segundos = Number(res.headers.get("Retry-After") ?? 60);
    await new Promise((pronto) => setTimeout(pronto, segundos * 1000));
    continue;
  }
  const { data, meta, error } = await res.json();
  if (error) throw new Error(\`\${error.code}: \${error.message}\`);

  for (const contato of data) console.log(contato.id, contato.display_name);
  cursor = meta.has_more ? meta.cursor : null;
} while (cursor);`;

const CAPTACAO_EM_CURL = `curl -X POST "${URL_DA_API}/api/v1/webhooks/in/$TOKEN_DA_FONTE" \\
  -H "Content-Type: application/json" \\
  -d '${json({
    name: "Maria Souza",
    phone: "+5511999990000",
    email: "maria@exemplo.com.br",
    external_id: "pedido-1042",
  })}'`;

const CAPTACAO_EM_JAVASCRIPT = `import { createHmac } from "node:crypto";

const corpo = JSON.stringify({
  name: "Maria Souza",
  phone: "+5511999990000",
  external_id: "pedido-1042",
});

const res = await fetch(\`${URL_DA_API}/api/v1/webhooks/in/\${process.env.TOKEN_DA_FONTE}\`, {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    // Só quando a fonte tem segredo.
    "${HEADER_ASSINATURA_DE_ENTRADA}": createHmac("sha256", process.env.SEGREDO_DA_FONTE)
      .update(corpo)
      .digest("hex"),
  },
  body: corpo,
});
console.log((await res.json()).data.lead_id);`;

const MCP_EM_CURL = `claude mcp add --transport http estallo ${URL_DA_API}/api/mcp \\
  --header "Authorization: Bearer $ESTALLO_TOKEN"`;

export default async function DocumentacaoDaApiPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const idioma = await idiomaDoVisitante(
    (user?.user_metadata?.locale as string | undefined) ?? null,
  );
  const t = (texto: string) => traduzir(texto, idioma);

  return (
    <IdiomaProvider locale={idioma}>
      <div className="min-h-dvh bg-background text-foreground">
        <header className="sticky top-0 z-10 border-b bg-background">
          <div className="mx-auto flex h-14 w-full max-w-[1200px] items-center justify-between gap-4 px-4 md:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <LogotipoDoProduto nome={DEFAULT_APP_NAME} className="h-7 w-auto shrink-0" />
              <span className="hidden truncate border-l pl-3 text-sm text-muted-foreground sm:block">
                {t("Documentação da API")}
              </span>
            </div>
            <Link
              href="/app/settings/api-tokens"
              className="shrink-0 text-sm font-semibold text-(--ui-link) underline-offset-4 hover:underline"
            >
              {t("Criar um token")}
            </Link>
          </div>
        </header>

        <div className="mx-auto grid w-full max-w-[1200px] gap-8 px-4 py-8 md:px-8 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-12">
          <nav aria-label={t("Nesta página")} className="hidden lg:block">
            <div className="sticky top-20 max-h-[calc(100dvh-6rem)] overflow-y-auto pb-6">
              <Indice t={t} />
            </div>
          </nav>
          <details className="rounded-[10px] border bg-card lg:hidden">
            <summary className="flex min-h-11 cursor-pointer items-center px-4 text-sm font-semibold">
              {t("Nesta página")}
            </summary>
            <nav aria-label={t("Nesta página")} className="border-t p-2">
              <Indice t={t} />
            </nav>
          </details>

          <main className="min-w-0 space-y-14 pb-16 text-sm leading-6">
            <h1 className="es-page-title">{t("Documentação da API")}</h1>

            <Secao id="introducao" titulo={t("Introdução")}>
              <p className="max-w-[68ch]">
                {t(
                  "A API do {marca} permite que outro sistema consulte contatos, atualize leads, envie mensagens e configure os agentes de IA da sua empresa. Ela usa HTTPS e JSON e foi feita para chamadas de servidor para servidor.",
                ).replace("{marca}", DEFAULT_APP_NAME)}
              </p>
              <ol className="list-decimal space-y-1 pl-5">
                <li>
                  {t(
                    "Um administrador da empresa cria o token em Configurações › API Tokens. O plano precisa incluir a API.",
                  )}
                </li>
                <li>{t("Guarde a chave numa variável de ambiente do seu servidor.")}</li>
                <li>{t("Faça a primeira chamada:")}</li>
              </ol>
              <BlocoDeCodigo
                rotulo={t("Primeira chamada")}
                versoes={[
                  { nome: "cURL", codigo: exemploEmCurl({ ...PRIMEIRA, consulta: "limit=5" }) },
                  {
                    nome: "JavaScript",
                    codigo: exemploEmJavaScript({ ...PRIMEIRA, consulta: "limit=5" }),
                  },
                ]}
              />
            </Secao>

            <Secao id="autenticacao" titulo={t("Autenticação")}>
              <p className="max-w-[68ch]">
                {t(
                  "Toda chamada leva a chave no cabeçalho Authorization. A chave começa com dsk_ e identifica a empresa: cada token só enxerga os dados da empresa que o criou.",
                )}
              </p>
              <BlocoDeCodigo
                rotulo={t("Cabeçalho de autenticação")}
                versoes={[{ nome: "HTTP", codigo: "Authorization: Bearer dsk_1a2b3c4d_…" }]}
              />
              <ul className="max-w-[68ch] list-disc space-y-1 pl-5">
                <li>
                  {t(
                    "A chave completa aparece uma única vez, ao criar. Perdeu, crie outra e revogue a antiga.",
                  )}
                </li>
                <li>{t("Token revogado ou vencido responde 401 na chamada seguinte.")}</li>
                <li>
                  {t(
                    "Nunca envie a chave na URL nem a coloque em código que roda no navegador ou no celular do cliente.",
                  )}
                </li>
                <li>
                  {t(
                    "Use um token por integração, só com as permissões necessárias e com validade.",
                  )}
                </li>
              </ul>
            </Secao>

            <Secao id="permissoes" titulo={t("Permissões")}>
              <p className="max-w-[68ch]">
                {t(
                  "O token tem permissões e um nível de acesso. A rota exige os dois: ter a permissão sem o nível responde 403. Sem nível escolhido, vale Atendente.",
                )}
              </p>
              <Tabela
                colunas={[t("Permissão"), t("O que libera")]}
                linhas={ESCOPOS_DE_PERMISSAO.map((escopo) => [
                  <Codigo key="e">{escopo}</Codigo>,
                  t(PERMISSOES[escopo]),
                ])}
              />
            </Secao>

            <Secao id="url-base" titulo={t("URL base e versão")}>
              <BlocoDeCodigo
                rotulo={t("URL base e versão")}
                versoes={[{ nome: "URL", codigo: `${URL_DA_API}/api/v1` }]}
              />
              <p className="max-w-[68ch]">
                {t(
                  "A versão faz parte do endereço. Campos novos podem aparecer nas respostas da v1 a qualquer momento: ignore os que você não conhece.",
                )}
              </p>
            </Secao>

            <Secao id="requisicoes" titulo={t("Requisições")}>
              <ul className="max-w-[68ch] list-disc space-y-1 pl-5">
                <li>
                  {t(
                    "Envie o corpo em JSON, com Content-Type: application/json. Só Enviar arquivo usa multipart/form-data.",
                  )}
                </li>
                <li>
                  {t(
                    "Identificadores são UUID. Datas são ISO 8601 em UTC. Valores em dinheiro são inteiros em centavos.",
                  )}
                </li>
                <li>{t("Telefones levam o código do país, como +5511999990000.")}</li>
                <li>
                  {t(
                    "Em Enviar mensagem e Sugerir rascunho, mande uma Idempotency-Key nova por operação. Se a conexão cair, repita com a mesma chave e nada sai em dobro.",
                  )}
                </li>
              </ul>
              <BlocoDeCodigo
                rotulo={t("Requisição completa")}
                versoes={[
                  { nome: "cURL", codigo: exemploEmCurl(ENVIAR) },
                  { nome: "JavaScript", codigo: exemploEmJavaScript(ENVIAR) },
                ]}
              />
              <p className="text-[13px] text-muted-foreground">
                {t("Neste exemplo, a chave de idempotência é")}{" "}
                <Codigo>{CHAVE_DE_IDEMPOTENCIA}</Codigo>.
              </p>
            </Secao>

            <Secao id="respostas" titulo={t("Respostas")}>
              <p className="max-w-[68ch]">
                {t(
                  "O resultado vem em data. As listas paginadas trazem também meta. Toda resposta leva o cabeçalho X-Request-Id: guarde-o, é por ele que o suporte acha a sua chamada.",
                )}
              </p>
              <Tabela
                colunas={[t("Status"), t("Significado")]}
                linhas={[
                  ["200", t("Deu certo.")],
                  ["201", t("Deu certo e algo foi criado.")],
                  ["400", t("O pedido está malformado.")],
                  ["401", t("A chave falta, é inválida, foi revogada ou venceu.")],
                  ["403", t("A chave é válida, mas não pode fazer isso.")],
                  ["404", t("O recurso não existe nesta empresa.")],
                  ["409", t("O pedido conflita com o estado atual ou com o limite do plano.")],
                  ["413 / 415", t("O arquivo é grande demais ou de um tipo não aceito.")],
                  ["422", t("Os campos foram lidos, mas algum valor não é aceito.")],
                  ["429", t("Chamadas demais.")],
                  ["500", t("Falha nossa.")],
                ]}
              />
            </Secao>

            <Secao id="erros" titulo={t("Erros")}>
              <p className="max-w-[68ch]">
                {t(
                  "Todo erro tem a mesma forma. Trate pelo code, que é estável; a message é para pessoas e pode mudar. Em erro de campo, details.fieldErrors diz quais campos corrigir.",
                )}
              </p>
              <BlocoDeCodigo
                rotulo={t("Erro de validação")}
                versoes={[
                  {
                    nome: `${t("Resposta")} 422`,
                    codigo: json({
                      error: {
                        code: "validation_error",
                        message: "Validation failed",
                        details: { fieldErrors: { conversation_id: ["Invalid UUID"] } },
                      },
                    }),
                  },
                ]}
              />
              <p>
                {t(
                  "Estes códigos podem vir de qualquer rota. Os específicos estão em cada endpoint.",
                )}
              </p>
              {tabelaDeErros(ERROS_COMUNS, t)}
              <p className="max-w-[68ch]">
                {t(
                  "Repita a chamada só em 429 e 500, com espera crescente. Os demais erros dão o mesmo resultado até você corrigir o pedido.",
                )}
              </p>
            </Secao>

            <Secao id="paginacao" titulo={t("Paginação e filtros")}>
              <p className="max-w-[68ch]">
                {t(
                  "A lista de contatos é paginada por cursor. Peça a primeira página, leia meta.cursor e mande esse valor em cursor para a próxima, mantendo os mesmos filtros e a mesma ordenação, até meta.has_more ser false.",
                )}
              </p>
              <BlocoDeCodigo
                rotulo={t("Percorrer todas as páginas")}
                versoes={[{ nome: "JavaScript", codigo: PAGINACAO_EM_JAVASCRIPT }]}
              />
              <p>
                {t("Os filtros e a ordenação estão em")}{" "}
                <a
                  href="#listar-contatos"
                  className="font-medium text-(--ui-link) underline underline-offset-2"
                >
                  {t("Listar contatos")}
                </a>
                .
              </p>
            </Secao>

            <Secao id="limites" titulo={t("Limites de requisição")}>
              <Tabela
                colunas={[t("O que conta"), t("Limite")]}
                linhas={[
                  [t("Todas as chamadas de um token"), `${TETO_REST_POR_TOKEN} ${t("por minuto")}`],
                  [
                    t("Escritas de um token, em cada recurso"),
                    `${TETO_DE_ESCRITA} ${t("por minuto")}`,
                  ],
                  [t("Todas as chamadas da empresa"), `${TETO_POR_ORGANIZACAO} ${t("por minuto")}`],
                  [
                    t("Tentativas com chave inválida, por endereço IP"),
                    `${TOKEN_FAILURE_LIMITS.ip} ${t("a cada 5 minutos")}`,
                  ],
                ]}
              />
              <p className="max-w-[68ch]">
                {t(
                  "Ao passar do limite, a resposta é 429 com o cabeçalho Retry-After, em segundos. Espere esse tempo antes de tentar de novo.",
                )}
              </p>
            </Secao>

            <Secao id="endpoints" titulo={t("Endpoints")}>
              <Tabela
                colunas={[t("Método"), t("Caminho"), t("O que faz")]}
                linhas={ENDPOINTS.map((e) => [
                  <Metodo key="m">{e.metodo}</Metodo>,
                  <span key="c" className="font-mono text-xs break-all">
                    {e.caminho}
                  </span>,
                  <a
                    key="t"
                    href={`#${e.id}`}
                    className="font-medium text-(--ui-link) underline-offset-4 hover:underline"
                  >
                    {t(e.titulo)}
                  </a>,
                ])}
              />
              {GRUPOS.map((g) => (
                <section
                  key={g.id}
                  id={g.id}
                  aria-labelledby={`${g.id}-titulo`}
                  className="scroll-mt-20 space-y-6 pt-8"
                >
                  <div>
                    <h3 id={`${g.id}-titulo`} className="font-display text-lg font-semibold">
                      {t(g.titulo)}
                    </h3>
                    <p className="mt-1 max-w-[68ch] text-muted-foreground">{t(g.descricao)}</p>
                  </div>
                  {g.endpoints.map((e) => (
                    <ReferenciaDoEndpoint key={e.id} e={e} t={t} />
                  ))}
                </section>
              ))}
            </Secao>

            <Secao id="captacao" titulo={t("Captação de leads")}>
              <p className="flex flex-wrap items-center gap-2">
                <Metodo>POST</Metodo>
                <code className="font-mono text-[13px] break-all">
                  {"/api/v1/webhooks/in/{token_da_fonte}"}
                </code>
              </p>
              <p className="max-w-[68ch]">
                {t(
                  "Recebe leads de formulários, landing pages e lojas. Não usa token de API: cada fonte criada em Webhooks tem o próprio endereço, que já define a empresa, o funil e a etapa. Trate esse endereço como senha.",
                )}
              </p>
              <ul className="max-w-[68ch] list-disc space-y-1 pl-5">
                <li>
                  {t(
                    "Aceita JSON ou formulário. Nome, telefone e e-mail são reconhecidos em name, phone e email, ou em nome, telefone e e-mail.",
                  )}
                </li>
                <li>
                  {t(
                    "Mande external_id com o identificador do seu sistema: repetir o mesmo valor não cria outro lead.",
                  )}
                </li>
                <li>
                  {t(
                    "Se a fonte tiver segredo, assine o corpo com HMAC-SHA256 em hexadecimal no cabeçalho {header}. Sem a assinatura certa, a resposta é 401.",
                  ).replace("{header}", HEADER_ASSINATURA_DE_ENTRADA)}
                </li>
                <li>{t("Limite de 60 envios por minuto em cada fonte.")}</li>
              </ul>
              <BlocoDeCodigo
                rotulo={t("Exemplo de captação")}
                versoes={[
                  { nome: "cURL", codigo: CAPTACAO_EM_CURL },
                  { nome: "JavaScript", codigo: CAPTACAO_EM_JAVASCRIPT },
                ]}
              />
              <BlocoDeCodigo
                rotulo={t("Resposta da captação")}
                versoes={[
                  {
                    nome: `${t("Resposta")} 200`,
                    codigo: json({ data: { lead_id: "3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f" } }),
                  },
                ]}
              />
            </Secao>

            <Secao id="avisos" titulo={t("Avisos para o seu sistema")}>
              <p className="max-w-[68ch]">
                {t(
                  "Para ser avisado quando algo acontece no CRM, em vez de consultar de tempos em tempos, crie uma automação com a ação “Avisar outro sistema (webhook)”. O endereço precisa ser público e usar HTTPS.",
                )}
              </p>
            </Secao>

            <Secao id="mcp" titulo={t("Agentes de fora (MCP)")}>
              <p className="max-w-[68ch]">
                {t(
                  "Um assistente que fala o protocolo MCP, como o Claude, conecta em /api/mcp com o mesmo token. Com mcp:read ele consulta; com mcp:write ele também age. A lista de ferramentas vem do próprio servidor; usar uma sem a permissão ou o nível necessário devolve erro.",
                )}
              </p>
              <BlocoDeCodigo
                rotulo={t("Conectar o Claude Code")}
                versoes={[{ nome: "Terminal", codigo: MCP_EM_CURL }]}
              />
              <p className="max-w-[68ch]">
                {t("Limites do MCP por token, por minuto:")} {TETO_POR_TOKEN}{" "}
                {t("chamadas, das quais")} {TETO_DE_ESCRITA} {t("de escrita.")}
              </p>
            </Secao>

            <Secao id="indisponivel" titulo={t("O que a API não faz")}>
              <p className="max-w-[68ch]">
                {t(
                  "Só existe o que está nesta página. Estes pedidos são comuns e ainda não têm rota para token:",
                )}
              </p>
              <Tabela
                colunas={[t("Você quer"), t("O caminho hoje")]}
                linhas={INDISPONIVEL.map((i) => [t(i.recurso), t(i.caminho)])}
              />
            </Secao>
          </main>
        </div>
      </div>
    </IdiomaProvider>
  );
}
