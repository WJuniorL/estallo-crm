# Spec 23: departamentos e permissões individuais

**Destino:** núcleo. Se nenhuma organização criar um departamento, a operação continua igual, mas autorização e isolamento pertencem ao núcleo.
**Migration:** 0751. **Código:** `lib/permissoes/`. **Telas:** `/app/team/departments` e `/app/team/[userId]/permissions`.

## Problema

O acesso dependia só do papel e de uma regra única para todos os Atendentes (`organizations.settings.visibility_mode`). Não havia como dizer "esta pessoa só vê o número de Vendas".

## Como a permissão é calculada

`ajuste individual → departamento → padrão de hoje`, **campo a campo**, e o papel é sempre o teto.

- Cada pessoa tem no máximo um departamento. Só o administrador da organização configura.
- **Administrador vê tudo** e ignora departamento e ajuste.
- **Sem departamento e sem ajuste, nada muda.** A migration não altera o acesso de ninguém.
- Departamento ou ajuste **vence** o `visibility_mode`, que vira o padrão de quem não tem nenhum dos dois.

Formato de `departments.permissions` e de `user_organizations.permission_overrides`:

```json
{ "recursos": { "conversas": { "visibilidade": "meus", "excluir": false, "exportar": false } },
  "canais": ["<uuid>"], "funis": [] }
```

Chave ausente herda. Lista `[]` significa todos. Lista preenchida significa só aqueles. Um canal apagado continua na lista, sem efeito: se sumisse, a lista ficaria vazia e viraria "todos".

| Nível | O que mostra |
|---|---|
| `nenhum` | Nada. O módulo some do menu |
| `meus` | O que é da pessoa, mais o que está sem responsável |
| `departamento` | O acima, mais o que é de colegas do mesmo departamento |
| `todos` | Tudo que o papel alcança |

`somente_meus` existe só por dentro: é o `visibility_mode = own` herdado. A tela não o oferece.

| Recurso | Níveis | Quem é o dono | Excluir (papel mínimo) | Exportar (papel mínimo) |
|---|---|---|---|---|
| Conversas | 4 | `assigned_to_user_id` | Gerente | Atendente |
| Negócios | 4 | `owner_user_id` | Atendente | não existe |
| Contatos | 4 | `carteira_user_id` | Atendente | Atendente |
| Relatórios | 4 | segue conversas e negócios | não existe | não existe |
| Agentes | `nenhum`, `todos` | sem dono | só Administrador | não existe |
| Automações | `nenhum`, `todos` | sem dono | Gerente | Gerente |
| Configurações | `nenhum`, `todos` | sem dono | não existe | não existe |

Canais limitam conversas. Funis limitam negócios, só por funil, sem etapa.

## Decisões

1. **Contato.** Aparece pelo próprio nível, ou porque a pessoa vê uma conversa ou um negócio dele. Com canais limitados, some o contato que só conversou por outros canais. Contato sem conversa nenhuma segue o nível. `nenhum` fecha o módulo, mas o nome continua visível na conversa permitida.
2. **Uma conversa de WhatsApp por contato.** Abrir o contato por outro número troca o canal da conversa existente. Quem é limitado ao canal X não pode puxar assim a conversa do canal Y: a rota recusa.
3. **Configurações = `nenhum`** mantém Perfil, Segurança e Notificações, que são da própria pessoa.
4. **Itens que saem do alcance** mantêm a atribuição, ficam ocultos para a pessoa e geram aviso na Central (um aberto por pessoa; visível a quem vê a Central, como os demais avisos da organização). Quem é revogado sai do departamento e perde os ajustes.
5. **Departamento com pessoas não é excluído** (409). Excluir devolveria todos ao padrão, que pode ser mais acesso.
6. **Tokens `dsk_` e MCP** são integração da organização, criados só por administrador. Ficam fora do recorte por pessoa.
7. **Agenda** fica fora da v1: compromisso tem regra própria de colegas.
8. **Listas de contatos** ficam fora: o recurso não existe no CRM.
9. **Tarefa** atribuída à pessoa ou criada por ela aparece mesmo que o negócio esteja fora do alcance.

## Onde vale

**No banco.** Policies `RESTRICTIVE` em `conversations`, `crm_leads`, `contacts`, `channel_sessions` e `crm_pipelines`. As demais tabelas que apontam para uma delas seguem a raiz, plantadas por `fn_aplicar_recorte_de_permissoes()`. Tabela nova com `conversation_id`, `lead_id`, `contact_id`, `pipeline_id` ou `channel_session_id` chama essa função no fim da migration; `tests/invariants/permissoes-varredura.test.ts` reprova quem esquecer. Leitura direta, PostgREST e Realtime passam pelas mesmas policies.

**Nas funções `SECURITY DEFINER`** que a sessão chama, onde a RLS não vale: atribuir conversa, responder rascunho, reconhecer passagem, responsáveis do canal, fundir contatos e abrir CPF.

**No servidor**, onde a rota usa a chave de serviço ou a regra não cabe em RLS:

