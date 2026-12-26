-- manifest: Sai a tabela nuvemshop_products, o espelho de catálogo da integração Nuvemshop, removida do produto; o catálogo próprio (catalog_products) não muda
-- A chave `nuvemshop_oauth_key` (private.app_secrets) FICA: apesar do nome, é a chave-mestra de fn_encrypt_oauth e
-- fn_decrypt_oauth, e sem ela nenhuma credencial guardada (SMTP, webhooks, WhatsApp, Meta) volta a ser lida.
drop table if exists public.nuvemshop_products cascade;
