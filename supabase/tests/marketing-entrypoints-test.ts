// Exercise the actual entrypoint adapter with Deno's second connection-info
// argument, so it cannot be mistaken for injected handler dependencies.
for (const [slug, handlerName] of [["discover-apollo-candidates","handleApolloDiscovery"],["process-apollo-enrichment","handleApolloEnrichment"],["collect-phase3-signals","handleSignalCollection"],["collect-organic-opportunities","handleOrganicCollection"],["send-approved-outreach","handleOutreachRequest"],["draft-sequence-followups","handleFollowupDraftRequest"],["send-nurture-emails","handleNurtureRequest"]]) {
  Deno.test(`marketing entrypoint passes only the request: ${slug}`,async()=>{
    const source=await Deno.readTextFile(new URL(`../functions/${slug}/index.ts`,import.meta.url));
    let callback: any;
    const handler=(...args:unknown[])=>{if(args.length!==1)throw Error("Connection info replaced handler dependencies");return new Response("ok");};
    const code=source.replace(/^import .*;\n/gm,"");
    new Function("Deno",handlerName,code)({serve:(fn:any)=>{callback=fn;}},handler);
    const response=await callback(new Request("https://example.invalid/qa"),{remoteAddr:{hostname:"127.0.0.1"}});
    if(response.status!==200)throw Error("Adapter failed");
  });
}
