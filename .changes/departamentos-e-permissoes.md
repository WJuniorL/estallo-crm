---
impacto: capacidade_nova
secao: adicionado
titulo: Departamentos e permissões individuais limitam o que cada pessoa vê, exclui e exporta
---

O administrador cria departamentos em Equipe › Departamentos e define, para conversas, negócios, contatos, agentes, automações, relatórios e configurações, o que o grupo vê ("Sem acesso", "Só os meus", "Do departamento" ou "Todos") e se pode excluir e exportar. Também escolhe os canais e os funis que o grupo usa. Cada pessoa entra em no máximo um departamento e pode receber ajustes próprios em Equipe › pessoa › Permissões, que vencem o do departamento campo a campo. O papel continua sendo o teto: nenhuma permissão dá a um Leitor o que o papel não dá. Quem não tem departamento nem ajuste segue exatamente como antes, inclusive pela regra de "O que cada atendente enxerga". O administrador vê tudo.

A regra vale no banco, não só na tela. Conversas, mensagens, negócios, contatos e canais fora do alcance não aparecem em listas, buscas, relatórios, Realtime, notificações nem nas respostas do Otis. O rodízio não entrega conversa a quem não atende o canal. Itens que já estavam com a pessoa continuam atribuídos, somem da tela dela e abrem um aviso na Central (um por pessoa, atualizado a cada salvamento). Quem sai da organização sai também do departamento e perde os ajustes. Módulos com "Sem acesso" saem do menu e recusam a página.

A forma de distribuir conversas passa a ficar só em Configurações › Distribuição de atendimento: o cartão "Modo de roteamento" saiu de Equipe › Atendimento. Em Automações, a ação passa a se chamar "Definir responsável pelo negócio" e explica que ela define o dono do negócio, não quem recebe a conversa.

Banco: migration 0751 (tabela `departments`, colunas `department_id` e `permission_overrides` em `user_organizations`, policies restritivas). Quem não configurar departamentos só nota duas mudanças: o aviso da Central sobre uma conversa vai ao celular apenas de quem enxerga essa conversa pela regra de "O que cada atendente enxerga" (antes ia à equipe inteira), e o histórico de eventos deixa de ser lido diretamente pela sessão de quem tem acesso limitado.
