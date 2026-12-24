# Tarefas em pausa (registradas em 11/12/2026)

O trabalho foi retomado a pedido do dono. As mudanças estão no commit local da branch `feat/plano-expirado`.

Base da implantação: a série Otis e Otis Coins, migrations 0726 a 0737.

O próximo pacote inclui as migrations 0738 a 0741. O banco local aceitou a instalação e a reaplicação do baseline. A suíte completa de banco passou nas seis partes, com 3.805 testes aprovados, 27 pulados e uma falha esperada. Passaram também três jornadas no navegador, os testes unitários focados e os 41 scripts do kit em Linux, somando a rodada geral e os retestes. A rodada unitária completa anterior teve 21.932 testes aprovados e 89 falhas, incluindo limitações do ambiente Windows. Os casos afetados pelo pacote foram corrigidos e passaram nos retestes. A operação de produção ainda usa a versão anterior.

A prova de isolamento inclui a tabela de estornos. Com um estorno reservado no banco local, os papéis `anon` e `authenticated` recebem acesso negado e `service_role` consegue ler a linha. A varredura de RLS e os testes de estorno passaram juntos, com 116 casos.

As capturas dos testes locais mostram o bloqueio no computador em `evidence/cobranca-revendedor/plano-expirado-modal.png` e no celular em `evidence/cobranca-revendedor/plano-expirado-celular.png`. O estorno confirmado aparece em `evidence/otis/e2e-estorno-confirmado.png`.

---

## 1. Bloqueio por plano expirado

**Validado localmente.** A régua calcula cinco dias corridos a partir do vencimento. O painel ganhou o aviso de somente leitura e o modal de renovação. A migration 0738 protege as escritas diretas e as chamadas que gravam com o papel da função do banco. A régua tenta desligar os canais e registra quando o provedor está indisponível. A revisão também incluiu os retornos de conexão do Google Agenda, Google Ads e Nuvemshop. O teste no navegador passou com plano ativo, dentro do prazo após o vencimento, em somente leitura e renovado. O dublê do WhatsApp confirmou o logout e a remoção da sessão.

**Problema:** quem está com o plano vencido continua usando o sistema quase por inteiro (exemplo citado pelo dono: o usuário Elvis).

**O que implementar:**

1. **Tolerância de 5 dias corridos** após o vencimento, com avisos de renovação por e-mail e dentro da plataforma, dizendo o que acontece se não renovar.
2. **Depois dos 5 dias, modo somente leitura.** Nenhum dado é excluído: conversas, mensagens, leads, contatos, funis, etapas, automações, agentes de IA e configurações ficam preservados e consultáveis.
3. **Desconectar automaticamente todos os canais**, inclusive os números de WhatsApp. O histórico continua disponível.
4. **Bloquear:** criar/editar/excluir funis e etapas; criar/editar/executar automações; enviar ou receber mensagens pelos canais desconectados; enviar mensagem ao assistente de IA; criar/editar/usar agentes de IA; cadastrar/editar/movimentar leads; conectar canal novo; qualquer recurso que gaste créditos de IA; qualquer outra ação que crie, modifique ou exclua dados. Automações e agentes existentes têm a execução suspensa.
5. **Modal** ao entrar no sistema (decisão do dono, 24/12/2026) e sempre que a pessoa tentar uma ação restrita:
   - Título: "Seu plano está expirado"
   - Mensagem: "Sua assinatura não está ativa. Seus dados continuam armazenados com segurança, mas, para voltar a utilizar todas as funcionalidades da plataforma, é necessário renovar sua assinatura ou contratar um novo plano."
   - Botão principal: "Renovar ou contratar um plano", levando à página de contratação/renovação.
6. **Reativação automática** assim que o pagamento for confirmado, preservando tudo. Os canais podem ser reconectados pelo usuário.
7. **Bloqueio na tela e no servidor**: não pode ser contornado por chamada direta à API, MCP, webhook ou worker. Antes de concluir, revisar todas as funcionalidades atrás de brechas.
8. **Validar quatro cenários:** plano ativo; vencido dentro da tolerância; vencido depois da tolerância; renovado.

**Decisões do dono:**
- Vale para todos, inclusive quem já está vencido há mais de 5 dias: é bloqueado assim que a mudança for publicada, sem nova tolerância.
- Organização sem plano cadastrado (sem linha em `cobranca_assinaturas`, ex.: Prática Biomed, que paga por fora) continua liberada.

**Atenção:** pagar e renovar precisam continuar funcionando no modo somente leitura. Já existem a régua de cobrança (`lib/cobranca/`), o estado `em_atraso` e a suspensão de organização: reaproveitar antes de criar mecanismo novo.

---

## 2. Estorno de recarga e mensalidade na margem

### Estorno

**Validado localmente.** A migration 0741 reserva os coins durante o estorno e aplica o saldo na ordem das compras. A simulação em banco confirmou o limite de 20, a recusa em 21, o estorno direto no provedor e a repetição do mesmo aviso sem débito duplo. O teste no navegador confirmou o estorno iniciado em Admin › Tenants › empresa › Recargas de Otis Coins, com Stripe simulada.

