import type {SupabaseClient} from '@supabase/supabase-js';
import {logger} from '@/lib/logger';
import {IA_NAO_CONFIGURADA} from '@/lib/ai/modelo-da-plataforma';
import type {PublishOutcome} from './first-publication';
const causes={
 sem_canal:'Conecte ou escolha um canal de WhatsApp para este agente.',
 sem_credencial:IA_NAO_CONFIGURADA,
 sem_modelo:IA_NAO_CONFIGURADA,
 modelo_ambiguo:'Retome a configuração preservada e escolha o canal deste agente.',
 sem_versao:'Este agente ainda não tem uma versão publicada. Retome a configuração preservada.',
 migracao_falhou:'A recuperação não terminou. Retome a configuração preservada e revise o canal.',
 pronto:'A configuração foi recuperada. As respostas usam a versão publicada do agente.',
} as const;
export type LegacyRecoveryCause=keyof typeof causes;
export function legacyRecoveryCause(result:PublishOutcome):LegacyRecoveryCause{
 if(result.published)return 'pronto';
 if(result.reason==='no_channel')return 'sem_canal';
 if(result.reason==='sem_chave')return 'sem_credencial';
 return 'migracao_falhou';
}
export function legacyRecoveryMessage(code:LegacyRecoveryCause){return causes[code];}
export async function recordLegacyNotice(db:SupabaseClient,org:string,agent:string,code:LegacyRecoveryCause){
 try{
  const {error}=await db.rpc('fn_agent_legacy_notice',{p_org:org,p_agent:agent,p_code:code,p_title:code==='pronto'?'Agente recuperado':'Agente precisa concluir a configuração',p_body:`${causes[code]} Abra IA → Agentes → Recuperar agente legado.`});
  if(error)throw error;
 }catch(error){logger.warn('Falha ao registrar estado do agente legado',{organization_id:org,agent_id:agent,code,error:error instanceof Error?error.message:String(error)});}
}
