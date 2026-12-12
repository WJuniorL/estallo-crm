# Instalação em VPS

A Estallo opera a instalação usada pelos clientes. Para manter uma instalação do projeto, use uma VPS Linux com Docker, acesso SSH e um domínio.

1. Entre pela porta SSH configurada no seu servidor.
2. Aponte o DNS do domínio para o IP da VPS.
3. Na pasta do projeto, rode `bash vps-setup-kit/install.sh` e siga as perguntas do instalador.
4. Confira a instalação com `bash vps-setup-kit/healthcheck.sh`.

O kit mantém os scripts de atualização, backup, diagnóstico e configuração dos e-mails de acesso. [Manual do kit](../../vps-setup-kit/README.md)

A topologia de produção da Estallo e a operação dos serviços ficam nos runbooks. [VPS da Estallo](../estallo-vps.md) · [Deploy](../runbooks/deploy.md) · [WhatsApp em VPS separada](../runbooks/waha-em-vps.md)
