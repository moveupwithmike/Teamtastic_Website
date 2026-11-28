import { handleApolloEnrichment } from "./handler.ts";
Deno.serve((request)=>handleApolloEnrichment(request));
