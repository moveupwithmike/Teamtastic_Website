import "server-only";
import { searchSnapshotIsStale } from "./search-console";

export function googleAdsReportConnection(result, customerValue) {
  const customer = String(customerValue || "").trim().replaceAll("-", "");
  const configured = /^\d{10}$/.test(customer);
  const snapshot = result?.data;
  const accountMatches = Boolean(configured && snapshot?.metrics?.customer_id === customer);
  const connected = Boolean(!result?.error && snapshot && !snapshot.error
    && !searchSnapshotIsStale(snapshot.fetched_at) && accountMatches);
  return { configured, accountMatches, connected };
}

// Credentials indicate setup; only recent successful, account-bound evidence indicates a connection.
export function reportingConnection(result, platform, setting) {
  const expected = String(setting || "").trim().replace(/^act_/, "");
  const field = platform === "meta_ads" ? "account_id" : "property_id";
  const configured = /^\d+$/.test(expected);
  const snapshot = result?.data;
  const accountMatches = Boolean(configured && snapshot?.metrics?.[field] === expected);
  return { configured, accountMatches, connected: Boolean(!result?.error && snapshot && !snapshot.error && accountMatches && !searchSnapshotIsStale(snapshot.fetched_at)) };
}
