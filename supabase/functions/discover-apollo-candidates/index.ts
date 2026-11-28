import { handleApolloDiscovery } from "./handler.ts";
Deno.serve((request)=>handleApolloDiscovery(request));
