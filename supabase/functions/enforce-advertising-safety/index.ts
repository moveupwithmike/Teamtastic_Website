import {handleAdvertisingSafety} from "./handler.ts";
Deno.serve(request=>handleAdvertisingSafety(request));
