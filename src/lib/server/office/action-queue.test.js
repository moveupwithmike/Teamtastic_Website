import {it,expect} from 'vitest';
import {loadDailyActionQueue} from './action-queue';
it('distinguishes an unavailable queue from an empty one',async()=>{
 expect(await loadDailyActionQueue({rpc:async()=>({data:null,error:{message:'offline'}})})).toEqual({ready:false,items:[]});
 expect(await loadDailyActionQueue({rpc:async()=>({data:[],error:null})})).toEqual({ready:true,items:[]});
});
