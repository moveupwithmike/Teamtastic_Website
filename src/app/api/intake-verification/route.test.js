// @vitest-environment node
import {afterEach,expect,it} from 'vitest';import {GET} from './route';
const env={...process.env};afterEach(()=>{process.env={...env};});
it('rejects invalid embedding origin and identifier',()=>{
 for(const suffix of ['parent=https://evil.example&id=qa','parent=https://teamtastic.games&id=%3Cscript%3E'])expect(GET(new Request('https://www.teamtastic.events/api/intake-verification?'+suffix)).status).toBe(403);
});
it('restricts framing/messages and handles expired proof',async()=>{
 process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY='qa-public-key';const r=GET(new Request('https://www.teamtastic.events/api/intake-verification?parent=https://teamtastic.games&id=qa-1'));
 expect(r.headers.get('Content-Security-Policy')).toContain('frame-ancestors https://teamtastic.games');const html=await r.text();expect(html).toContain('expired-callback');expect(html).toContain('send("")');expect(html).toContain('"https://teamtastic.games"');expect(html).not.toContain('secret');
});
it('fails closed without configuration',async()=>{
 delete process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;const html=await GET(new Request('https://www.teamtastic.events/api/intake-verification?parent=https://teamtastic.games&id=qa')).text();expect(html).toContain('temporarily unavailable');expect(html).not.toContain('development-bypass');
});
