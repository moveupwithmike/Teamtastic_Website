function utc(ms) {
  return ms===null ? "—" : new Date(ms).toISOString().slice(0,16).replace("T"," ");
}

export default function SchedulerMonitor({monitor}) {
  return <section aria-labelledby="scheduler-heading" className="rounded-2xl border border-white/10 bg-white/5 p-5">
    <h3 id="scheduler-heading" className="text-xl font-bold text-white">Scheduler evidence</h3>
    <p className="mt-2 text-sm text-slate-200">{monitor.detail}</p>
    {monitor.rows.length>0 && <>
      <p className="mt-1 text-sm text-slate-400">Checked {utc(monitor.asOf)} UTC. A successful run can still leave work incomplete. Check delivery records before acting.</p>
      <details className="mt-4" open={monitor.status==="blocker"}>
        <summary className="cursor-pointer font-semibold text-sky-200">Review schedules and failure types</summary>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="mb-2 text-left text-xs text-slate-400">Failure counts cover up to 24 hours. All times are UTC.</caption>
            <thead className="text-slate-300"><tr>
              {["Schedule","Evidence","Startup","Execution","Unknown","Last failure","Last success"].map(title=>
                <th key={title} scope="col" className="whitespace-nowrap py-2 pr-4">{title}</th>)}
            </tr></thead>
            <tbody>{monitor.rows.map(row=><tr key={row.label} className="border-t border-white/10 text-slate-300">
              <th scope="row" className="py-2 pr-4 text-white">{row.label}</th>
              <td className={row.blocked?"pr-4 text-red-200":"pr-4"}>{row.state}</td>
              <td>{row.startup}</td><td>{row.execution}</td><td>{row.unknown}</td>
              <td className="whitespace-nowrap pr-4">{utc(row.lastFailure)}</td>
              <td className="whitespace-nowrap">{utc(row.lastSuccess)}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </details>
    </>}
  </section>;
}
