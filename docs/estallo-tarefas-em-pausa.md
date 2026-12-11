# Tarefas em pausa (registradas em 11/12/2026)

**Nada aqui foi implementado.** Em 11/12/2026 o dono do produto aprovou estas cinco tarefas e pediu para deixá-las em pausa: serão feitas em outro momento, só quando ele pedir.

Base: a série Otis / Otis Coins (migrations 0726 a 0736). Fazer uma de cada vez, na ordem abaixo.

---

## 1. Bloqueio por plano expirado

**Problema:** quem está com o plano vencido continua usando o sistema quase por inteiro (exemplo citado pelo dono: o usuário Elvis).

**O que implementar:**

1. **Tolerância de 5 dias corridos** após o vencimento, com avisos de renovação por e-mail e dentro da plataforma, dizendo o que acontece se não renovar.
2. **Depois dos 5 dias, modo somente leitura.** Nenhum dado é excluído: conversas, mensagens, leads, contatos, funis, etapas, automações, agentes de IA e configurações ficam preservados e consultáveis.
3. **Desconectar automaticamente todos os canais**, inclusive os números de WhatsApp. O histórico continua disponível.
4. **Bloquear:** criar/editar/excluir funis e etapas; criar/editar/executar automações; enviar ou receber mensagens pelos canais desconectados; enviar mensagem ao assistente de IA; criar/editar/usar agentes de IA; cadastrar/editar/movimentar leads; conectar canal novo; qualquer recurso que gaste créditos de IA; qualquer outra ação que crie, modifique ou exclua dados. Automações e agentes existentes têm a execução suspensa.
5. **Modal** sempre que a pessoa tentar uma ação restrita:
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

**Regra do dono:** o estorno só pode ser feito se a pessoa **não usou mais de 20 coins daquela compra**. Se usou mais, não há estorno.

**O que implementar:**
- Botão **Estornar** no admin da plataforma. O servidor só permite com uso da compra ≤ 20 coins (consumo da recarga contado na ordem das compras, a mais antiga primeiro; a franquia do plano não conta).
- Ao estornar: reembolso integral pela API da Stripe, retirada dos coins do pacote (saldo nunca negativo), idempotente, com audit.
- Reembolso feito direto no painel da Stripe (o sistema não consegue impedir): o webhook relê a Stripe, retira o que restar dos coins e avisa o admin da plataforma quando a regra foi descumprida.
- O evento novo entra em `EVENTOS_DO_WEBHOOK_STRIPE`; depois do deploy é preciso colar a chave da Stripe de novo em Admin › Planos e assinatura.

**Ponto a conferir com o jurídico:** o Código de Defesa do Consumidor dá 7 dias de desistência em compra pela internet, e a regra dos 20 coins pode ser questionada quando o comprador for consumidor.

**Hoje:** estorno na Stripe não retira coins; o ajuste é manual no banco.

### Mensalidade na margem

A margem em `/admin/usage` conta só recargas menos custo de IA. Incluir a mensalidade: preço do plano de cada organização, convertido para valor mensal nos planos semestral e anual. Plano em atraso ou em teste grátis não conta como receita. Código: `lib/otis/margem.ts` e `fn_admin_otis_uso` (migration 0736).

---

## 3. Assistente Otis: sem limite diário e criando mais coisas

1. **Remover o teto de 100 perguntas por dia** por organização (`lib/otis/assistente.ts`). Motivo do dono: cada pergunta já gasta créditos do usuário, então ele decide até onde quer ir. Os limites por pergunta (consultas, passos, tamanho da resposta) não foram citados e permanecem.
2. **O Otis passa a criar também agentes de IA e automações**, além de funil. Mesma regra do funil: o modelo só propõe, a pessoa confirma na tela, e a execução passa pela rota normal com o papel dela. Agente nasce como rascunho e automação nasce desativada. Hoje `otis_propostas` aceita uma ação só (CHECK no banco) e a rota `app/api/v1/otis/propostas/[id]/confirmar` precisa de um ramo por ação; as ferramentas ficam em `lib/otis/ferramentas.ts`.

---

## 4. Remover a HostGator

**Pedido do dono:** "Remova toda informação sobre hostgator e suporte a ela, não utilizamos hostgator."

**Antes de apagar:** mapear o que a produção e o CI da Estallo ainda usam de `hostgator-setup-kit/` (por exemplo `marca-emails.sh`, que sobe os modelos de e-mail, além de `update.sh`, os testes de shell e referências em compose e workflows). O que estiver em uso é mantido com nome neutro; o resto sai, junto dos textos e documentos.

---

## 5. Atualização de segurança do Next.js

No build, o Next.js 16.4.0 avisou que há uma atualização de segurança recomendada (aviso de `next/dist/lib/upgrade/nudge.js`, sugerindo `next upgrade --agent=security`). Avaliar qual é a falha e se ela atinge este projeto, atualizar a versão e rodar as suítes completas e o build. Não rodar o comando de upgrade sem revisar o que ele altera.

---

## Também pendente, por decisão do dono

- Preço da voz ao vivo (hoje 0 coins): definir quando a funcionalidade estiver completa.
- Posição do botão do Otis no computador (hoje reserva uma faixa no rodapé): o dono vai ver em produção e decidir.

---

## Brecha conhecida: custo da IA legível direto pela API do banco

As telas e as rotas já não mostram à organização o custo da IA em dinheiro. Mas um membro com conhecimento técnico ainda consegue ler `llm_calls.cost_cents` (e o orçamento e o teto do plano) direto pela REST do Supabase, porque a RLS filtra linha, não coluna. Fechar pede uma migration de permissões por coluna e o ajuste das leituras feitas com a sessão do usuário.
