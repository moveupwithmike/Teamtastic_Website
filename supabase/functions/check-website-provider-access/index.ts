import {handleProviderAccess} from "./handler.ts";
Deno.serve(request=>handleProviderAccess(request));
