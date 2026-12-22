// Local restricted-login proof only. No hosted endpoint or worker integration.
export function restrictedFactory(driver, { deadlineMs = 3000, lockMs = 500, observe = () => {} } = {}) {
  if (driver.expectedUser !== 'eddy_handoff_login') throw Error('Restricted database login required');
  return async () => {
    await driver.verify();
    const abort = new AbortController();
    let client, pid, tx, attempt, nonce, finished = false, broken = false;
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
        await query("select set_config('lock_timeout',$1,true),set_config('statement_timeout','2s',true),set_config('idle_in_transaction_session_timeout','5s',true)", [lockMs+'ms']);
        const [identity] = await query("select pg_backend_pid() pid,txid_current()::text tx,current_database() db,session_user usr,current_setting('cluster_name') cluster");
        if (identity.db !== driver.database || identity.cluster !== driver.cluster || identity.usr !== driver.expectedUser) throw Error('Owned identity mismatch');
        pid = identity.pid; tx = identity.tx; observe({ phase: 'begin', pid, tx });
      },
      async authorize(id, token, message) {
        if (typeof message.to !== 'string') throw Error('One verified recipient required');
        attempt = id; nonce = token;
        const [r] = await query('select eddy_handoff_private.authorize($1::uuid,$2::uuid,$3::jsonb) decision', [id, token, message]);
        if (r.decision.allowed && (r.decision.backend_id !== pid || r.decision.transaction_id !== tx)) throw Error('Authorization identity changed');
        observe({ phase: 'authorized', pid, tx });
        return r.decision;
      },
      async verifyIdentity() {
        if (broken || abort.signal.aborted || !attempt || !nonce) return false;
        const [r] = await query('select eddy_handoff_private.verify_transaction($1::uuid,$2::uuid,$3::integer,$4::xid8) verified', [attempt, nonce, pid, tx]);
        return !broken && !abort.signal.aborted && r.verified === true;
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
