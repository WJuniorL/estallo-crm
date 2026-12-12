---
impacto: exige_acao
secao: alterado
titulo: A inteligência artificial passa a usar só a chave da instalação
---

As empresas deixam de cadastrar chave de provedor e de escolher modelo: saíram as telas Credenciais e Provedores, os seletores de modelo e o login por assinatura. As chaves já cadastradas pelas empresas são apagadas, e a chave do Google Maps passa a ficar em Configurações › Organização.

## Requer atenção

Antes de atualizar: preencha OPENAI_API_KEY no .env do servidor e deixe AI_PROVIDER vazio (ou openai). Sem a chave, os agentes não respondem. Para usar outro provedor, preencha AI_PROVIDER e a chave dele (AI_MODEL é opcional; sem ele, anthropic usa claude-sonnet-4-6); transcrição, base de conhecimento e voz continuam precisando da OpenAI. Aplique a migration 0733 antes da nova versão do aplicativo. Bases de conhecimento preparadas com o Google são preparadas de novo.
