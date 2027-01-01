import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { handleConversionAudit } from "./handler.ts";
Deno.serve((request) => handleConversionAudit(request));
