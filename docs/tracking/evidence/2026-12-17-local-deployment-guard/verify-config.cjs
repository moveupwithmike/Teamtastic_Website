const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto'),Ajv=require(process.cwd()+'/node_modules/ajv');
const dir='docs/tracking/evidence/2026-12-17-local-deployment-guard/';
const before=JSON.parse(fs.readFileSync(dir+'vercel.before.json')),actual=JSON.parse(fs.readFileSync('vercel.json')),schema=JSON.parse(fs.readFileSync(dir+'vercel.schema.json'));
const ajv=new Ajv({allErrors:true,schemaId:'id',meta:false,logger:false});
ajv.addMetaSchema(require(process.cwd()+'/node_modules/ajv/lib/refs/json-schema-draft-04.json'));
let completeSchemaCompilation;
try { ajv.compile(schema); completeSchemaCompilation={status:'PASS'}; }
catch(error) { completeSchemaCompilation={status:'BLOCKED_SCHEMA_METADATA',message:String(error.message),note:'Upstream schema declares Draft-04 but uses numeric exclusiveMinimum in unused function-trigger definitions; failure occurs before either baseline or candidate is validated.'}; }
fs.writeFileSync(dir+'FULL_SCHEMA_COMPILATION.json',JSON.stringify(completeSchemaCompilation,null,2)+'\n');
// Root has no conditionals/references: retain every root constraint, and all
// official definitions for every property used by this exact config. Do not
// repair the vendor schema or disable meta-schema validation.
assert.deepEqual(Object.keys(schema).sort(),['$schema','type','additionalProperties','properties'].sort());
assert.deepEqual(Object.keys(actual).sort(),['crons','git']);
const relevant={...schema,properties:Object.fromEntries(Object.keys(actual).map(k=>[k,schema.properties[k]]))};
fs.writeFileSync(dir+'applicable.schema.json',JSON.stringify(relevant,null,2)+'\n');
const validate=ajv.compile(relevant),passed=validate(actual);assert.equal(passed,true,JSON.stringify(validate.errors));
assert.deepEqual(actual.git,{deploymentEnabled:false});const rest=structuredClone(actual);delete rest.git;assert.deepEqual(rest,before);
const bytesBefore=fs.readFileSync(dir+'vercel.before.json'),bytesActual=fs.readFileSync('vercel.json');
assert.deepEqual(bytesActual,Buffer.from(bytesBefore.toString().replace('{\n','{\n  "git": {\n    "deploymentEnabled": false\n  },\n')));
const result={passed:true,officialSchemaApplicableFieldsPassed:true,fullSchemaCompilation:completeSchemaCompilation.status,schemaDialect:schema.$schema,validator:'ajv '+require(process.cwd()+'/node_modules/ajv/package.json').version,guard:{deploymentEnabled:false,scope:'All Git branches, per official Vercel contract'},existingValuesUnchanged:true,existingBytesUnchangedExceptGuardInsertion:true,cronEntries:actual.crons,cronCount:actual.crons.length,configSha256:crypto.createHash('sha256').update(bytesActual).digest('hex'),notTested:'No hosted deployment-trigger experiment; Vercel dashboard unchanged. Manual CLI/API/deploy-hook activity is outside this Git guard.'};
fs.writeFileSync(dir+'CONFIG_VERIFICATION.json',JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result,null,2));