**Regra do dono:** o estorno só pode ser feito se a pessoa **não usou mais de 20 coins daquela compra**. Se usou mais, não há estorno.

**O que implementar:**
- Botão **Estornar** no admin da plataforma. O servidor só permite com uso da compra ≤ 20 coins (consumo da recarga contado na ordem das compras, a mais antiga primeiro; a franquia do plano não conta).
- Ao estornar: reembolso integral pela API da Stripe, retirada dos coins do pacote (saldo nunca negativo), idempotente, com audit.
- Reembolso feito direto no painel da Stripe (o sistema não consegue impedir): o webhook relê a Stripe, retira o que restar dos coins e avisa o admin da plataforma quando a regra foi descumprida.
- O evento novo entra em `EVENTOS_DO_WEBHOOK_STRIPE`; depois do deploy é preciso colar a chave da Stripe de novo em Admin › Planos e assinatura.

**Ponto a conferir com o jurídico:** o Código de Defesa do Consumidor dá 7 dias de desistência em compra pela internet, e a regra dos 20 coins pode ser questionada quando o comprador for consumidor.

**Publicação:** reconecte a chave em Admin › Planos e assinatura › Conexão para registrar os eventos `refund.created`, `refund.updated` e `refund.failed`. Uma chave restrita precisa permitir consultar recargas e ler e criar estornos. [Eventos de estorno da Stripe](https://docs.stripe.com/api/events/types)

### Mensalidade na margem

**Validado localmente.** A migration 0739 e o painel mostram a mensalidade equivalente no cálculo. A prova no banco confirmou a divisão por 6 ou 12 e excluiu atraso e teste grátis.

A margem em `/admin/usage` conta só recargas menos custo de IA. Incluir a mensalidade: preço do plano de cada organização, convertido para valor mensal nos planos semestral e anual. Plano em atraso ou em teste grátis não conta como receita. Código: `lib/otis/margem.ts` e `fn_admin_otis_uso` (migration 0736).

---

## 3. Assistente Otis: sem limite diário e criando mais coisas

**Validado em testes unitários.** O teste de 101 perguntas passou. As propostas de agente e automação seguem a rota comum do recurso depois da confirmação. A migration 0740 inclui as duas ações.

1. **Remover o teto de 100 perguntas por dia** por organização (`lib/otis/assistente.ts`). Motivo do dono: cada pergunta já gasta créditos do usuário, então ele decide até onde quer ir. Os limites por pergunta (consultas, passos, tamanho da resposta) não foram citados e permanecem.
2. **O Otis passa a criar também agentes de IA e automações**, além de funil. Mesma regra do funil: o modelo só propõe, a pessoa confirma na tela, e a execução passa pela rota normal com o papel dela. Agente nasce como rascunho e automação nasce desativada. Hoje `otis_propostas` aceita uma ação só (CHECK no banco) e a rota `app/api/v1/otis/propostas/[id]/confirmar` precisa de um ramo por ação; as ferramentas ficam em `lib/otis/ferramentas.ts`.

---

## 4. Remover a HostGator

**Pedido do dono:** "Remova toda informação sobre hostgator e suporte a ela, não utilizamos hostgator."

**Antes de apagar:** mapear o que a produção e o CI da Estallo ainda usam de `hostgator-setup-kit/` (por exemplo `marca-emails.sh`, que sobe os modelos de e-mail, além de `update.sh`, os testes de shell e referências em compose e workflows). O que estiver em uso é mantido com nome neutro; o resto sai, junto dos textos e documentos.

**Validado localmente em Linux.** A operação e o CI apontam para `vps-setup-kit/`. O instalador mantém a atualização, os modelos de e-mail, os diagnósticos e o backup. A ponte no caminho antigo permite terminar uma atualização já iniciada por uma versão publicada. Registros históricos da implantação continuam no changelog e nos arquivos de planejamento.

---

## 5. Atualização de segurança do Next.js

**Build validado localmente.** O pnpm atualizou a dependência e o lockfile para Next.js 16.5.1. Essa versão inclui correções posteriores ao alerta em 16.4.0. [Release do Next.js 16.5.1](https://github.com/vercel/next.js/releases/tag/v16.5.1)

No build, o Next.js 16.4.0 avisou que há uma atualização de segurança recomendada (aviso de `next/dist/lib/upgrade/nudge.js`, sugerindo `next upgrade --agent=security`). Avaliar qual é a falha e se ela atinge este projeto, atualizar a versão e rodar as suítes completas e o build. Não rodar o comando de upgrade sem revisar o que ele altera.

---

## Também pendente, por decisão do dono

- Preço da voz ao vivo (hoje 0 coins): definir quando a funcionalidade estiver completa.
- Posição do botão do Otis no computador (hoje reserva uma faixa no rodapé): o dono vai ver em produção e decidir.

---

## Custo de IA reservado à plataforma

A migration 0737 protege as leituras diretas pela API do banco. A empresa acompanha seu consumo em Otis Coins.
