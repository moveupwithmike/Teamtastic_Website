// Local-only reserved-connection prototype. Not wired into any deployed worker.
export function prototypeFactory(driver, { role = null, deadlineMs = 3000, lockMs = 500, observe = () => {} } = {}) {
  return async () => {
    await driver.verify();
    const abort = new AbortController();
    let client, pid, tx, recipient, attempt, nonce, finished = false, broken = false;
    const lost = () => { broken = true; abort.abort(); };
    const unsubscribe = driver.onLoss(lost);
    const timer = setTimeout(lost, deadlineMs); timer.unref();
    try { client = await driver.pool.reserve().signal(abort.signal); }
    catch (error) { clearTimeout(timer); unsubscribe(); throw error; }
    const query = (text, values = []) => client.unsafe(text, values);
    const session = {
      signal: abort.signal,
      async begin() {
        await query('begin isolation level read committed');
        if (role) {
          if (role !== 'service_role') throw Error('Prototype role not allowlisted');
          await query('set local role service_role');
        }
        await query("select set_config('lock_timeout',$1,true),set_config('statement_timeout','2s',true),set_config('idle_in_transaction_session_timeout','5s',true)", [lockMs+'ms']);
        const [identity] = await query("select pg_backend_pid() pid,txid_current()::text tx,current_database() db,session_user usr,current_setting('cluster_name') cluster");
        if (identity.db !== driver.database || identity.cluster !== driver.cluster || identity.usr !== driver.expectedUser) throw Error('Owned identity mismatch');
        pid = identity.pid; tx = identity.tx; observe({ phase: 'begin', pid, tx });
      },
      async authorize(id, token, message) {
        if (typeof message.to !== 'string') throw Error('One verified recipient required');
        recipient = message.to; attempt = id; nonce = token;
        const [r] = await query('select public.lock_marketing_email_handoff($1::uuid,$2::uuid,$3::jsonb) decision', [id, token, message]);
        if (r.decision.allowed && (r.decision.backend_id !== pid || r.decision.transaction_id !== tx)) throw Error('Authorization identity changed');
        observe({ phase: 'authorized', pid, tx });
        return r.decision;
      },
      async verifyIdentity() {
        if (broken || abort.signal.aborted) return false;
        const [r] = await query(`select pg_backend_pid() pid,txid_current()::text tx,
          exists(select 1 from pg_locks where pid=pg_backend_pid() and locktype='advisory' and granted and objsubid=1
          and ((classid::bigint<<32)|objid::bigint)=hashtextextended('marketing-recipient:'||lower(btrim($1)),0)) held,
          exists(select 1 from public.marketing_email_handoff_claims where attempt_id=$2::uuid and token=$3::uuid and state='in_flight') claim`, [recipient, attempt, nonce]);
        return !broken && !abort.signal.aborted && r.pid === pid && r.tx === tx && r.held && r.claim;
      },
      async commit() { if (broken || abort.signal.aborted) throw Error('Handoff connection uncertain'); await query('commit'); finished = true; },
      async rollback() { if (!broken) { await query('rollback'); finished = true; } },
      async close() {
        clearTimeout(timer); unsubscribe();
        if (!finished || broken) { lost(); await driver.close(); }
        else client.release();
        abort.abort();
      },
    };
    return session;
  };
}
