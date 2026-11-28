import json,re
from pathlib import Path
root=Path(__file__).resolve().parents[4]
b=Path(__file__).resolve().parent
migration=root/'supabase/migrations/20261127035533_repair_sale_client_handoff_recovery.sql'
bodies=re.findall(r'AS \$function\$(.*?)\$function\$',migration.read_text(),re.S)
rows=json.loads((b/'applied-functions.json').read_text())['rows']
assert len(bodies)==len(rows)==2
for row in rows:
 expected=bodies[0] if row['proname']=='process_paid_conversion_after_eligibility' else bodies[1]
 assert row['prosrc']==expected
 assert row['proowner']==16384 and row['proconfig']==['search_path=""']
 assert row['prosecdef']==(row['schema']=='private')
 assert row['proacl']==('{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}' if row['schema']=='private' else '{postgres=X/postgres,service_role=X/postgres}')
checks=json.loads((b/'applied-core-checks.json').read_text())['rows'][0]['checks']
assert len(checks)==14 and all(checks.values())
print('14 applied core checks plus exact source/security validation passed.')
