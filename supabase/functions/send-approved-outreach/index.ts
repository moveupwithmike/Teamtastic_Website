import { handleOutreachRequest } from "./handler.ts";
Deno.serve((request) => handleOutreachRequest(request));
