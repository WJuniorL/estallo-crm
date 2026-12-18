---
impacto: capacidade_nova
secao: adicionado
titulo: Importar e exportar leads dentro do funil, nome único "Lead" no produto e o Otis sem reservar faixa na tela
---

O cabeçalho de cada funil ganha **Importar** (a mesma planilha CSV que já existia na lista de funis, agora com o quadro atualizando sozinho ao terminar) e **Exportar**, que baixa um CSV dos leads do funil, ou só dos que estão na tela quando há filtro. A planilha exportada tem os cabeçalhos do importador e volta pelo "Importar" sem aviso de coluna desconhecida; cada exportação fica na auditoria (`lead.exported`). O card do funil passa a se chamar **Lead** em todo o produto: o rótulo do cartão não é mais renomeável por funil (o funil semeado de e-commerce trazia "Cliente" e "Pedido"), a seção "Pedidos recentes" saiu do painel do contato no Inbox, e o Dashboard, as automações, os webhooks, as permissões e os e-mails de aviso dizem "lead" onde diziam "negócio" ou "oportunidade". Só os rótulos de ganho e de perda continuam configuráveis por funil. O botão flutuante do Otis deixa de reservar uma faixa de 64px no rodapé: flutua por cima do conteúdo, como o chat suspenso, e o funil volta a usar a altura inteira. Nenhuma mudança de banco.
