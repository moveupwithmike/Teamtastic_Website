// Exact-account, bounded inventory reads only. No status/budget mutation API.
export async function readMetaAdsInventory(fetcher, env) {
  const account = (env('META_AD_ACCOUNT_ID') || '').replace(/^act_/, '');
  const version = env('META_GRAPH_API_VERSION');
  const token = env('META_MARKETING_ACCESS_TOKEN');
  if (!/^\d+$/.test(account) || !/^v\d+\.\d+$/.test(version || '') || !token) return {passed:false,reason:'configured_account_or_token_missing',ad_mutations:0};
  const base = `https://graph.facebook.com/${version}/act_${account}`;
  const get = async path => {
    const response = await fetcher(path,{method:'GET',headers:{Authorization:`Bearer ${token}`},redirect:'error',signal:AbortSignal.timeout(20000)});
    const data=await response.json().catch(()=>null);
    if (!response.ok || !data || data.error) throw Error('meta_inventory_read_failed');
    return data;
  };
  const metadata=await get(`${base}?fields=account_id,currency,timezone_name,account_status`);
  if (String(metadata.account_id)!==account || !/^[A-Z]{3}$/.test(metadata.currency || '') || typeof metadata.timezone_name!=='string' || !metadata.timezone_name) return {passed:false,reason:'account_metadata_unverified',ad_mutations:0};
  const inventory=await get(`${base}/campaigns?fields=id,account_id,status,daily_budget,lifetime_budget&limit=10`);
  if (!Array.isArray(inventory.data) || inventory.data.length>10 || inventory.data.some(row=>String(row.account_id)!==account || !/^\d+$/.test(row.id || ''))) return {passed:false,reason:'inventory_account_or_bound_unverified',ad_mutations:0};
  return {passed:true,account_id:account,currency:metadata.currency,time_zone:metadata.timezone_name,account_status:metadata.account_status,
    campaigns:inventory.data.map(row=>({campaign_id:String(row.id),status:row.status || null,daily_budget_minor_units:row.daily_budget ?? null,lifetime_budget_minor_units:row.lifetime_budget ?? null})),
    more_results:Boolean(inventory.paging?.next),budget_review:'No owner mapping selected; ad-set layout, fixed budget, native stop and recovery still require verification.',mappings_saved:0,ad_mutations:0};
}
