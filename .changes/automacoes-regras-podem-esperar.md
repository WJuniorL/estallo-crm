---
impacto: capacidade_nova
secao: adicionado
titulo: As regras de automação passam a poder esperar, esperar a resposta do cliente e agir só se uma condição valer
---

O motor de Regras ganha execução durável: uma regra com a ação "aguardar" (prazo em minutos ou hora do dia) ou "aguardar resposta" pausa, grava onde parou e continua sozinha depois, mesmo que o sistema reinicie. Cada ação aceita uma condição própria ("só se") e a escolha de continuar ou parar se ela falhar; as condições ganham "maior ou igual", "menor ou igual", "existe", "não existe" e a união por "ou". O mesmo contato não entra duas vezes ao mesmo tempo na mesma regra que espera: o bloqueio aparece no histórico. Se o sistema cair no meio de um envio, o passo é marcado como interrompido e **não** é reenviado. Regras sem espera seguem exatamente como antes. Por ora isto é o motor: a tela de edição dessas opções chega nas próximas entregas. Exige a migration 0743 (aplicada pelo `update.sh`) e um cron novo de 1 minuto (`automation-worker`), que já vem no scheduler.
