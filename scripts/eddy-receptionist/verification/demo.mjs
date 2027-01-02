// Offline driver. All utterances are fixed simulator keys.
import { createVerificationLab } from "./lab.mjs";

const lab = createVerificationLab();
const scenarios = [
  ["New information request", "new", []],
  ["Shared line", "shared", []],
  ["Prior host relationship", "warm", ["hosted"]],
  ["Earlier inquiry", "previous", ["previous"]],
  ["Event participant", "participant", ["participant"]],
  ["Independent account evidence", "customer", []],
  ["Permission withdrawn", "customer", ["withdraw"]],
];
for (const [label, fixture, context] of scenarios) {
  const {caller, verifier, owner} = lab.open(fixture);
  for (const key of ["optIn","request",...context,"review"]) caller.say(key);
  caller.consent("verify");
  verifier.accept(verifier.proof());
  caller.consent("review");
  console.log(label, owner.review() ?? "No active review");
  owner.close();
}
