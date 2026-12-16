---
impacto: capacidade_nova
secao: adicionado
titulo: Dashboard em três abas: Visão geral, Inteligência artificial e Atendimento
---

Análise › Dashboard (`/app/dashboard`) reúne vendas, IA e atendimento numa tela só, com período, filtros, comparação com o intervalo anterior e exportação em CSV. A aba e o período ficam no endereço da página. **Visão geral:** valor vendido, novos leads, oportunidades ganhas e perdidas, taxa de ganho, carteira atual por etapa, origem dos leads, motivos de perda e oportunidades sem avançar há 7 dias ou mais. Os números abrem a lista de negócios por trás deles. Valores em moedas diferentes não são somados. **Inteligência artificial** (a partir de gestor): conversas com resposta da IA, encerradas sem passar pela equipe, transferidas e os motivos, e créditos por agente. Automações e o Otis ficam fora dessa conta. **Atendimento:** fila e conversas em atendimento agora, entradas, encerramentos e tempo até a primeira resposta por pessoa.

O histórico de atendimento começa na atualização, porque antes disso o sistema não gravava cada entrada na fila e cada encerramento. As conversas abertas nesse momento já aparecem na fila. Períodos anteriores mostram desde quando há histórico, sem estimativa. O registro usa a tabela nova `atendimento_episodios` (migration 0746), que entra pelo `baseline.sql` sem passo manual e não guarda texto de mensagem. O atendente continua vendo só os negócios e as conversas que já pode ver no CRM.
