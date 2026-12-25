---
impacto: capacidade_nova
secao: adicionado
titulo: Documentação pública da API, e API Tokens que só oferece o que funciona
---
A API tem agora uma página de referência em `/developer/documentation`, aberta sem login: autenticação, permissões, todas as rotas que aceitam token, com exemplos em cURL e JavaScript, erros, paginação e limites. O link fica no topo de Configurações › API Tokens.

Ao criar um token, a tela explica o que ele permite, avisa quando a combinação escolhida não funcionaria e oferece prazos de validade prontos (1 ano por padrão). A chave recém-criada não some mais com um clique fora da janela. Saíram da lista quatro permissões que nenhuma rota usava. "Ler contatos", "Editar leads" e "Enviar mensagens" passam a valer sozinhas nas rotas da API: antes só as permissões de "Agentes de IA de fora" abriam essas rotas.

Para quem já integra: cada token tem limite de 120 chamadas por minuto, leituras inclusive; passar do limite de tentativas com chave errada responde com o código `rate_limited`; as respostas de contato não trazem mais o campo interno `cpf_hash`; criar ou renomear um agente com nome repetido responde 409 com a explicação; e erros internos deixam de expor detalhes técnicos.
