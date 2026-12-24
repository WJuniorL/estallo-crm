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

export const metadata: Metadata = { title: "Termos de Uso" };

/**
 * O contrato entre a Estallo e a empresa que assina. Cada regra descreve o que
 * o produto faz hoje; os números (tolerância, estorno) são conferidos contra o
 * código em `page.test.tsx`. Mudou a regra, mude a frase e a data.
 */
export default async function TermsPage() {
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
      id: "quem-oferece",
      titulo: t("Quem oferece o serviço"),
      corpo: (
        <>
          <p>
            {t(
              "O {sistema} é um serviço por assinatura da Estallo, CNPJ {cnpj}. A Estallo hospeda, mantém e administra a plataforma. A empresa que assina não precisa instalar nada.",
            )}
          </p>
          <p>
            {t(
              "Nestes termos, “empresa” é quem contrata o serviço, “usuário” é cada pessoa que acessa a conta da empresa e “contato” é cada pessoa que a empresa atende.",
            )}
          </p>
          <p>
            {t(
              "Ao criar uma conta ou usar o serviço, você aceita estes termos. Quem cria a conta em nome de uma empresa declara ter autorização para isso.",
            )}
          </p>
          {op.empresa && (
            <p>
              {t("A empresa contratante da conta em que você está agora é")}{" "}
              <strong>{op.empresa.nome}</strong>
              {op.empresa.cnpj && ` (CNPJ ${op.empresa.cnpj})`}
            </p>
          )}
        </>
      ),
    },
    {
      id: "o-servico",
      titulo: t("O que o serviço faz"),
      corpo: (
        <>
          <p>
            {t(
              "O {sistema} reúne atendimento e vendas em um só lugar: conversas de WhatsApp e de outros canais que a empresa conectar, contatos, funil, tarefas, campanhas, automações, relatórios e assistentes de inteligência artificial.",
            )}
          </p>
          <p>
            {t(
              "Os recursos e os limites variam conforme o plano. Algumas funções dependem de serviços de terceiros ou precisam ser liberadas pela Estallo.",
            )}
          </p>
        </>
      ),
    },
    {
      id: "conta",
      titulo: t("Conta e usuários"),
      corpo: (
        <Lista>
          <li>{t("Informe dados verdadeiros e mantenha o cadastro da empresa atualizado.")}</li>
          <li>
            {t(
              "O acesso é pessoal. Não compartilhe sua senha e avise a Estallo se suspeitar de uso indevido.",
            )}
          </li>
          <li>
            {t(
              "Quem administra a conta escolhe quem entra, o que cada pessoa pode fazer e se a verificação em duas etapas é obrigatória.",
            )}
          </li>
          <li>{t("A empresa responde pelo que os usuários dela fazem na plataforma.")}</li>
          <li>
            {t("A criação de uma conta pode depender de convite ou de aprovação da Estallo.")}
          </li>
        </Lista>
      ),
    },
    {
      id: "planos-e-cobranca",
      titulo: t("Planos, teste grátis e cobrança"),
      corpo: (
        <>
          <p>
            {t(
              "Os planos, os preços e os limites de cada um aparecem na tela Plano e cobrança antes da contratação. A assinatura pode ser mensal, semestral ou anual.",
            )}
          </p>
          <Lista>
            <li>
              <strong>{t("Teste grátis:")}</strong>{" "}
              {t(
                "quando houver, o prazo aparece na plataforma. Se você assinar durante o teste, a primeira cobrança sai no fim dele. Se faltarem cerca de dois dias ou menos, ela pode sair na hora.",
              )}
            </li>
            <li>
              <strong>{t("Pagamento:")}</strong>{" "}
              {t(
                "a assinatura é paga com cartão, em página da Stripe. Os dados do cartão são informados direto à Stripe.",
              )}
            </li>
            <li>
              <strong>{t("Renovação:")}</strong>{" "}
              {t("a assinatura renova sozinha no fim de cada período, até ser cancelada.")}
            </li>
            <li>
              <strong>{t("Troca de plano:")}</strong>{" "}
              {t(
                "com o plano já pago, ao subir você paga a diferença proporcional ao tempo que falta, e o plano novo vale quando o pagamento é confirmado. Ao reduzir, a mudança vale na renovação, sem devolução do período já pago. O uso atual precisa caber no plano novo.",
              )}
            </li>
          </Lista>
        </>
      ),
    },
    {
      id: "falta-de-pagamento",
      titulo: t("Falta de pagamento"),
      corpo: (
        <>
          <p>
            {t(
              "Se o pagamento não for confirmado, ou se o teste ou o período pago terminar sem uma nova assinatura, a conta continua funcionando por cinco dias corridos. A Estallo avisa na plataforma e, quando possível, por e-mail.",
            )}
          </p>
          <p>
            {t(
              "Depois desse prazo, a conta fica em modo somente leitura. Envios, automações e inteligência artificial param, e os canais são desconectados. Os dados continuam guardados e disponíveis para consulta.",
            )}
          </p>
          <p>
            {t(
              "Quando o pagamento é confirmado, a conta volta a operar. Os canais precisam ser conectados de novo.",
            )}
          </p>
        </>
      ),
    },
    {
      id: "cancelamento",
      titulo: t("Cancelamento e reembolso"),
      corpo: (
        <>
          <p>
            {t(
              "Quem administra a conta pode cancelar a assinatura na tela Plano e cobrança. O acesso continua até o fim do período já pago, e não há reembolso proporcional.",
            )}
          </p>
          <p>
            {t(
              "Cancelar a assinatura não apaga os dados da empresa. Para excluir a conta, fale com o suporte. A exclusão é definitiva, então guarde antes uma cópia do que precisar.",
            )}
          </p>
          <p>
            {t(
              "Nada nestes termos reduz direitos garantidos por lei, inclusive o direito de arrependimento, quando ele se aplicar.",
            )}
          </p>
        </>
      ),
    },
    {
      id: "otis-coins",
      titulo: t("Otis Coins"),
      corpo: (
        <>
          <p>
            {t(
              "Otis Coins são os créditos usados pelas funções de inteligência artificial. Eles só servem dentro da plataforma.",
            )}
          </p>
          <Lista>
            <li>
              {t(
                "Cada plano inclui uma quantidade por mês. O que sobra dessa quantidade não passa para o mês seguinte.",
              )}
            </li>
            <li>
              {t(
                "As recargas são compras avulsas. Os coins da recarga não expiram e só são usados depois dos coins do plano.",
              )}
            </li>
            <li>
              {t(
                "Cada ação de inteligência artificial tem um consumo definido. Sem saldo, essas funções param e a equipe continua podendo atender.",
              )}
            </li>
            <li>
              {t(
                "Uma recarga pode ser estornada por inteiro se até 20 coins daquela compra tiverem sido usados. O pedido é feito ao suporte.",
              )}
            </li>
          </Lista>
        </>
      ),
    },
    {
      id: "inteligencia-artificial",
      titulo: t("Inteligência artificial"),
      corpo: (
        <Lista>
          <li>
            {t(
              "Os assistentes respondem e agem conforme as instruções, os materiais e as permissões que a empresa configura.",
            )}
          </li>
          <li>
            {t(
              "Respostas de inteligência artificial podem conter erros. A empresa deve testar o assistente, acompanhar as conversas e corrigir o que for preciso.",
            )}
          </li>
          <li>
            {t(
              "Decisões sobre preço, prazo, saúde, crédito ou obrigação legal precisam de conferência humana.",
            )}
          </li>
          <li>
            {t(
              "O Otis, assistente da plataforma, pode propor funis, agentes e automações. Ele só cria depois que um usuário confirma.",
            )}
          </li>
          <li>
            {t(
              "Cabe à empresa informar os contatos sobre o uso de inteligência artificial quando a lei exigir.",
            )}
          </li>
        </Lista>
      ),
    },
    {
      id: "whatsapp",
      titulo: t("WhatsApp e outros canais"),
      corpo: (
        <>
          <p>
            {t(
              "A empresa usa os próprios números e contas e deve seguir as regras de cada serviço conectado. O WhatsApp pertence à Meta, e a Estallo não controla as decisões dela.",
            )}
          </p>
          <p>
            {t(
              "A conexão por QR code usa a função de aparelhos conectados do WhatsApp e não é a API oficial da Meta. O número pode ser limitado ou bloqueado pelo WhatsApp. A Estallo não garante que isso não vai acontecer e não consegue desfazer um bloqueio.",
            )}
          </p>
          <p>
            {t(
              "Só envie mensagens a quem autorizou ou tem uma relação com a empresa que justifique o contato. Guarde a prova dessa autorização.",
            )}
          </p>
          <p>
            {t(
              "Quando um contato pede com clareza para parar de receber mensagens, a plataforma bloqueia novos envios para ele. A empresa também deve respeitar os pedidos feitos por outros meios.",
            )}
          </p>
        </>
      ),
    },
    {
      id: "uso-aceitavel",
      titulo: t("Uso aceitável"),
      corpo: (
        <>
          <p>{t("Não é permitido usar o serviço para:")}</p>
          <Lista>
            <li>
              {t(
                "enviar spam ou mensagens em massa sem autorização, nem contornar pedidos de descadastro;",
              )}
            </li>
            <li>
              {t("praticar fraude, golpe, assédio, discriminação ou outra atividade ilegal;")}
            </li>
            <li>{t("distribuir vírus ou conteúdo que viole direitos de outras pessoas;")}</li>
            <li>
              {t(
                "acessar dados de outra empresa ou tentar burlar limites e controles de segurança;",
              )}
            </li>
            <li>
              {t("usar dados de contatos para finalidade diferente da que justificou a coleta.")}
            </li>
          </Lista>
          <p>
            {t(
              "A Estallo pode suspender ou encerrar o acesso em caso de uso ilegal, risco à segurança ou descumprimento destes termos. Sempre que possível, avisa antes e explica o motivo.",
            )}
          </p>
        </>
      ),
    },
    {
      id: "dados-da-empresa",
      titulo: t("Dados da empresa"),
      corpo: (
        <>
          <p>
            {t(
              "Contatos, conversas, arquivos, negócios e materiais que a empresa coloca na plataforma continuam sendo dela. A Estallo usa esses dados para prestar, proteger e dar suporte ao serviço e para cumprir a lei.",
            )}
          </p>
          <p>
            {t(
              "A empresa decide por que e como trata os dados dos contatos dela. Por isso, responde pela base legal, pelos avisos e pelos pedidos dessas pessoas. A Estallo trata esses dados em nome da empresa.",
            )}
          </p>
          <p>
            {t(
              "Quem acessa os dados, com quem são compartilhados e por quanto tempo ficam guardados está na",
            )}{" "}
            <a className={CLASSE_DO_LINK} href="/legal/privacy">
              {t("Política de Privacidade")}
            </a>
            .
          </p>
        </>
      ),
    },
    {
      id: "disponibilidade",
      titulo: t("Disponibilidade e suporte"),
      corpo: (
        <>
          <p>
            {t(
              "A Estallo trabalha para manter o serviço no ar, mas não garante funcionamento sem interrupções. Pode haver manutenção, falha ou indisponibilidade de serviços de terceiros, como WhatsApp, inteligência artificial, pagamento e hospedagem.",
            )}
          </p>
          <p>
            {t(
              "O suporte é feito pelos canais indicados no fim desta página. A responsabilidade de cada parte segue a lei brasileira.",
            )}
          </p>
        </>
      ),
    },
    {
      id: "propriedade-intelectual",
      titulo: t("Propriedade intelectual"),
      corpo: (
        <>
          <p>
            {t(
              "A assinatura dá à empresa o direito de usar a plataforma enquanto estiver ativa. Ela não transfere a marca, o software nem outros direitos da Estallo ou de quem os licenciou.",
            )}
          </p>
          <p>
            {t(
              "A plataforma inclui componentes de código aberto, que seguem as próprias licenças.",
            )}
          </p>
        </>
      ),
    },
    {
      id: "mudancas",
      titulo: t("Mudanças nestes termos"),
      corpo: (
        <p>
          {t(
            "A Estallo pode atualizar estes termos. A data no início da página mostra a versão em vigor. Mudanças importantes são avisadas antes de valer.",
          )}
        </p>
      ),
    },
    {
      id: "lei-aplicavel",
      titulo: t("Lei aplicável"),
      corpo: (
        <p>
          {t(
            "Estes termos seguem as leis do Brasil. Se houver um problema, fale primeiro com o suporte para tentarmos resolver.",
          )}
        </p>
      ),
    },
    {
      id: "contato",
      titulo: t("Contato"),
      corpo: (
        <>
          <p>{t("Para dúvidas, cobrança, cancelamento ou suporte, fale com a Estallo.")}</p>
          <ContatoDaEstallo sistema={op.sistema} idioma={idioma} />
        </>
      ),
    },
  ];

  return (
    <DocumentoLegal
      titulo={t("Termos de Uso")}
      resumo={t("As regras para usar o {sistema}. Leia antes de criar sua conta.")}
      secoes={secoes}
      idioma={idioma}
    />
  );
}
