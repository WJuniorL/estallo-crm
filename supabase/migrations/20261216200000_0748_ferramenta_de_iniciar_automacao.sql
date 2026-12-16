-- manifest: a ferramenta do agente "inscrever no fluxo" vira "iniciar automação" — troca o nome nas versões salvas, com a imutabilidade suspensa só para este renome.
alter table public.ai_agent_versions disable trigger trg_ai_agent_versions_content_immutable;
update public.ai_agent_versions
   set tool_ids = array_replace(tool_ids, 'crm_enroll_followup_flow', 'crm_start_automation'),
       operator_tool_ids = array_replace(operator_tool_ids, 'crm_enroll_followup_flow', 'crm_start_automation')
 where 'crm_enroll_followup_flow' = any(tool_ids) or 'crm_enroll_followup_flow' = any(operator_tool_ids);
alter table public.ai_agent_versions enable trigger trg_ai_agent_versions_content_immutable;

-- Tabelas novas de organização (0743 e 0745) ganham as travas de suporte somente leitura.
do $$
begin
  perform public.fn_aplicar_travas_de_suporte();
end;
$$;
