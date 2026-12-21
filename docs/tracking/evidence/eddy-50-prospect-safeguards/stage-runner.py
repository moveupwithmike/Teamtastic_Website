import os,sys,json,subprocess,time,pathlib,resource
root=pathlib.Path('/Users/moveupwithmike/.codex/worktrees/reporting-gmail-recovery-20261217/Teamtastic_Website'); dest=root/'docs/tracking/evidence/eddy-50-prospect-safeguards'
label=sys.argv[1];cmd=sys.argv[2:]
def read(cmd):
 p=subprocess.run(cmd,capture_output=True,text=True,timeout=15);return {'exit':p.returncode,'text':p.stdout+p.stderr}
def state():return {'memory':read(['memory_pressure','-Q']),'swap':read(['sysctl','vm.swapusage']),'disk':read(['df','-h',str(root)])}
env={k:v for k,v in os.environ.items() if k in ['PATH','HOME','TMPDIR','LANG','LC_ALL','SHELL','USER','LOGNAME']};env.update({'NEXT_TELEMETRY_DISABLED':'1','NODE_OPTIONS':'--max-old-space-size='+('4096' if label.startswith('webpack') else '1536'),'CI':'1'})
for k in ['EDDY_BETA_CAPTURE','EDDY_3C_DEMOS']:
 if k in os.environ:env[k]=os.environ[k]
before=state();start=time.time();log=dest/(label+'.log')
try:
 with log.open('w') as f:p=subprocess.run(cmd,cwd=root,env=env,stdout=f,stderr=subprocess.STDOUT,timeout=360)
 code=p.returncode
except subprocess.TimeoutExpired:code=124
result={'stage':label,'command':cmd,'exit':code,'elapsed_seconds':round(time.time()-start,3),'resources_before':before,'resources_after':state(),'max_child_rss_os_units':resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss,'sanitized_env':'allowlist only; no credentials/provider configuration; no inherited evidence capture flags except exact requested output path'}
(dest/(label+'.stage.json')).write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({k:v for k,v in result.items() if k not in ['resources_before','resources_after']}));print('\n'.join(log.read_text().splitlines()[-12:]));sys.exit(code)
