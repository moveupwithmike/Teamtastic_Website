import type { ReadPort, ReadSpec, Row } from "./types";
/** Explicit read allowlist. No star selects, mutations, RPCs or provider clients. */
export const SOURCES = {
  prospects: { columns: "id,full_name,email,email_normalized,job_title,company_id,status,source,metadata,last_inbound_at,last_outbound_at,created_at,updated_at", filters: ["id"] },
  companies: { columns: "id,name", filters: ["id"] },
  messages: { columns: "id,prospect_id,sequence_enrollment_id,direction,channel,message_type,provider,provider_message_id,provider_thread_id,header_message_id,in_reply_to,reference_headers,from_address,to_addresses,subject,body_text,body_html,status,classification,classification_method,classification_confidence,sent_at,received_at,created_at,updated_at", filters: ["prospect_id"] },
  outreach_drafts: { columns: "id,prospect_id,campaign_id,sequence_enrollment_id,sequence_step,subject,body_text,status,approved_at,approved_by,provider_message_id,sent_at,created_at,updated_at", filters: ["prospect_id"] },
  sales_response_drafts: { columns: "id,prospect_id,lead_id,subject,body_text,recipient_email,status,approved_at,approved_by,provider_message_id,sent_at,created_at,updated_at", filters: ["prospect_id"] },
  sales_response_revisions: { columns: "id,response_id,revision_type,subject,body_text,actor,created_at", filters: ["response_id"] },
  proposals: { columns: "id,prospect_id,subject,body_text,recipient_email,status,approved_at,approved_by,provider_message_id,sent_at,send_attempted_at,created_at,updated_at", filters: ["prospect_id"] },
  marketing_email_attempts: { columns: "id,prospect_id,kind,source_id,status,message,provider_message_id,accepted_at,created_at,updated_at", filters: ["prospect_id"] },
  sequence_enrollments: { columns: "id,prospect_id,sequence_id,current_step,status,next_action_at,stopped_reason,created_at,updated_at", filters: ["prospect_id"] },
  sequences: { columns: "id,status,requires_approval", filters: ["id"] },
  eddie_campaigns: { columns: "id,name,research_status,approved_at", filters: ["id"] },
  leads: { columns: "id,prospect_id,unsubscribed", filters: ["prospect_id"] },
  suppression_list: { columns: "id,email_normalized,reason", filters: ["email_normalized"] },
  resend_webhook_events: { columns: "id,provider_message_id,event_type,raw_payload,processed_at", filters: ["provider_message_id"] },
  signals: { columns: "id,company_id,signal_type,evidence,observed_at,expires_at", filters: ["company_id"] },
} as const;
export interface SelectQuery extends PromiseLike<{ data: unknown; error: unknown; count?: number | null }> { eq(column: string, value: string): SelectQuery; in(column: string, values: string[]): SelectQuery; order(column: string, options: { ascending: boolean }): SelectQuery; range(from: number, to: number): SelectQuery }
export interface SelectClient { from(table: string): { select(columns: string, options: { count: "exact" }): SelectQuery } }
export function createSelectReader(db: SelectClient): ReadPort {
  return { async read(spec: ReadSpec) {
    try {
      const source = SOURCES[spec.table as keyof typeof SOURCES];
      if (!source || !Number.isInteger(spec.offset) || spec.offset < 0 || !Number.isInteger(spec.limit) || spec.limit < 1 || spec.limit > 500) return { rows: [], failed: true };
      const keys = Object.keys(spec.equals || {});
      if (keys.length + (spec.in ? 1 : 0) !== 1 || [...keys, ...(spec.in ? [spec.in.column] : [])].some(k => !(source.filters as readonly string[]).includes(k))) return { rows: [], failed: true };
      if (spec.in && (!spec.in.values.length || spec.in.values.length > 100)) return { rows: [], failed: true };
      let query = db.from(spec.table).select(source.columns, { count: "exact" });
      for (const [key, value] of Object.entries(spec.equals || {})) query = query.eq(key, value);
      if (spec.in) query = query.in(spec.in.column, spec.in.values);
      const result = await query.order("id", { ascending: true }).range(spec.offset, spec.offset + spec.limit - 1);
      if (result.error || !Number.isSafeInteger(result.count) || Number(result.count) < 0 || !Array.isArray(result.data) || result.data.some(r => !r || typeof r !== "object" || Array.isArray(r))) return { rows: [], failed: true };
      return { rows: result.data as Row[], totalRows: Number(result.count) };
    } catch { return { rows: [], failed: true }; }
  } };
}
