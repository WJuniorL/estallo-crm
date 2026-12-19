# Tela a tela — a ordem que o sistema impõe, os campos e o que cada um faz

Os rótulos abaixo são os do menu **Agente de IA** (v1.17.0). Cada peça exige a anterior: o
schema recusa publicar agente sem número conectado e sem credencial validada; fluxo só roda
publicado; material só vale com indexação pronta.

## 1. Conexões — o número (pré-requisito de tudo)

O onboarding conecta por QR. Para conferir: **Conexões** → o número aparece com status *WORKING*.
Número novo em modo de teste (lista de telefones autorizados) fica assim até alguém liberar na
Central de avisos — o agente não responde a estranhos até lá. Proteção de envio (janela, ritmo,
aquecimento) fica no próprio número.

## 2. IA › Credenciais

**Adicionar** → provedor (Anthropic, OpenAI, Google, OpenRouter), um nome ("Chave principal") e a
chave. A validação roda em segundo plano contra o provedor; só credencial **validada** publica um
agente. Sem credencial, o agente pode usar a chave da instalação (a do `.env`) para Anthropic,
OpenAI e OpenRouter — Google só funciona como credencial daqui. A chave da OpenAI para áudio e
base de conhecimento entra aqui também.

## 3. IA › Provedores

Um modelo por **ponto de uso**: atendimento (precisa usar ferramentas), roteador (classificador —
um modelo barato basta), retornos agendados, transcrição de áudio, embeddings (fixo: `text-embedding-3-small`
da OpenAI). "Automático" usa o provedor padrão da organização. É aqui que se troca de provedor
depois da instalação.

## 4. Funil — Configurações › Funis e Etapas do funil

Crie o funil com o nome do pacote; etapas na ordem, marcando exatamente uma como **ganhou** e uma
como **perdeu** (o sistema recusa duas). Em cada etapa, o **passo do agente** (novo, contatado,
qualificando, qualificado, negociando, ganhou, perdeu) — é o mapa que deixa o agente mover o lead;
etapa sem passo o agente não usa. Vocabulário (como chamar cliente/negócio/ganhou/perdeu) e
motivos de perda ficam na configuração do funil. O primeiro funil ativo vira o padrão.

## 5. IA › Conhecimento ("O que o agente sabe")

**Adicionar material** → tipo: *FAQ* (pares pergunta/resposta — cole em markdown com
`## Pergunta:` / `## Resposta:` ou preencha os pares), *documento* (PDF, MD ou TXT até 20 MB; ou
texto colado), *catálogo* (vem da loja integrada) e *conversas* (aprendizado automático). Nome
único por material. A indexação é assíncrona: o material aparece como "pronto" quando indexado;
sem chave da OpenAI ele fica sem indexar e a tela avisa. Materiais são da organização; cada agente
escolhe quais usa.

## 6. IA › Automações

Não existe mais o motor "Follow-up": **Automações é um motor só** (regras QUANDO → SE → ENTÃO, com
espera e histórico), em *IA › Automações* (`/app/automations`; o endereço antigo
`/app/ai/followups` só redireciona). Contrato completo: `docs/specs/automacoes-crm.md`.

**Começar de um template** é o caminho curto: aba **Templates**, com categorias Vendas,
Atendimento, Produtividade, Relacionamento e **Clínica** (reagendar quem faltou, acompanhar depois
do atendimento, parabéns no aniversário, avisar quando o lead parar na etapa). **Usar template**
abre o editor já preenchido e **nada é salvo** até a pessoa salvar — escolha o canal de envio,
leia os textos na voz da clínica e só então ative. O catálogo vive em
`app/app/automations/_components/templates.ts`.

**Nova automação** → nome; **1 QUANDO** (o gatilho: lead criado, etapa, falta/confirmação na
agenda, mensagem recebida, etiqueta, aniversário, lead ou conversa **parada há N tempo** —
`conversation.silent_for`, em minutos, com teto e janela —, manual…); **2 SE** (condições, E/OU);
**3 ENTÃO** (até 20 ações em linha reta, cada uma com "só se" e "se falhar: parar/continuar":
**aguardar** — prazo ou até um horário —, **aguardar resposta**, mensagem de WhatsApp ou de IA,
criar/mover lead, etiqueta, responsável, tarefa, plano de tarefas, webhook, iniciar outra
automação, **decisão da IA** e **encerrar** com desfecho). Opções da regra: *cancelar ao
responder* e *cancelar com humano na conversa*. Salvar rascunho, ou salvar e ativar. **Testar
regra** mostra, para um contato real, o que cada passo faria — sem enviar nada.

