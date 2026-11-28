import { handleOrganicCollection } from "./handler.ts";
Deno.serve((request) => handleOrganicCollection(request));
