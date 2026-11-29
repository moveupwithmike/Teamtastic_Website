// Read-only report parsing. Provider money stays in the account's currency;
// these samples are never imported into the separate manual ROI cost ledger.
function number(value, {integer = false} = {}) {
  if ((typeof value !== 'number' && typeof value !== 'string') || String(value).trim() === '') throw Error('advertising_report_metric_unverified');
  if (typeof value === 'string' && !/^\d+(?:\.\d+)?$/.test(value)) throw Error('advertising_report_metric_unverified');
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0 || (integer && !Number.isSafeInteger(parsed))) throw Error('advertising_report_metric_unverified');
  return parsed;
}
function currency(value) {
  if (typeof value !== 'string' || !/^[A-Z]{3}$/.test(value)) throw Error('advertising_report_currency_unverified');
  return value;
}
function identity(value) {
  if (!/^\d+$/.test(String(value || ''))) throw Error('advertising_report_campaign_unverified');
  return String(value);
}
function coverage(rows, hasMore) {
  return {row_limit:20, complete: !hasMore && rows.length < 20, has_more:Boolean(hasMore), scope:'campaign activity in reporting window; not campaign inventory'};
}
export function googleCampaignReport(data, customerId) {
  const rows = data?.results === undefined ? [] : data.results;
  if (!data || typeof data !== 'object' || Array.isArray(data) || data.error || !Array.isArray(rows) || rows.length > 20) throw Error('google_ads_report_unverified');
  const campaigns = rows.map(row => {
    if (String(row?.customer?.id) !== customerId) throw Error('advertising_report_account_mismatch');
    const unit = currency(row.customer.currencyCode);
    const cost = number(row.metrics?.costMicros,{integer:true}) / 1000000;
    return {campaign_id:identity(row.campaign?.id),campaign:row.campaign?.name || 'unknown',currency:unit,cost_amount:cost,cost_usd:unit==='USD'?cost:null,
      clicks:number(row.metrics?.clicks,{integer:true}),conversions:number(row.metrics?.conversions),impressions:number(row.metrics?.impressions,{integer:true})};
  });
  return {campaigns,coverage:coverage(rows,data.nextPageToken),currency_conversion:'none'};
}
export function metaCampaignReport(data, accountId) {
  const rows = data?.data;
  if (!Array.isArray(rows) || rows.length > 20) throw Error('meta_ads_report_unverified');
  const campaigns = rows.map(row => {
    if (String(row?.account_id) !== accountId) throw Error('advertising_report_account_mismatch');
    const unit = currency(row.account_currency);
    const spend = number(row.spend);
    // Action types can overlap (for example lead and omni_lead). They must
    // remain separate, never summed into a made-up conversion/result total.
    if (row.actions != null && !Array.isArray(row.actions)) throw Error('meta_ads_report_unverified');
    const actions=(row.actions || []).map(action => {
      if (typeof action.action_type !== 'string' || !action.action_type) throw Error('meta_ads_report_unverified');
      return {action_type:action.action_type,value:number(action.value)};
    });
    return {campaign_id:identity(row.campaign_id),campaign:row.campaign_name || 'unknown',currency:unit,spend_amount:spend,spend_usd:unit==='USD'?spend:null,
      clicks:number(row.clicks,{integer:true}),impressions:number(row.impressions,{integer:true}),actions,results:null};
  });
  return {campaigns,coverage:coverage(rows,data.paging?.next),currency_conversion:'none',results_definition:'Action types are reported separately and may overlap; no combined results total.'};
}
