import {chromium} from 'playwright';
import {writeFile} from 'node:fs/promises';
const out='/Users/moveupwithmike/Documents/Teamtastic/Teamtastic_Website/docs/tracking/evidence/2026-11-27-client-recap-loading';
const browser=await chromium.launch({headless:true});
const page=await browser.newPage({viewport:{width:1280,height:950}});
const unexpected=[];
await page.route('**/*',route=>{const url=new URL(route.request().url());if(url.hostname!=='127.0.0.1'){unexpected.push(url.origin);return route.abort();}return route.continue();});
const records=[];
function luminance(rgb){const v=rgb.match(/\d+/g).slice(0,3).map(Number).map(x=>{x/=255;return x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4});return .2126*v[0]+.7152*v[1]+.0722*v[2];}
async function color(name,locator){const colors=await locator.evaluate(el=>{const s=getComputedStyle(el);return {foreground:s.color,background:s.backgroundColor};});const a=luminance(colors.foreground),b=luminance(colors.background);const ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);if(ratio<4.5)throw Error(`${name} contrast ${ratio}`);records.push({name,...colors,contrast:ratio});}
try{
await page.goto('http://127.0.0.1:5187/qa-recap.html');
await page.getByRole('button',{name:'CSV',exact:true}).waitFor();
for(const name of ['CSV','PDF']){const control=page.getByRole('button',{name,exact:true});await color(name,control);await control.hover();await page.waitForFunction(el=>getComputedStyle(el).backgroundColor==='rgb(51, 65, 85)',await control.elementHandle());await color(name+' hover',control);await control.focus();await color(name+' focus',control);}
const recap=page.getByRole('link',{name:'View recap',exact:true});await color('View recap',recap);await recap.hover();await page.waitForFunction(el=>getComputedStyle(el).backgroundColor==='rgb(51, 65, 85)',await recap.elementHandle());await color('View recap hover',recap);
await page.screenshot({path:out+'/client-results-readable-actions.png',fullPage:true});
let rejected=0;
await page.route('**/qa-recap-page.jsx*',route=>{rejected++;return route.abort('failed');});
await recap.click();
await page.getByRole('alert').filter({hasText:'Recap could not be opened'}).waitFor();
if(rejected!==1)throw Error(`Unexpected retry loop: ${rejected}`);
await page.getByRole('link',{name:'Back to client portal',exact:true}).waitFor();
await page.screenshot({path:out+'/client-recap-download-error.png',fullPage:true});
await page.unroute('**/qa-recap-page.jsx*');
await page.getByRole('button',{name:'Reload recap',exact:true}).click();
await page.getByRole('heading',{name:'Event recap',exact:true}).waitFor();
if(await page.getByText('Unavailable',{exact:true}).count()!==3)throw Error('Missing metrics fabricated');
await page.screenshot({path:out+'/client-recap-recovered.png',fullPage:true});
await page.getByRole('link',{name:'Back to client portal',exact:true}).first().click();
await page.getByRole('button',{name:'CSV',exact:true}).waitFor();
await page.setViewportSize({width:390,height:844});
await page.screenshot({path:out+'/client-results-mobile.png',fullPage:true});
if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('Mobile horizontal overflow');
await page.goto('http://127.0.0.1:5187/qa-recap.html?resultsError=1');
const retry=page.getByRole('button',{name:'Retry results',exact:true});await retry.waitFor();await color('Retry results',retry);await retry.hover();await page.waitForFunction(el=>getComputedStyle(el).backgroundColor==='rgb(51, 65, 85)',await retry.elementHandle());await color('Retry results hover',retry);await retry.click();await page.getByRole('button',{name:'CSV',exact:true}).waitFor();
if(unexpected.length)throw Error('Unexpected nonlocal request');
await writeFile(out+'/browser-checks.json',JSON.stringify({scope:'Isolated local browser, real UI components with mocked repository and client recap module; no live data or auth',downloadFailureCaught:true,noAutomaticReload:true,explicitReloadRecovered:true,returnToPortal:true,missingMetricsUnavailable:true,mobileNoOverflow:true,externalRequests:unexpected,colors:records},null,2));
console.log('PASS: browser failure/reload/return, honest metrics, mobile layout and measured contrast.');
}finally{await browser.close();}
