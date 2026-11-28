// Dependency-only doubles for the retrieved production entrypoint. Never sends email.
import { EmailSendError } from 'file:///private/tmp/eddy-attendee-worker-deployed/functions/_shared/email.ts'
export const eventId='f0001126-8000-4000-8000-000000000001'
export const requestId='f0001126-8200-4000-8000-000000000001'
export let state:any
export function reset(){state={tables:{events:[{id:eventId,client_id:'qa-client',title:'QA only',code:'QA-PLAYER',host_code:'NEVER-EXPOSE',status:'scheduled',scheduled_start_time:'2030-12-17T19:00:00Z',event_timezone:'America/New_York'}],client_contacts:[{id:'qa-contact',client_id:'qa-client',user_id:'qa-user',portal_role:'organizer'}],event_attendees:[{event_id:eventId,email:'qa@example.invalid'}],event_communications:[]},sends:[],behavior:'success'}}
class Query {
 table:string; filters:((row:any)=>boolean)[]=[]; operation='read'; payload:any; max=Infinity
 constructor(table:string){this.table=table}
 select(_columns?:string){return this}
 eq(key:string,value:any){this.filters.push(row=>row[key]===value);return this}
 in(key:string,values:any[]){this.filters.push(row=>values.includes(row[key]));return this}
 not(key:string,_op:string,_value:any){this.filters.push(row=>row[key]!=null);return this}
 lte(key:string,value:any){this.filters.push(row=>row[key]<=value);return this}
 order(_key:string){return this}
 limit(n:number){this.max=n;return this}
 update(payload:any){this.operation='update';this.payload=payload;return this}
 insert(payload:any){this.operation='insert';this.payload=payload;return this}
 execute(single=false){
  const rows=state.tables[this.table]||[]
  if(this.operation==='insert'){
   if(rows.some((row:any)=>row.id===this.payload.id))return {data:null,error:{code:'23505'}}
   rows.push(structuredClone(this.payload));return {data:single?this.payload:[this.payload],error:null}
  }
  const found=rows.filter((row:any)=>this.filters.every(f=>f(row))).slice(0,this.max)
  if(this.operation==='update')for(const row of found)Object.assign(row,structuredClone(this.payload))
  return {data:single?structuredClone(found[0]||null):structuredClone(found),error:null}
 }
 maybeSingle(){return Promise.resolve(this.execute(true))}
 single(){return this.maybeSingle()}
 then<T=any,U=never>(resolve?:((value:any)=>T|PromiseLike<T>)|null,reject?:((reason:any)=>U|PromiseLike<U>)|null):Promise<T|U>{return Promise.resolve(this.execute()).then(resolve,reject)}
}
export function createAdminClient(){return {from:(table:string)=>new Query(table),rpc:(_name:string,args:any)=>Promise.resolve({data:args.candidate==='qa-cron-secret',error:null})}}
export function requireUser(req:Request){return req.headers.get('authorization')==='Bearer qa-session'?{user:{id:'qa-user'}}:json({error:'Authentication required'},401)}
export function handleCors(_req:Request){return null}
export function requirePost(req:Request){return req.method==='POST'?null:json({error:'Method not allowed'},405)}
export const json=(body:any,status=200)=>Response.json(body,{status})
export const readJson=(req:Request)=>req.json()
export const withEdgeObservability=(_name:string,handler:any)=>handler
export function sendEventInvitations(payload:any,options:any){state.sends.push({payload,options});if(state.behavior==='ambiguous')throw Error('Simulated network ambiguity');if(state.behavior==='rejected')throw new EmailSendError('EMAIL_INVALID_REQUEST',422);return Promise.resolve({id:'qa-provider-receipt'})}
reset()
