export async function loadDailyActionQueue(db) {
  const { data, error } = await db.rpc("get_daily_action_queue");
  return { ready: !error && Array.isArray(data), items: !error && Array.isArray(data) ? data : [] };
}
