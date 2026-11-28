import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,unlinkSync,existsSync} from 'node:fs';
const require=createRequire('/private/tmp/eddy-recap-loading-fix/package.json');
const {chromium,expect:baseExpect}=require('@playwright/test');
const expect=baseExpect.configure({timeout:25000});
const out='/Users/moveupwithmike/Documents/Teamtastic/Teamtastic_Website/docs/tracking/evidence/2026-11-27-client-recap-loading';
const title='EDDY QA — Client recap loading and buttons';
const eventId='f0001127-7720-4000-8000-000000000001';
const loginPath='/private/tmp/eddy-recap-loading-login.url';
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
 await page.goto(readFileSync(loginPath,'utf8').trim());
 await page.waitForURL(/^https:\/\/(www\.)?teamtastic\.games\//,{timeout:45000});
 origin=new URL(page.url()).origin;results.callbackOrigin=origin;
 await page.waitForFunction(()=>Object.keys(localStorage).some(key=>{if(!key.startsWith('sb-')||!key.endsWith('-auth-token'))return false;try{return JSON.parse(localStorage.getItem(key)||'{}').user?.id==='d4bfd73d-7a6a-47d6-a450-0733844e5965'}catch{return false}}));
 await portal();
 results.checks.push('ordinary client signed in and only QA event shown');
 say('client Results and exports');await resultsTab();
 for(const name of ['CSV','PDF']){let b=page.getByRole('button',{name,exact:true});await colors(name,b);await colors(name+' hover',b,true);}
 const link=page.getByRole('link',{name:'View recap',exact:true});
 await expect(link).toHaveAttribute('href',`/ClientPortal?view=recap&eventId=${eventId}&audience=client`);await colors('View recap',link);await colors('View recap hover',link,true);
 await expect(page.getByText('Not recorded',{exact:true})).toHaveCount(2);
 for(const name of ['CSV','PDF']){const wait=page.waitForEvent('download');await page.getByRole('button',{name,exact:true}).click();const download=await wait;await download.saveAs(out+'/live-qa-results.'+name.toLowerCase());if(await download.failure())throw Error(name+' download failed');}
 const csv=readFileSync(out+'/live-qa-results.csv','utf8');if(!csv.includes(title)||!csv.includes('Not recorded'))throw Error('CSV missing honest QA data');
 results.checks.push('CSV and PDF real browser downloads; missing scores Not recorded');
 await page.screenshot({path:out+'/live-results-readable-actions.png',fullPage:true});
 say('client recap rejected download');let moduleRejects=0;
 const modulePattern=/\/assets\/GameRecap-[^/?]+\.js(?:\?.*)?$/;
 await context.route(modulePattern,route=>{moduleRejects++;return route.abort('failed');});
 await link.click();
 await expect(page.getByRole('alert')).toContainText('Recap could not be opened');
 await expect(page.getByRole('link',{name:'Back to client portal',exact:true})).toBeVisible();
 await page.screenshot({path:out+'/live-recap-download-error.png',fullPage:true});
 if(moduleRejects!==1)throw Error('Unexpected recap retry count');
 results.checks.push('real deployed recap module blocked once; recovery message replaces blank screen; no automatic reload');
 await page.getByRole('link',{name:'Back to client portal',exact:true}).click();
 await expect(page.getByText(title,{exact:true})).toBeVisible();
 await page.getByRole('link',{name:'View results',exact:true}).click();
 await expect(page.getByRole('alert')).toContainText('Recap could not be opened');
 await context.unroute(modulePattern);
 say('explicit reload and real client summary');
 await page.getByRole('button',{name:'Reload recap',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Event recap',exact:true})).toBeVisible();
 await expect(page.getByRole('heading',{name:title,exact:true})).toBeVisible();
 await expect(page.getByText('Unavailable',{exact:true})).toHaveCount(3);
 await expect(page.getByText('Final result unavailable.',{exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Submit Feedback',exact:true})).toBeVisible();
 await page.screenshot({path:out+'/live-recap-recovered.png',fullPage:true});
 if(results.readRpcSuccess<1)throw Error('No real authorized recap response');
 results.checks.push('explicit Reload recap recovers against real authorized RPC; no fabricated metrics; existing feedback retained');
 await page.getByRole('link',{name:'Back to client portal',exact:true}).first().click();await expect(page.getByText(title,{exact:true})).toBeVisible();
 await page.getByRole('link',{name:'View results',exact:true}).click();await expect(page.getByRole('heading',{name:'Event recap',exact:true})).toBeVisible();
 results.checks.push('completed-event View results opens same client recap normally');
 await page.getByRole('link',{name:'Back to client portal',exact:true}).first().click();
 say('results failed read and retry');
 const playersPattern=/\/rest\/v1\/players\?/;
 await context.route(playersPattern,route=>route.abort('failed'));
 await page.getByRole('tab',{name:'Results',exact:true}).click();
 await expect(page.getByRole('alert')).toContainText('Results could not be loaded');
 const retry=page.getByRole('button',{name:'Retry results',exact:true});await colors('Retry results',retry);await colors('Retry results hover',retry,true);
 await expect(page.getByRole('button',{name:'CSV',exact:true})).toHaveCount(0);
 await context.unroute(playersPattern);await retry.click();await expect(page.getByRole('button',{name:'CSV',exact:true})).toBeEnabled();
 results.checks.push('real results read rejected; no totals/downloads shown; visible Retry results recovers on real read');
 await page.setViewportSize({width:390,height:844});await page.screenshot({path:out+'/live-results-mobile.png',fullPage:true});
 if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('Mobile overflow');results.checks.push('phone Results layout no horizontal overflow');
 await page.getByRole('link',{name:'View recap',exact:true}).click();await expect(page.getByRole('heading',{name:'Event recap',exact:true})).toBeVisible();
 if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('Mobile recap overflow');
 await page.screenshot({path:out+'/live-client-recap-mobile.png',fullPage:true});results.checks.push('phone client recap no horizontal overflow');
 await page.getByRole('link',{name:'Back to client portal',exact:true}).first().click();
 await page.setViewportSize({width:1440,height:1050});
 say('sign out');
 const menu=page.locator('nav button[aria-haspopup="menu"]').last();await menu.click();await page.getByRole('menuitem',{name:'Logout',exact:true}).click();
 await expect.poll(()=>new URL(page.url()).pathname).toBe('/Login');await expect(page.getByText('Teamtastic Login',{exact:true})).toBeVisible();results.checks.push('client UI logout completed');
 if(results.blockedMutations.length)throw Error('Unexpected mutation attempted');
 results.passed=true;writeFileSync(out+'/live-browser-checks.json',JSON.stringify(results,null,2));console.log('PASS: live client recap recovery, contrast, exports, results retry, mobile and logout.');
}catch(error){results.passed=false;results.phase=phase;results.error=clean(error.message);writeFileSync(out+'/live-browser-checks.json',JSON.stringify(results,null,2));await page.screenshot({path:out+'/live-verification-failure.png',fullPage:true}).catch(()=>{});console.log('FAILED at '+phase+': '+clean(error.message));process.exitCode=1;
}finally{await browser.close();if(existsSync(loginPath))unlinkSync(loginPath);}
