// @vitest-environment node
import {afterEach,expect,it,vi} from 'vitest';
const capture=vi.hoisted(()=>vi.fn());vi.mock('@/app/api/leads/route',()=>({POST:capture}));
import {POST,OPTIONS} from './route';
const req=(origin,method='POST')=>new Request('https://www.teamtastic.events/api/marketing-intake',{method,headers:{origin}});
afterEach(()=>vi.clearAllMocks());
it('rejects unrelated or missing origins before capture',async()=>{
 expect((await POST(req('https://evil.example'))).status).toBe(403);
 expect((await POST(new Request('https://www.teamtastic.events/api/marketing-intake',{method:'POST'}))).status).toBe(403);expect(capture).not.toHaveBeenCalled();
});
it.each(['https://teamtastic.games','https://www.teamtastic.games'])('retains validation denial and restricted CORS for %s',async origin=>{
 capture.mockResolvedValue(Response.json({success:false,code:'BOT_VERIFICATION_FAILED'},{status:400}));
 const response=await POST(req(origin));expect(response.status).toBe(400);expect(response.headers.get('Access-Control-Allow-Origin')).toBe(origin);expect((await response.json()).success).toBe(false);
});
it('preflight never saves or grants credentials',()=>{
 expect(OPTIONS(req('https://evil.example','OPTIONS')).status).toBe(403);expect(OPTIONS(req('https://teamtastic.games','OPTIONS')).status).toBe(204);expect(capture).not.toHaveBeenCalled();
});
