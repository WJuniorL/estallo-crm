# Otis, agentes de IA e Otis Coins

Todas as empresas da Estallo usam **Luna** como modelo de conversa. A Estallo cuida do provedor, do modelo e da chave de IA. A empresa configura o que o agente faz, como responde, quais materiais consulta e quando chama uma pessoa. Não há catálogo de modelos para escolher nem chave de IA para cadastrar.

## Conversar com o Otis

No computador, clique no rosto do Otis no canto inferior direito. No celular, toque em **Otis** na barra inferior. O chat abre sobre a tela atual ou dentro do Inbox. A conversa é privada para quem a abriu, e o Otis respeita as permissões dessa pessoa na empresa ativa.

O Otis é o assistente da equipe. Os agentes de atendimento conversam com os clientes da empresa. Você pode pedir ao Otis que consulte vendas e atendimentos ou prepare um funil, um agente ou uma automação. Confira a proposta antes de confirmar. O agente nasce como rascunho e a automação começa desativada.

## Consultar o saldo da empresa

Gerentes e administradores veem o saldo no topo da tela e podem abrir **Configurações → Inteligência Artificial → Uso e orçamento** e consultar o cartão **Saldo de OC** em `/app/ai/usage`.

- O saldo disponível soma a franquia mensal restante e as recargas. O cartão também informa a franquia do plano e a próxima renovação.
- **OC no período** mostra o consumo no intervalo selecionado. As perguntas ao Otis consomem coins e já entram nesse total. Não há limite diário de 100 perguntas.
- O administrador da empresa pode comprar pacotes em **Recarregar Otis Coins** quando a recarga está disponível. Os créditos entram após a confirmação do pagamento e os coins comprados não expiram.
- Com o bloqueio padrão, quando o saldo já não cobre um atendimento, o botão fica triste e aparece um aviso. A equipe assume as conversas. Quando volta a haver saldo suficiente, o automático pode retomar o atendimento. A equipe deve conferir as mensagens que ficaram sem resposta durante a pausa.

A empresa acompanha o consumo em coins. Só a administração da plataforma vê o custo monetário do provedor de IA. O preço de venda dos pacotes aparece para quem pode recarregar.

## Referência técnica da Estallo

O [motor da plataforma](../lib/ai/modelo-da-plataforma.ts) resolve um único modelo de conversa para todas as organizações. O padrão da Estallo é OpenAI com `gpt-6-luna`. A configuração do servidor permite uma substituição global por `AI_PROVIDER` e `AI_MODEL`. Aplicativo e worker devem usar a mesma configuração e a chave da instalação. Campos de modelo e credencial de versões antigas dos agentes são históricos.

Áudio e indexação de documentos usam recursos especializados gerenciados pela plataforma. Consulte as [tarifas em coins](../lib/otis/precos.ts), as [regras de saldo](../lib/otis/gate.ts) e os [pacotes de recarga](../lib/otis/pacotes.ts).
