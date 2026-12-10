import { handleManualEnrichment } from "./handler.ts";
Deno.serve(request => handleManualEnrichment(request));
