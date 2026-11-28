import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { handleMarketingSync } from "./handler.ts";
Deno.serve((request) => handleMarketingSync(request));
