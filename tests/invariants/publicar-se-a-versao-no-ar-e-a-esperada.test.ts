import pg from 'pg';
import {randomUUID} from 'node:crypto';
import {beforeAll,afterAll,it,expect} from 'vitest';
import {seedGov} from './gov-helpers';
import {replyFixture} from '../support/autonomia-fixture';
// 0972: publicar só se a versão no ar é a que quem publica viu. Sem isto, a segunda de duas sessões
// publicava por cima da primeira e a regra nova sumia sem aviso (04/12/2026).
const pool=new pg.Pool({connectionString:`postgresql://postgres:postgres@127.0.0.1:${process.env.TEST_DB_PORT??54329}/postgres`,max:5});
beforeAll(()=>seedGov());afterAll(()=>pool.end());
const noAr=async(agent:string)=>(await pool.query('select published_version_id from ai_agents where id=$1',[agent])).rows[0].published_version_id as string|null;
// A publicação confere o modelo no catálogo e o número conectado: o rascunho usa um modelo vivo do catálogo.
async function rascunho(f:{org:string;agent:string;channel:string},n:number){
 const id=randomUUID();
 const {rows:[m]}=await pool.query("select provider,model_id from ai_models where deprecated_at is null order by provider,model_id limit 1");
 await pool.query("update channel_sessions set status='WORKING' where id=$1",[f.channel]);
 await pool.query("insert into ai_agent_versions(id,organization_id,agent_id,version_number,system_prompt,provider,model,channel_session_id) values($1,$2,$3,$4,'Rascunho',$5,$6,$7)",[id,f.org,f.agent,n,m.provider,m.model_id,f.channel]);
 return id;
}
const publicar=(f:{org:string;agent:string},versao:string,esperada:string|null)=>
 pool.query('select * from fn_publish_ai_agent_version_se_no_ar($1,$2,$3,$4,true)',[f.org,f.agent,versao,esperada]);
it('publica por cima da esperada e recusa quando outra entrou no meio',async()=>{
 const f=await replyFixture(pool);
 await pool.query('update ai_agents set published_version_id=null where id=$1',[f.agent]);
 const a=await rascunho(f,10),b=await rascunho(f,11);
 await publicar(f,a,null);
 expect(await noAr(f.agent)).toBe(a);
 // b foi preparada vendo "nada no ar", mas a já entrou: recusa, e a segue no ar.
 await expect(publicar(f,b,null)).rejects.toThrow('published_version_changed');
 expect(await noAr(f.agent)).toBe(a);
 await publicar(f,b,a);
 expect(await noAr(f.agent)).toBe(b);
});
it('a conferência e a troca são uma coisa só: a segunda publicação espera a primeira e é recusada',async()=>{
 const f=await replyFixture(pool);
 await pool.query('update ai_agents set published_version_id=null where id=$1',[f.agent]);
 const a=await rascunho(f,20),b=await rascunho(f,21);
 const um=await pool.connect(),dois=await pool.connect();
 try{
  await um.query('begin');
  await um.query('select * from fn_publish_ai_agent_version_se_no_ar($1,$2,$3,null,true)',[f.org,f.agent,a]);
  const segunda=dois.query('select * from fn_publish_ai_agent_version_se_no_ar($1,$2,$3,null,true)',[f.org,f.agent,b]);
  const recusa=expect(segunda).rejects.toThrow('published_version_changed');
  await um.query('commit');
  await recusa;
  expect(await noAr(f.agent)).toBe(a);
 }finally{await um.query('rollback').catch(()=>{});um.release();dois.release();}
});
it('só o servidor chama: anon e authenticated sem execute',async()=>{
 const {rows}=await pool.query(`select has_function_privilege('anon','public.fn_publish_ai_agent_version_se_no_ar(uuid,uuid,uuid,uuid,boolean)','execute') anon,
   has_function_privilege('authenticated','public.fn_publish_ai_agent_version_se_no_ar(uuid,uuid,uuid,uuid,boolean)','execute') auth`);
 expect(rows[0]).toEqual({anon:false,auth:false});
});
