"""Generate review artifacts only. No network, credentials, SQL execution or migrations."""
from pathlib import Path
import json,hashlib
root=Path(__file__).resolve().parents[2]
b=root/'docs/tracking/evidence/hosted-restricted-login-preflight'
d=json.loads((b/'READ_ONLY_BASELINE.json').read_text())
assert d['project']['id']=='cutcpkegxwhnafrvfbcd'
assert d['identity']['database']=='postgres' and d['identity']['current_user']=='postgres'
assert d['identity']['new_roles']==[] and not d['identity']['new_table'] and not d['identity']['new_schema']
base=(root/'devtools/stop-before-send/review-artifact/prepare_marketing_email_handoff.sql').read_text()
roles=(root/'devtools/handoff-restricted-login/permissions.sql').read_text()
# Package-level transaction owns all creation/restriction; preserve originals separately.
base=base.replace('BEGIN;','',1).rsplit('COMMIT;',1)[0]
roles=roles.replace('BEGIN;','',1).rsplit('COMMIT;',1)[0]
a=roles.index('do $$ begin');z=roles.index('end $$;',a)+len('end $$;')
roles=roles[:a]+roles[z:]
roles=roles.replace('__OWNED_DATABASE__','postgres').replace('eddy_p2a_installer','postgres')
roles=roles.replace('create role eddy_handoff_login login ', 'create role eddy_handoff_login nologin connection limit 1 ')
functions=d['catalog']['functions']
checks=[]
for f in functions:
 sig=f['signature'].replace("'","''");h=f['hash']
 checks.append(f" IF to_regprocedure('{sig}') IS NULL OR md5(pg_get_functiondef(to_regprocedure('{sig}'))) IS DISTINCT FROM '{h}' THEN RAISE EXCEPTION 'BASELINE_FUNCTION_DRIFT'; END IF;")
flag=d['catalog']['control_hash']
checks.append(" IF NOT EXISTS(SELECT 1 FROM public.system_config WHERE id=true AND md5(jsonb_build_object('outbound_mode',outbound_mode,'nurture_enabled',nurture_enabled,'prospecting_enabled',prospecting_enabled,'social_master_enabled',social_master_enabled,'linkedin_write_enabled',linkedin_write_enabled,'meta_ads_write_enabled',meta_ads_write_enabled,'google_ads_write_enabled',google_ads_write_enabled,'phase3_enrichment_enabled',phase3_enrichment_enabled,'sequence_followups_enabled',sequence_followups_enabled,'manual_apollo_enrichment_enabled',manual_apollo_enrichment_enabled,'advertising_safety_monitor_enabled',advertising_safety_monitor_enabled,'organic_reddit_commercial_approval_confirmed',organic_reddit_commercial_approval_confirmed)::text) IS NOT DISTINCT FROM '"+flag+"') THEN RAISE EXCEPTION 'CONTROL_BASELINE_DRIFT'; END IF;")

# No execution permission can be encoded in a caller-settable GUC or a convenient flag.
# This explicit hold must survive until a new owner-reviewed package supersedes it.
identity="""DO $review_baseline$
BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres' OR current_setting('server_version_num')<>'170006' THEN RAISE EXCEPTION 'BASELINE_IDENTITY_DRIFT'; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('eddy_handoff_login','eddy_handoff_executor')) OR to_regnamespace('eddy_handoff_private') IS NOT NULL OR to_regclass('public.marketing_email_handoff_claims') IS NOT NULL THEN RAISE EXCEPTION 'OBJECT_COLLISION'; END IF;
"""+'\n'.join(checks)+"\n RAISE EXCEPTION 'REVIEW_HOLD: inherited network privileges, shared-writer ownership, hosted identity/TLS and package replay are not accepted; do not remove this hold to apply';\nEND;\n$review_baseline$;\n"
# Guard goes first. Current hosted metadata proves this candidate must refuse.
text="""-- BLOCKED REVIEW CANDIDATE ONLY. NOT APPLY-READY. DO NOT RUN ON HOSTED.
-- Target project: cutcpkegxwhnafrvfbcd, exact API-selected project plus TLS route binding required.
-- postgres/main are NOT unique project identifiers. No credential or LOGIN activation here.
BEGIN;
SET LOCAL lock_timeout='500ms';
SET LOCAL statement_timeout='5s';
"""+(root/'devtools/hosted-restricted-login-review/public-network-guard.sql').read_text()+identity+'\n-- Inert proposed object/permission diff follows the mandatory review hold.\n'+base+'\n'+roles+'\nCOMMIT;\n'
(root/'devtools/hosted-restricted-login-review/blocked-install.sql.review').write_text(text)
manifest={'status':'BLOCKED REVIEW CANDIDATE; never executed','project_id':d['project']['id'],'database':d['identity']['database'],'trusted_installer':d['identity']['current_user'],'guard':'first refuse PUBLIC net authority; then immutable explicit review hold; no bypass parameter','changes_from_local':['LOGIN becomes NOLOGIN CONNECTION LIMIT 1','installer literal becomes verified postgres','database check becomes postgres; unique project route/identity remains an unresolved apply gate','atomic outer transaction, fresh function/control assertions, no HTTP or queue-content reads'],'limitations':['dormant SQL body prepared, NOT package-level replay accepted','shared-writer ownership and exposed-schema setting unresolved','TLS/runtime adapter and off-gate refactor deliberately not implemented past inherited-authority blocker'],'sources':{p:hashlib.sha256((root/p).read_bytes()).hexdigest() for p in ['devtools/stop-before-send/review-artifact/prepare_marketing_email_handoff.sql','devtools/handoff-restricted-login/permissions.sql','devtools/hosted-restricted-login-review/public-network-guard.sql']},'candidate_sha256':hashlib.sha256(text.encode()).hexdigest(),'five_findings':'OPEN','seven_deferrals':'OPEN'}
(b/'REVIEW_PACKAGE.json').write_text(json.dumps(manifest,indent=2)+'\n')