| Ponto | O que faz |
|---|---|
| `requireRole({ resource })` | Barra módulo com `nenhum`. O mapa é `lib/permissoes/modulos.ts`; resource sem classificação reprova em teste e, em produção, recusa quem tem recorte |
| Excluir e exportar | `exigirPermissao()` antes do efeito |
| Rotas com chave de serviço | Conferem antes, com o client da sessão, que a pessoa vê a conversa, o negócio ou o contato |
| Abrir conversa e enviar | Recusam canal fora da lista |
| Roteador, transferência e escalação | Não entregam a quem não vê o canal |
| Avisos e push | Não avisam quem não vê a conversa. Aviso da Central sobre negócio, contato ou proposta vai ao celular só de quem não tem recorte; quem tem o vê na Central |
| Automações | Criar e alterar regra exige alcançar a empresa inteira (conversas, negócios e contatos em `todos`, sem lista de canal ou funil): a regra roda com a chave de serviço sobre tudo. A confirmação do Otis passa pelas mesmas rotas |
| Relatórios | O client da sessão vai com `x-estallo-recorte: relatorios`. Painel calculado com a chave de serviço é recusado a quem não vê o todo |
| Otis | Já lê como a pessoa. As ferramentas respeitam os módulos |

Também fecham para quem tem recorte: `event_log` (o payload traz trecho de mensagem; os leitores do produto usam a chave de serviço com a organização da sessão). O exporte LGPD no Storage passou a ser só de administrador.

**Desempenho (migration 0752):** as policies de `conversations`, `crm_leads` e `contacts` escrevem a regra de dono por extenso em vez de chamar `fn_alcanca_dono`, que tem `set search_path` e por isso não é embutida (uma chamada por linha). A carteira de contatos é o conjunto `fn_contatos_pela_carteira()`, calculado uma vez por consulta. `tests/invariants/permissoes-departamentos.test.ts` prende as policies à função, nível a nível. Medido com 20 mil contatos e conversas, pessoa com recorte: inbox ~106 → ~45 ms, busca de contatos ~227 → ~114 ms.

**Limite:** `exportar` barra o arquivo, não a cópia. Quem lê um dado na tela pode copiá-lo.

**Riscos residuais aceitos:**

- Tokens `dsk_` e MCP são da organização, criados por administrador, e não carregam recorte por pessoa.
- Dentro da organização ainda há um oráculo de existência: `fn_mesclar_contatos` responde `contato_secundario_indisponivel` antes de conferir o papel. (`fn_contatos_fora_dos_meus_canais()` listava como RPC ids de contatos que a pessoa não vê; desde a migration 0752 só outras funções a chamam, e a sessão não a executa.)
- O broadcast `org:<org>:queue` (`lib/ai/handoff/orchestrator.ts`) é anterior a esta entrega e usa canal público: quem está autenticado pode assinar o tópico e ver id de conversa e motivo da passagem. Sem consumidor no front; conserto é canal privado ou remoção.
- Membros leem `departments.permissions`, e gerentes leem `permission_overrides` dos colegas (inclusive pelo Realtime de `user_organizations`). É configuração, sem dado de cliente.

## API

Só administrador. Toda escrita chama `requireSupportWrite`, valida com Zod e audita.

| Rota | Uso |
|---|---|
| `GET/POST /api/v1/departments` | Lista e criação (`Idempotency-Key`) |
| `GET/PATCH/DELETE /api/v1/departments/[id]` | Leitura, edição e exclusão |
| `GET/PATCH /api/v1/team/[user_id]/permissions` | Departamento e ajustes da pessoa, com o valor efetivo e a origem de cada campo |

`overrides: null` restaura tudo. Restaurar um campo é enviar os ajustes sem ele.

## Casos de teste

- Organização sem departamento: mesmo resultado de antes, por papel e por `visibility_mode`.
- Duas organizações: nenhum vazamento, inclusive por departamento de outra organização.
- Limitado ao canal X não lê Y por consulta direta, por rota nem por Realtime, e não envia por Y.
- Editar o departamento propaga sem apagar o ajuste individual.
- `viewer` com `todos` e `excluir` não exclui.
- `departamento` mostra os colegas mesmo com o `visibility_mode` padrão.
- Apagar o único canal da lista não libera os outros.
- O roteador não entrega a quem não vê o canal.
- A regra em TypeScript e em SQL dá o mesmo resultado para a mesma tabela de casos.
- `event_log` e o exporte LGPD fecham; colega que saiu da organização deixa de abrir os itens dele ao departamento; `decrypt_cpf` autoriza antes de olhar o CPF.

## Sistema Vivo

| Pergunta | Resposta |
|---|---|
| Entrada | Telas de Departamentos e da pessoa |
| Saída | Policies do banco, `requireRole`, roteador, avisos e menu |
| Registro | `api_audit_log`: `department.created`, `department.updated`, `department.deleted`, `team.permissions_updated` |
| Tela e porta | `/app/team/departments`, em `lib/navigation/catalogo.ts` |
| Anti-morte | Item fora do alcance de quem o tem vira aviso na Central e contagem ao salvar |
| Laço de retorno | O aviso leva o administrador a reatribuir o item ou corrigir a permissão |

## Fora do escopo

Matriz criar/editar por módulo, permissão por campo ou etapa, distribuição só dentro do departamento.
