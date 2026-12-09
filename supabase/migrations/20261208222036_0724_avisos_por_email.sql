-- manifest: user_organizations.avisos_por_email guarda, por pessoa e empresa, as categorias de aviso que ela recebe por e-mail (padrão: menção e lead atribuído)
--
-- Vocabulário aberto no TypeScript (`CATEGORIAS_DE_EMAIL` em
-- lib/notifications/avisos-por-email.ts), validado por Zod na rota que grava.
-- Quem grava é a própria pessoa, pela rota /api/v1/notifications/email, com o
-- client de serviço filtrado por organização e usuário da sessão.
alter table public.user_organizations
  add column if not exists avisos_por_email text[] not null
    default array['mention', 'lead_assigned']::text[];
