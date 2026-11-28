import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,unlinkSync,existsSync} from 'node:fs';
const require=createRequire('/private/tmp/eddy-recap-loading-fix/package.json');
const {chromium,expect:baseExpect}=require('@playwright/test');
const expect=baseExpect.configure({timeout:25000});
const out='/Users/moveupwithmike/Documents/Teamtastic/Teamtastic_Website/docs/tracking/evidence/2026-11-27-unmarked-client-recap-links';
const title='EDDY QA — Unmarked client recap';
const eventId='f0001127-7740-4000-8000-000000000001';
const loginPath='/private/tmp/eddy-unmarked-recap-login.url';
let origin='https://www.teamtastic.games';
const browser=await chromium.launch({headless:true});
const context=await browser.newContext({viewport:{width:1440,height:1050},acceptDownloads:true});
const page=await context.newPage();page.setDefaultTimeout(25000);
const results={scope:'Published client portal, existing ordinary client and one labelled completed-event input; no game was played',successfulResponsesMocked:false,checks:[],colors:[],blockedMutations:[],blockedDiagnostics:[],blockedThirdParty:[],readRpcSuccess:0};
let phase='sign in';
function say(s){phase=s;console.log(s);}
const clean=s=>String(s).replace(/https?:\/\/\S+/g,'[URL omitted]');
await context.route('**/*',async route=>{
 const req=route.request(),u=new URL(req.url());
 if(!['www.teamtastic.games','teamtastic.games','cutcpkegxwhnafrvfbcd.supabase.co'].includes(u.hostname)){if(!results.blockedThirdParty.includes(u.hostname))results.blockedThirdParty.push(u.hostname);return route.abort();}
 if(['/rest/v1/rpc/record_live_event_metric','/rest/v1/rpc/append_live_sync_client_records'].includes(u.pathname)){results.blockedDiagnostics.push(u.pathname);return route.abort();}
 const forbidden=/host-command|game_command|set_help|submit_answer|stripe|marketing|ads-write/i.test(u.pathname);
 const mutating=!['GET','HEAD','OPTIONS'].includes(req.method());
 const safeAuth=u.pathname.startsWith('/auth/v1/')&&/\/token$|\/logout$|\/verify$/.test(u.pathname);
 const safeRead=u.pathname.startsWith('/rest/v1/rpc/')&&(/\/(get_|list_|fetch_)/.test(u.pathname)||u.pathname==='/rest/v1/rpc/claim_client_portal_contact');
 if(forbidden||(mutating&&!safeAuth&&!safeRead)){results.blockedMutations.push({method:req.method(),path:u.pathname});return route.abort();}
 return route.continue();
});
page.on('response',r=>{if(r.url().includes('/rpc/get_client_event_recap')&&r.ok())results.readRpcSuccess++;});
function lum(rgb){return rgb.match(/\d+/g).slice(0,3).map(Number).map(x=>{x/=255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4}).reduce((a,x,i)=>a+x*[.2126,.7152,.0722][i],0);}
async function colors(label,control,hover=false){if(hover){await control.hover();await page.waitForFunction(el=>getComputedStyle(el).backgroundColor==='rgb(51, 65, 85)',await control.elementHandle());}const c=await control.evaluate(el=>{const s=getComputedStyle(el);return {foreground:s.color,background:s.backgroundColor}});let a=lum(c.foreground),b=lum(c.background);const ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);if(ratio<4.5)throw Error(label+' text contrast below 4.5');results.colors.push({label,...c,ratio});}
async function portal(){await page.goto(origin+'/ClientPortal');await expect(page.getByText(title,{exact:true})).toBeVisible();}
async function resultsTab(){await page.getByRole('tab',{name:'Results',exact:true}).click();await expect(page.getByRole('button',{name:'CSV',exact:true})).toBeEnabled();}
try{
 say('provider callback to exact recap');
 await page.goto(readFileSync(loginPath,'utf8').trim());
 await page.waitForURL(/^https:\/\/(www\.)?teamtastic\.games\//,{timeout:45000});origin=new URL(page.url()).origin;
 await page.waitForFunction(()=>Object.keys(localStorage).some(key=>{if(!key.startsWith('sb-')||!key.endsWith('-auth-token'))return false;try{return JSON.parse(localStorage.getItem(key)||'{}').user?.id==='d4bfd73d-7a6a-47d6-a450-0733844e5965'}catch{return false}}));
 async function summary(){await expect(page.getByRole('heading',{name:title,exact:true})).toBeVisible();await expect(page.getByText('Unavailable',{exact:true})).toHaveCount(3);expect(new URL(page.url()).pathname).toBe('/ClientPortal');expect(new URL(page.url()).searchParams.get('eventId')).toBe(eventId);}
 await summary();results.callbackDestination=new URL(page.url()).pathname+new URL(page.url()).search;results.checks.push('real no-email provider callback returns directly to exact protected client recap from actual sign-in redirect target');
 await page.screenshot({path:out+'/live-unmarked-provider-return.png',fullPage:true});
 say('older eventId and gameId variants');
 for(const suffix of [`eventId=${eventId}`,`gameId=${eventId}`,`eventId=${eventId}&gameId=unused`,`eventId=&gameId=${eventId}`]){await page.goto(origin+'/GameRecap?'+suffix);await summary();}
 results.checks.push('four signed-in older URL forms/precedence select the same real authorized event');
 await page.goto(origin+`/gamerecap?eventId=${eventId}&audience=client`);await summary();results.checks.push('case-insensitive older client route selects protected recap');
 say('failed module and reload');let rejected=0;const pattern=/\/assets\/GameRecap-[^/?]+\.js(?:\?.*)?$/;
 await context.route(pattern,route=>{rejected++;if(new URL(page.url()).pathname!=='/ClientPortal')throw Error('Shared recap requested before client redirect');return route.abort('failed')});
 await page.goto(origin+`/GameRecap?gameId=${eventId}`);await expect(page.getByRole('alert')).toContainText('Recap could not be opened');expect(rejected).toBe(1);
 await page.screenshot({path:out+'/live-unmarked-download-recovery.png',fullPage:true});
 await context.unroute(pattern);await page.getByRole('button',{name:'Reload recap',exact:true}).click();await summary();results.checks.push('old client link redirects before module fetch; rejected download shows recovery controls; explicit Reload recovers on real RPC');
 say('phone recap content');await page.setViewportSize({width:390,height:844});await summary();await expect(page.getByText('Loading recap…',{exact:true})).toHaveCount(0);if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('Phone recap horizontal overflow');await page.screenshot({path:out+'/live-unmarked-recap-phone.png',fullPage:true});results.checks.push('fully loaded real client recap fits phone viewport');
 await page.setViewportSize({width:1440,height:1050});
 say('missing event and portal return');await page.goto(origin+'/GameRecap?audience=client');await expect(page.getByRole('alert')).toContainText('Recap unavailable');await expect(page.getByRole('button',{name:'Retry recap',exact:true})).toBeDisabled();await expect(page.getByText('Participants',{exact:true})).toHaveCount(0);results.checks.push('missing event ID shows unavailable guidance without fake results');
 await page.getByRole('link',{name:'Back to client portal',exact:true}).first().click();await expect(page.getByText(title,{exact:true})).toBeVisible();results.checks.push('Back to client portal returns to own QA event');
 say('sign out');await page.locator('nav button[aria-haspopup="menu"]').last().click();await page.getByRole('menuitem',{name:'Logout',exact:true}).click();await expect.poll(()=>new URL(page.url()).pathname).toBe('/Login');await expect(page.getByText('Teamtastic Login',{exact:true})).toBeVisible();results.checks.push('QA client UI logout completes');
 if(results.blockedMutations.length)throw Error('Unexpected mutation attempted');if(results.readRpcSuccess<1)throw Error('No actual authorized recap response');results.passed=true;writeFileSync(out+'/live-client-checks.json',JSON.stringify(results,null,2));console.log('PASS: real provider return, older link forms, module recovery/reload, loaded phone recap, missing ID, portal return and logout.');
}catch(error){results.passed=false;results.phase=phase;results.error=clean(error.message);writeFileSync(out+'/live-client-checks.json',JSON.stringify(results,null,2));await page.screenshot({path:out+'/live-client-failure.png',fullPage:true}).catch(()=>{});console.log('FAILED '+phase+': '+clean(error.message));process.exitCode=1}finally{await browser.close();if(existsSync(loginPath))unlinkSync(loginPath)}
