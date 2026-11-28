import { handleFollowupDraftRequest } from "./handler.ts";
Deno.serve((request) => handleFollowupDraftRequest(request));
