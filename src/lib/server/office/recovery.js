import "server-only";

const blocked = new Set(["unsafe_rollback_requires_review","rollback_snapshot_invalid"]);

export async function recoverLaunch(db, action, actor, reason) {
  const unknown = action === "pause" ? "pause_unconfirmed" : "rollback_unconfirmed";
  try {
    const {data,error} = await db.rpc("recover_eddy_b2b_launch", {
      p_action:action,p_actor:actor,p_reason:reason
    });
    if (error) return unknown;
    if (action === "rollback" && data?.changed === false && blocked.has(data.reason)) return data.reason;
    const c = data?.config;
    const phase = action === "pause" ? "paused" : "rolled_back";
    if (data?.version !== 1 || data.changed !== true || data.phase !== phase ||
        c?.prospecting_enabled !== false || c.sequence_followups_enabled !== false ||
        c.proposal_email_enabled !== false || typeof c.outbound_auto_paused !== "boolean" ||
        typeof c.master_enabled !== "boolean" || (action === "pause" && c.master_enabled)) return unknown;
    return null;
  } catch {
    // An interrupted response can arrive after commit. Never replay automatically.
    return unknown;
  }
}
