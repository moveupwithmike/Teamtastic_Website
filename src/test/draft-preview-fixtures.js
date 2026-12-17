import { policyFixture, POLICY_NOW } from "./draft-policy-fixtures";
import library from "./fixtures/eddy-email-brand.json";
/** Fictional, isolated read ports. Never a production account/freshness adapter. */
/** @param {import("@/lib/server/draft-policy/contracts").DraftPurpose} purpose */
export async function previewFixture(purpose="first_contact") {
 const f=await policyFixture(purpose,{approvedPolicies:false});
 f.brand.entries.push({id:"fictional-email-guideline",...library.proposed_settings.new_guideline,enabled:true,approved_by:"Fictional owner",approved_at:POLICY_NOW});
 const profile={...f.evidence.scope,audience:"corporate",classification:"research_seed",source:f.evidence.context.identity.source};
 /** @type {import("@/lib/server/draft-preview/service").PreviewDependencies} */
 const deps={...f.deps,readProfile:async()=>structuredClone(profile)};
 return {...f,profile,deps};
}
