/**
 * De quem são os documentos legais, e de qual empresa é a conta de quem lê.
 *
 * O CRM é um SaaS: quem hospeda, administra e responde pela plataforma é a
 * Estallo (nome e CNPJ em `lib/branding.ts`). A empresa que assina é a
 * controladora dos dados dos contatos dela, e a Estallo os trata em nome dela.
 * Por isso os textos de `/legal/*` são os da Estallo para todo mundo, e os dados
 * da empresa logada só COMPLETAM o documento (`empresa`), nunca o substituem.
 */
import { valorDaInstalacao } from "@/lib/instalacao/config";
import { marcaDaSaida } from "@/lib/branding/saida";
import { loadAuthUser, orgAtivaSemPortao } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";

export interface Operador {
  /** Nome do sistema. */
  sistema: string;
  /** Encarregado de dados (LGPD) da Estallo. `null` = a página mostra só o suporte. */
  dpoEmail: string | null;
  /**
   * A empresa da conta ativa. `null` sem sessão, sem empresa, sem nome gravado
   * ou quando a leitura falha: o documento continua íntegro sem ela.
   */
  empresa: {
    /** Razão social ou, na falta dela, o nome de exibição. */
    nome: string;
    cnpj: string | null;
    /** Encarregado de dados da EMPRESA. */
    dpoEmail: string | null;
    /** Política própria da empresa, já checada — nunca o valor cru do banco. */
    politicaPropria: string | null;
  } | null;
}

/**
 * A guarda de saída da URL de política da empresa.
 *
 * O formulário valida esse campo com `z.string().url()`, e `url()` do zod
 * ACEITA `javascript:alert(1)` — é um esquema de URL válido. Como `/legal/*` é
 * rota pública, renderizar o valor cru num `<a href>` (ou passá-lo a
 * `redirect()`) deixaria um admin de tenant alcançar visitantes anônimos.
 *
 * A checagem mora aqui, na saída, e não no schema: o schema é compartilhado com
 * outros campos e já aceitou dados que estão gravados há tempo. Falhar fechado
 * aqui vale para o que já existe no banco, não só para o que for gravado depois.
 */
export function urlDePoliticaSegura(valor: unknown): string | null {
  if (typeof valor !== "string") return null;
  const texto = valor.trim();
  if (texto === "") return null;
  try {
    const url = new URL(texto);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return texto;
  } catch {
    // Não é URL absoluta. Um caminho relativo aqui apontaria para dentro do
    // próprio CRM, o que não é uma política de privacidade publicada.
    return null;
  }
}

/**
 * Lê os dados da empresa com o client de SESSÃO, nunca com o service role: a
 * policy `orgs_select` já restringe a leitura às organizações do usuário. Numa
 * rota pública, um admin client resolveria "alguma" organização e publicaria
 * razão social, CNPJ e e-mail do encarregado de um tenant numa URL sem
 * autenticação — e resolveria a org de fonte não confiável, que é o
 * anti-pattern que a doutrina do projeto proíbe.
 *
 * Sem sessão, `empresa` é `null`. Não é caminho de erro: é o visitante que
 * colou o link, e ele tem direito a ler o documento inteiro.
 */
export async function resolverOperador(): Promise<Operador> {
  const [marca, dpo, empresa] = await Promise.all([
    marcaDaSaida(null),
    valorDaInstalacao("LGPD_DPO_EMAIL"),
    empresaDeQuemLe(),
  ]);
  return { sistema: marca.nome, dpoEmail: dpo.valor?.trim() || null, empresa };
}

async function empresaDeQuemLe(): Promise<Operador["empresa"]> {
  const user = await loadAuthUser();
  if (!user) return null;

  const activeOrg = await orgAtivaSemPortao(user);
  if (!activeOrg) return null;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("organizations")
    .select("display_name, legal_name, cnpj, dpo_email, privacy_policy_url")
    .eq("id", activeOrg.orgId)
    .maybeSingle();

  // Falha de leitura não pode apagar o documento da tela: o texto da Estallo
  // vale para todo mundo, e o que se perde é só o complemento.
  if (error || !data) return null;

  const org = data as {
    display_name: string | null;
    legal_name: string | null;
    cnpj: string | null;
    dpo_email: string | null;
    privacy_policy_url: string | null;
  };
  const nome = org.legal_name?.trim() || org.display_name?.trim();
  if (!nome) return null;

  return {
    nome,
    cnpj: org.cnpj?.trim() || null,
    dpoEmail: org.dpo_email?.trim() || null,
    politicaPropria: urlDePoliticaSegura(org.privacy_policy_url),
  };
}
