import {handleApprovedEnrichment} from "./handler.ts";
Deno.serve(request=>handleApprovedEnrichment(request));