A aba **Histórico de execuções** mostra cada execução passo a passo e permite pausar, retomar,
adiar, pular a espera e cancelar. Os **retornos agendados pela IA** ("te chamo dia 30") aparecem
ali também, com cancelar. Uma regra com espera só tem **uma execução viva por contato**: o bloqueio
aparece no histórico com o motivo.

⚠️ Diferente do antigo Follow-up, **não há mais passo de "ligar o fluxo no agente"**: a regra
ativa dispara sozinha pelo gatilho. Para o agente iniciar uma regra de dentro da conversa, a regra
usa o gatilho *manual* e a ferramenta é `crm_start_automation`. Quem atua é o **Otis**, que cria e
edita automações (elas nascem desligadas e só valem depois da confirmação). **Fluxos de
atendimento** (roteiros, em *IA › Atendimento*) são outra coisa e não são automação.

## 7. IA › Agentes

**Novo agente** → aba **Configuração**: nome, descrição, prioridade (desempata quando dois agentes
publicados atendem o mesmo número); o **prompt**; provedor, modelo e credencial (ou "chave desta
instalação"); o **número** que atende; **funis** em que pode mover leads (nenhum = só conversa);
**materiais** que consulta; se pode **marcar retornos** por conta própria; palavras de passagem para humano (padrão:
"falar com humano", "atendente", "pessoa real"); casos (abrir demanda para o time); dividir
mensagens longas; horário de atendimento (fora dele, adia). Aba **Capacidades**: os pacotes
(*vender* já traz agenda, catálogo, conhecimento, notas e funil) e as capacidades **críticas**
uma a uma (enviar mensagem avulsa, cancelar agenda, fechar caso) — o teto é 25.

Salvar cria a **versão 1 em rascunho**. Mudou algo depois de publicado? É versão nova — versão
publicada é imutável, e **Reverter** cria outra a partir da anterior.

## 8. Testar (na versão, antes de publicar)

Aba de teste da versão: uma mensagem, um contato fictício. Volta o texto que o agente mandaria,
as ações que tentaria (oferecer horário, registrar, mover) e os portões que passaram ou vetaram.
Consome crédito da IA. Sem histórico nem memória do lead — é o teste da primeira mensagem.

## 9. Publicar

Botão **Publicar** com confirmação. O sistema recusa com motivo claro quando falta credencial
validada, o número não está WORKING, o modelo saiu do catálogo ou uma capacidade não existe. A
publicação vale no próximo atendimento, sem reiniciar nada.

## 10. IA › Roteadores (só com dois ou mais agentes no mesmo número)

**Novo roteador** → nome, **Número de WhatsApp** (só um roteador ativo por número). Depois,
**Intenções**: para cada uma, **Nome da intenção** ("quer agendar"), **Agente que atende**,
**Quando escolher esta intenção** (a descrição é o que o classificador lê — escreva como o cliente
fala) e **Frases de exemplo**. **Agente de fallback** para quando nenhuma casa; **Modelo do
classificador** ("Automático" usa o provedor da organização). Ative. Roteador sem intenções e sem
fallback não sequestra o número; membro sem versão publicada cai no fallback.

## 11. IA › Memória

**Documento da organização**: as regras da casa em texto corrido — **Publicar versão** (vale para
todos os agentes no próximo atendimento; só admin publica). **Aprendizados**: itens curtos com
**Título** e **O que o agente deve saber**; os "aprendidos automaticamente" vêm das propostas de
melhoria e ficam para revisar.

## 12. IA › Skills

As duas da plataforma (`agendamento`, `objecao-preco`) já valem para todo agente. **Instalar** cria
uma cópia da organização para personalizar; **Importar** aceita um `.zip` com `SKILL.md` (nome,
descrição, palavras-chave que ativam) — é um roteiro condicional de texto, não um programa.

## 13. Depois

Configurações › Webhooks e automações (formulário do site → funil → mensagem da IA); Equipe
(convites, papéis, distribuição manual ou rodízio); Uso e orçamento (teto mensal de IA). Tokens de
API só se um sistema externo for falar com o CRM pelo MCP.
