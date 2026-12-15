---
impacto: exige_acao
secao: alterado
titulo: Saem as extensões, o financeiro, os honorários, as comandas e o Asaas
---
Os módulos de extensões, financeiro, comandas, faturamento, honorários e a cobrança por Asaas deixaram o sistema, junto com as telas, permissões e dados deles. A cobrança das empresas passa a ser só pela Stripe. Depois de publicar a versão, aplique a migration 0742 no banco: ela apaga as tabelas desses módulos.

## Requer atenção

Aplique a migration `20261214120000_0742_remover_modulos_e_asaas.sql` no banco **depois** que a versão nova estiver no ar. Aplicada antes, a versão antiga quebra.
