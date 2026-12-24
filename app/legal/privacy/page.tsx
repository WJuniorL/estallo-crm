import type { Metadata } from "next";

import { CNPJ_DA_ESTALLO } from "@/lib/branding";
import { resolverOperador } from "@/lib/legal/operador";
import { createClient } from "@/lib/supabase/server";
import { idiomaDoVisitante } from "@/lib/i18n/idiomaAnonimo";
import { traduzir } from "@/lib/i18n/dicionario";

import {
  CLASSE_DO_LINK,
  ContatoDaEstallo,
  DocumentoLegal,
  Lista,
  type SecaoLegal,
} from "../_documento";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Política de Privacidade" };

/**
 * A política da ESTALLO: operadora dos dados dos contatos de cada empresa e
 * controladora dos dados de conta, cobrança, segurança e uso.
 *
 * A empresa logada que publicou a política dela ganha um link na seção 1, e não
 * um redirect: a dela explica o que a EMPRESA faz com os contatos, e a pessoa
 * precisa conseguir ler o que a Estallo faz com os dados de quem usa o sistema.
 *
 * Fornecedor novo, dado novo ou prazo novo pede frase aqui e data nova. Os
 * prazos e o provedor de IA são conferidos contra o código em `page.test.tsx`.
 */
export default async function PrivacyPage() {
  const op = await resolverOperador();

  // Rota fora da árvore de `app/app/layout.tsx` — sem `IdiomaProvider`, então
  // resolve o idioma direto, como `admin/forbidden/page.tsx`. Página legal
  // pública: pode ser lida sem sessão, por isso `user` é opcional.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const idioma = await idiomaDoVisitante(
    (user?.user_metadata?.locale as string | undefined) ?? null,
  );
  const t = (texto: string) =>
    traduzir(texto, idioma).replace("{sistema}", op.sistema).replace("{cnpj}", CNPJ_DA_ESTALLO);

  const secoes: SecaoLegal[] = [
    {
      id: "responsaveis",
      titulo: t("Quem é responsável pelos dados"),
      corpo: (
        <>
          <p>
            {t(
              "O {sistema} é um serviço da Estallo, CNPJ {cnpj}, contratado por empresas para atender os clientes delas. O papel da Estallo na Lei Geral de Proteção de Dados (LGPD) depende do dado:",
            )}
          </p>
          <Lista>
            <li>
              <strong>{t("Dados de quem é atendido por uma empresa:")}</strong>{" "}
              {t(
                "a empresa é a controladora. Ela decide quais dados usa e para quê. A Estallo é a operadora: guarda e processa esses dados em nome da empresa.",
              )}
            </li>
            <li>
              <strong>
                {t(
                  "Dados de conta, cobrança, segurança e uso da plataforma, e de quem visita o site:",
                )}
              </strong>{" "}
              {t("a Estallo é a controladora.")}
            </li>
          </Lista>
          {op.empresa && (
            <>
              <p>
                {t("Na conta em que você está agora, a controladora dos dados dos contatos é")}{" "}
                <strong>{op.empresa.nome}</strong>
                {op.empresa.cnpj && ` (CNPJ ${op.empresa.cnpj})`}
              </p>
              {op.empresa.dpoEmail && (
                <p>
                  {t("Encarregado de dados da empresa:")}{" "}
                  <a className={CLASSE_DO_LINK} href={`mailto:${op.empresa.dpoEmail}`}>
                    {op.empresa.dpoEmail}
                  </a>
                </p>
              )}
              {op.empresa.politicaPropria && (
                <p>
                  <a
                    className={CLASSE_DO_LINK}
                    href={op.empresa.politicaPropria}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t("Política de privacidade da empresa")}
                  </a>
                </p>
              )}
            </>
          )}
        </>
      ),
    },
    {
      id: "dados",
      titulo: t("Que dados são tratados"),
      corpo: (
        <>
          <p>
            {t(
              "O que existe em cada conta depende do que a empresa usa e do que as pessoas informam.",
            )}
          </p>
          <Lista>
            <li>
              <strong>{t("Contatos:")}</strong>{" "}
              {t(
                "nome, telefone, foto de perfil, e-mail, CPF, data de nascimento, etiquetas, campos criados pela empresa e respostas de pesquisas.",
              )}
            </li>
            <li>
              <strong>{t("Conversas:")}</strong>{" "}
              {t(
                "mensagens, imagens, áudios, vídeos, documentos, localização compartilhada, transcrições, resumos e notas internas, inclusive de grupos que a empresa ligar. Quando houver chamadas de voz, também número, data e duração.",
              )}
            </li>
            <li>
              <strong>{t("Vendas:")}</strong>{" "}
              {t(
                "negócios, propostas, tarefas, compromissos, produtos e a origem do contato, como o anúncio ou a campanha.",
              )}
            </li>
            <li>
              <strong>{t("Formulários conectados:")}</strong>{" "}
              {t("os dados enviados, o endereço IP, o navegador e a página de origem.")}
            </li>
            <li>
              <strong>{t("Usuários da plataforma:")}</strong>{" "}
              {t(
                "nome, e-mail, foto, papel de acesso, preferências, períodos de presença no atendimento e ações realizadas.",
              )}
            </li>
            <li>
              <strong>{t("Cobrança:")}</strong>{" "}
              {t(
                "plano, situação da assinatura, compras e identificadores do pagamento. Os dados do cartão são informados direto à Stripe.",
              )}
            </li>
            <li>
              <strong>{t("Segurança:")}</strong>{" "}
              {t("endereço IP, navegador, data e hora e registros de acesso e de ações.")}
            </li>
          </Lista>
        </>
      ),
    },
    {
      id: "finalidades",
      titulo: t("Para que são usados"),
      corpo: (
        <>
          <p>
            {t(
              "Os dados dos contatos são usados para prestar o serviço à empresa: trocar mensagens, organizar o atendimento e as vendas, executar campanhas e automações e gerar respostas de inteligência artificial. A empresa controladora define a base legal desse uso.",
            )}
          </p>
          <p>{t("Como controladora, a Estallo usa dados para:")}</p>
          <Lista>
            <li>
              {t(
                "criar a conta, prestar suporte e cobrar a assinatura, com base na execução do contrato;",
              )}
            </li>
            <li>
              {t(
                "proteger a plataforma, prevenir fraudes e corrigir falhas, com base no legítimo interesse;",
              )}
            </li>
            <li>{t("guardar registros e atender autoridades, com base em obrigação legal;")}</li>
            <li>{t("enviar avisos pelo navegador, com base no seu consentimento.")}</li>
          </Lista>
          <p>{t("A Estallo não vende dados pessoais.")}</p>
        </>
      ),
    },
    {
      id: "compartilhamento",
      titulo: t("Com quem são compartilhados"),
      corpo: (
        <>
          <p>
            {t(
              "Estes fornecedores ajudam a Estallo a operar o serviço e recebem dados para a função indicada:",
            )}
          </p>
          <Lista>
            <li>
              <strong>Locaweb:</strong> {t("hospedagem da aplicação e das sessões de WhatsApp;")}
            </li>
            <li>
              <strong>Supabase:</strong> {t("banco de dados, login e armazenamento de arquivos;")}
            </li>
            <li>
              <strong>Cloudflare:</strong> {t("entrega e proteção do acesso ao site;")}
            </li>
            <li>
              <strong>OpenAI:</strong>{" "}
              {t(
                "inteligência artificial, inclusive transcrição de áudio, leitura de imagens e busca nos materiais da empresa;",
              )}
            </li>
            <li>
              <strong>Stripe:</strong> {t("pagamento da assinatura e das recargas;")}
            </li>
            <li>
              <strong>Meta (WhatsApp):</strong> {t("entrega das mensagens de WhatsApp;")}
            </li>
            <li>{t("serviços de e-mail e de armazenamento externo das cópias de segurança.")}</li>
          </Lista>
          <p>
            {t(
              "A empresa pode ativar outras integrações. Conforme a escolha dela, dados também podem ir para:",
            )}
          </p>
          <Lista>
            <li>{t("Meta, para redes sociais, API oficial do WhatsApp e medição de anúncios;")}</li>
            <li>
              {t(
                "Google, para medição de anúncios e para transformar uma localização compartilhada em endereço aproximado;",
              )}
            </li>
            <li>
              {t("provedores de canais de mensagem, prospecção, consulta de CNPJ e videochamada;")}
            </li>
            <li>{t("sistemas da própria empresa, por webhook, API ou conexão direta.")}</li>
          </Lista>
          <p>
            {t(
              "Alguns fornecedores são empresas estrangeiras e podem tratar dados fora do Brasil. Dados também podem ser entregues a autoridades quando a lei ou uma ordem válida exigir.",
            )}
          </p>
        </>
      ),
    },
    {
      id: "inteligencia-artificial",
      titulo: t("Inteligência artificial"),
      corpo: (
        <>
          <p>
            {t(
              "Quando a empresa usa inteligência artificial, o provedor recebe o que é preciso para a tarefa: trechos da conversa, dados do contato, áudios e imagens a interpretar e materiais cadastrados pela empresa.",
            )}
          </p>
          <p>
            {t(
              "Conforme a configuração da empresa, a inteligência artificial pode sugerir ou enviar respostas, classificar conversas, preencher dados e mover negócios no funil. Uma pessoa da equipe pode assumir a conversa.",
            )}
          </p>
          <p>
            {t(
              "Se uma decisão automatizada afetar seus interesses, você pode pedir a revisão dela à empresa que atende você.",
            )}
          </p>
        </>
      ),
    },
    {
      id: "prazos",
      titulo: t("Por quanto tempo ficam guardados"),
      corpo: (
        <>
          <p>{t("Os prazos padrão são:")}</p>
          <Lista>
            <li>
              <strong>{t("Contatos, conversas e negócios:")}</strong>{" "}
              {t("enquanto a conta existir, ou até a empresa excluir ou anonimizar os dados.")}
            </li>
            <li>
              <strong>{t("Mídia das conversas:")}</strong>{" "}
              {t("365 dias. A empresa pode mudar o prazo ou desligar a limpeza automática.")}
            </li>
            <li>
              <strong>{t("Histórico de formulários e de busca de novos clientes:")}</strong>{" "}
              {t("365 dias.")}
            </li>
            <li>
              <strong>{t("Registros de auditoria:")}</strong> {t("cinco anos.")}
            </li>
            <li>
              <strong>{t("Registros de uso da inteligência artificial:")}</strong> {t("400 dias.")}
            </li>
            <li>
              <strong>{t("Registros técnicos do que chega pelos canais:")}</strong>{" "}
              {t("sete dias para o conteúdo e 90 dias para o registro de recebimento.")}
            </li>
          </Lista>
          <p>
            {t(
              "Quando a conta de uma empresa é excluída a pedido, são apagados os dados e os arquivos dela e os acessos que pertenciam só a ela. Ficam o registro da exclusão e os registros de auditoria.",
            )}
          </p>
          <p>{t("Um dado apagado pode continuar por um período nas cópias de segurança.")}</p>
        </>
      ),
    },
    {
      id: "seguranca",
      titulo: t("Segurança e acesso da Estallo"),
      corpo: (
        <>
          <Lista>
            <li>{t("Cada empresa acessa só os próprios dados.")}</li>
            <li>
              {t(
                "O acesso depende de conta e nível de permissão. A verificação em duas etapas está disponível e pode ser exigida pela empresa.",
              )}
            </li>
            <li>
              {t(
                "A conexão com a plataforma usa HTTPS. CPF e chaves de integração são guardados com criptografia.",
              )}
            </li>
          </Lista>
          <p>
            {t(
              "Pessoas autorizadas da Estallo podem acessar dados de uma empresa para suporte, segurança e manutenção. Quando o suporte acompanha uma conta, cada sessão dura no máximo uma hora e fica registrada.",
            )}
          </p>
          <p>
            {t(
              "Nenhum sistema é totalmente seguro. Se houver um incidente com risco relevante, a Estallo faz as comunicações que a lei exige.",
            )}
          </p>
        </>
      ),
    },
    {
      id: "direitos",
      titulo: t("Seus direitos"),
      corpo: (
        <>
          <p>
            {t(
              "A LGPD garante a você confirmar se há tratamento, acessar seus dados, corrigir dados incompletos ou desatualizados, pedir anonimização ou eliminação, saber com quem foram compartilhados e revogar consentimento.",
            )}
          </p>
          <Lista>
            <li>
              <strong>{t("Se você é atendido por uma empresa que usa a plataforma:")}</strong>{" "}
              {t(
                "faça o pedido a ela, que decide sobre os seus dados. A Estallo ajuda a empresa a atender o pedido.",
              )}
            </li>
            <li>
              <strong>{t("Se você usa a plataforma ou visitou o site:")}</strong>{" "}
              {t("faça o pedido à Estallo pelo contato no fim desta página.")}
            </li>
          </Lista>
          <p>
            {t(
              "A empresa pode corrigir, exportar e anonimizar o cadastro de um contato na plataforma. A anonimização remove a identificação e o conteúdo das conversas, mantém um histórico sem esses dados e não pode ser desfeita.",
            )}
          </p>
          <p>{t("Você também pode reclamar à Autoridade Nacional de Proteção de Dados (ANPD).")}</p>
        </>
      ),
    },
    // A seção que o Google exige de todo app que pede acesso a dados de conta
    // Google: o que é lido, para quê, que não se vende nem treina modelo, o
    // selo de Uso Limitado e como desfazer. Cada frase aqui descreve o que o
    // código faz (escopos em `lib/plataformas-de-anuncio/google/oauth.ts`):
    // acrescentar acesso novo ao Google sem a frase correspondente descumpre a
    // política de dados de usuário do Google.
    {
      id: "dados-do-google",
      titulo: t("Dados do Google (Google Ads)"),
      corpo: (
        <>
          <p>
            {t(
              "Quando uma pessoa conecta uma conta Google à plataforma, os dados recebidos do Google são usados somente para a função que ela pediu:",
            )}
          </p>
          <Lista>
            <li>
              <strong>{t("Entrar com Google:")}</strong>{" "}
              {t(
                "receber o nome, o e-mail e a foto da conta para criar o acesso e identificar a pessoa.",
              )}
            </li>
            <li>
              <strong>{t("Google Ads:")}</strong>{" "}
              {t(
                "enviar ao Google Ads as vendas que um anúncio trouxe, para que ele aprenda com elas, criar e listar ações de conversão e ler as métricas das campanhas da própria conta de anúncios.",
              )}
            </li>
          </Lista>
          <p>
            {t(
              "Os dados do Google ficam na plataforma, não são vendidos, não são usados para publicidade e não são usados para treinar modelos de inteligência artificial. O uso e a transferência das informações recebidas das APIs do Google seguem a Política de Dados de Usuário dos Serviços de API do Google, incluindo os requisitos de Uso Limitado.",
            )}
          </p>
          <p>
            {t(
              "A Estallo retira a conexão do Google Ads a pedido. O sistema não pede mais acesso à Google Agenda. Quem conectou uma conta também pode revogar o acesso em",
            )}{" "}
            <a
              className={CLASSE_DO_LINK}
              href="https://myaccount.google.com/permissions"
              target="_blank"
              rel="noreferrer"
            >
              myaccount.google.com/permissions
            </a>
            .
          </p>
        </>
      ),
    },
    {
      id: "cookies",
      titulo: t("Cookies e armazenamento no navegador"),
      corpo: (
        <>
          <p>
            {t(
              "A plataforma usa cookies necessários para manter o login, lembrar a empresa ativa e proteger o acesso. Sem eles, não é possível entrar. O navegador também guarda preferências, como o tema e os avisos.",
            )}
          </p>
          <p>{t("O site e a plataforma não usam cookies de publicidade.")}</p>
        </>
      ),
    },
    {
      id: "criancas-e-adolescentes",
      titulo: t("Crianças e adolescentes"),
      corpo: (
        <p>
          {t(
            "O serviço é voltado a empresas e não se destina a menores de 18 anos. A empresa que atende crianças ou adolescentes deve cumprir as regras da lei para esses dados.",
          )}
        </p>
      ),
    },
    {
      id: "mudancas",
      titulo: t("Mudanças nesta política"),
      corpo: (
        <p>
          {t(
            "A Estallo pode atualizar esta política. A data no início da página mostra a versão em vigor. Mudanças importantes são avisadas antes de valer.",
          )}
        </p>
      ),
    },
    {
      id: "contato",
      titulo: t("Contato"),
      corpo: (
        <>
          <p>
            {t("Para dúvidas sobre privacidade ou para exercer seus direitos, fale com a Estallo.")}
          </p>
          {op.dpoEmail && (
            <p>
              {t("Encarregado de dados da Estallo:")}{" "}
              <a className={CLASSE_DO_LINK} href={`mailto:${op.dpoEmail}`}>
                {op.dpoEmail}
              </a>
            </p>
          )}
          <ContatoDaEstallo sistema={op.sistema} idioma={idioma} />
        </>
      ),
    },
  ];

  return (
    <DocumentoLegal
      titulo={t("Política de Privacidade")}
      resumo={t("Como o {sistema} trata dados pessoais e como exercer seus direitos.")}
      secoes={secoes}
      idioma={idioma}
    />
  );
}
