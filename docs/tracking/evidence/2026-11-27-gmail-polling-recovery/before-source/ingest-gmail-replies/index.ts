import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { handleGmailRequest } from "./handler.ts";
Deno.serve((request)=>handleGmailRequest(request));
