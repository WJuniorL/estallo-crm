/** Abre o tour de novo (item do menu da pessoa). */
export const EVENTO_ABRIR_TOUR = "estallo:abrir-tour";

export interface PassoDoTour {
  id: string;
  /** Tela mostrada atrás do passo; ausente = não navega. */
  href?: string;
  /** Seletor do que fica em destaque; ausente = o item do menu de `href`. */
  alvo?: string;
  titulo: string;
  texto: string;
}

/**
 * O tour de boas-vindas de quem começa o teste grátis: as telas que fazem alguém
 * entender o produto, na ordem em que se usa. Textos são chaves do dicionário.
 * Passo cuja tela a pessoa não alcança pelo menu é pulado (`TourDeBoasVindas`).
 */
export const PASSOS_DO_TOUR: readonly PassoDoTour[] = [
  {
    id: "boas-vindas",
    titulo: "Boas-vindas ao seu CRM",
    texto:
      "Eu sou o Otis. Em um minuto, mostro onde fica cada coisa para você começar a atender e vender pelo WhatsApp.",
  },
  {
    id: "conexoes",
    href: "/app/connections",
    titulo: "Conecte seu WhatsApp",
    texto: "Tudo começa aqui. Leia o QR Code com o celular e as conversas passam a chegar no CRM.",
  },
  {
    id: "inbox",
    href: "/app/inbox",
    titulo: "Atenda em um só lugar",
    texto:
      "O Inbox reúne as conversas de todos os números. A equipe responde junto, e cada conversa tem uma pessoa responsável.",
  },
  {
    id: "funil",
    href: "/app/kanban",
    titulo: "Acompanhe cada venda",
    texto:
      "No funil, cada lead é um card. Arraste entre as etapas para saber o que está perto de fechar e o que parou.",
  },
  {
    id: "agentes",
    href: "/app/ai/agents",
    titulo: "Coloque a IA para atender",
    texto:
      "Crie um agente com as informações da sua empresa. Ele responde os clientes e chama a equipe quando precisa.",
  },
  {
    id: "automacoes",
    href: "/app/automations",
    titulo: "Automatize o que se repete",
    texto:
      "Mensagens de retorno, tarefas e mudanças de etapa acontecem sozinhas, com as regras que você definir.",
  },
  {
    id: "dashboard",
    href: "/app/dashboard",
    titulo: "Veja os resultados",
    texto: "O Dashboard mostra atendimentos, vendas e o desempenho da equipe no período que você escolher.",
  },
  {
    id: "otis",
    alvo: "[data-botao-otis]",
    titulo: "Peça ajuda ao Otis",
    texto:
      "Ficou com dúvida? Fale comigo. Eu consulto seus dados e monto funis, agentes e automações com a sua confirmação.",
  },
  {
    id: "fim",
    titulo: "Tudo pronto para começar",
    texto:
      "O primeiro passo é conectar o seu WhatsApp. Para rever este tour, abra o menu do seu perfil, no canto superior direito.",
  },
];
