import { assertEquals } from "jsr:@std/assert@1";
import { googleAdsReadError } from "../functions/_shared/google-ads-error.ts";
import { checkGoogleAdsReadAccess, readGoogleAdsCampaignInventory } from "../functions/_shared/google-ads-read.ts";

Deno.test("Ads diagnostics fail safely for malformed and oversized provider bodies",async()=>{
 for(const text of ["not json", "null", JSON.stringify({error:{details:null}}),"x".repeat(16385)]) {
  assertEquals((await googleAdsReadError(new Response(text,{status:403}))).message,"google_ads_search_403");
 }
});
Deno.test("Ads diagnostics choose a deterministic allowlisted reason without raw metadata",async()=>{
 const details=[{"@type":"type.googleapis.com/google.rpc.ErrorInfo",reason:"SERVICE_DISABLED",metadata:{secret:"do not expose"}},{"@type":"type.googleapis.com/google.ads.googleads.v25.errors.GoogleAdsFailure",errors:[{errorCode:{authorizationError:"USER_PERMISSION_DENIED"},message:"do not expose"}]}];
 for(const d of [details,[...details].reverse()])assertEquals((await googleAdsReadError(Response.json({error:{details:d}},{status:403}))).message,"google_ads_search_403__service_disabled");
});
Deno.test("Ads account diagnostics and inventory retain the same safe denial without retrying or mutating",async()=>{
 for(const read of [checkGoogleAdsReadAccess,readGoogleAdsCampaignInventory]){
  const requests:string[]=[];
  const result=await read(async(input,init)=>{
   const url=String(input);requests.push(url);
   if(url.includes('oauth2'))return Response.json({access_token:'fictional',scope:'https://www.googleapis.com/auth/adwords'});
   assertEquals(init?.method,'POST');
   assertEquals(url.includes('/googleAds:search'),true);
   return Response.json({error:{details:[{'@type':'type.googleapis.com/google.rpc.ErrorInfo',reason:'SERVICE_DISABLED'}],message:'secret'}},{status:403});
  },name=>({GOOGLE_ADS_CUSTOMER_ID:'1234567890',GOOGLE_MARKETING_CLIENT_ID:'fictional',GOOGLE_MARKETING_CLIENT_SECRET:'fictional',GOOGLE_MARKETING_REFRESH_TOKEN:'fictional'}[name]));
  assertEquals(requests.length,2);
  assertEquals(JSON.stringify(result).includes('google_ads_search_403__service_disabled'),true);
  assertEquals(JSON.stringify(result).includes('secret'),false);
 }
});
