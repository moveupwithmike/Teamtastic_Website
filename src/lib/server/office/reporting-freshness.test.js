// @vitest-environment node
import { describe,it,expect,vi } from 'vitest';
vi.mock('server-only',()=>({}));
import { reportingConnection } from './google-ads-reporting';
describe('reporting freshness and account binding',()=>{
 it.each(['google_analytics','meta_ads'])('requires recent successful evidence for %s',platform=>{
  const identity=platform==='meta_ads'?{account_id:'123'}:{property_id:'456'};
  const setting=platform==='meta_ads'?'123':'456';
  const data={metrics:identity,fetched_at:new Date().toISOString(),error:null};
  expect(reportingConnection({data},platform,setting).connected).toBe(true);
  for(const row of [{...data,fetched_at:'2026-01-01'}, {...data,error:'failed'}, {...data,metrics:{}},null])expect(reportingConnection({data:row},platform,setting).connected).toBe(false);
  expect(reportingConnection({data,error:{}},platform,setting).connected).toBe(false);
 });
});
