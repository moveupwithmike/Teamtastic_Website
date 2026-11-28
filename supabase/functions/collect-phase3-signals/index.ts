import { handleSignalCollection } from "./handler.ts";
Deno.serve((request) => handleSignalCollection(request));
