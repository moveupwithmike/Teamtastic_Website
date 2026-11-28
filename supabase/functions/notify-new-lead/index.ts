import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { handleLeadNotification } from "./handler.ts";

Deno.serve((request) => handleLeadNotification(request));
