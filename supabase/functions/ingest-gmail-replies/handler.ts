import { authorizeServiceRole, authorizeWebhook, errorText, functionError, serviceClient } from "../_shared/runtime.ts";
import { classifyReply } from "../_shared/gmail-classification.ts";

type GmailHeader = { name?: string; value?: string };
type GmailPart = {
  mimeType?: string;
  filename?: string;
  body?: { data?: string };
  parts?: GmailPart[];
};
type GmailMessage = {
  id: string;
  threadId?: string;
  internalDate?: string;
  snippet?: string;
  payload?: GmailPart & { headers?: GmailHeader[] };
};



function decodeBase64Url(value = "") {
  if (!value) return "";
  const normalized = value.replaceAll("-", "+").replaceAll("_", "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  const bytes = Uint8Array.from(atob(padded), (character) => character.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

// Extract text only. Skip quoted subtrees, while keeping a new reply below them.
// Preserving block boundaries lets replyText recognize Outlook's From/Sent history.
function stripHtml(value: string) {
  const html = value.replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<style\b[\s\S]*?<\/style>/gi, "")
    .replace(/<script\b[\s\S]*?<\/script>/gi, "");
  const stack: Array<{ tag: string; quoted: boolean }> = [];
  const voidTags = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
  let text = "";
  let offset = 0;
  const quoted = () => stack.at(-1)?.quoted || false;
  for (const match of html.matchAll(/<\/?([a-z][a-z0-9-]*)\b[^>]*>/gi)) {
    if (!quoted()) text += html.slice(offset, match.index);
    const tag = match[1].toLowerCase();
    const closing = /^<\//.test(match[0]);
    if (closing) {
      const index = stack.findLastIndex(entry => entry.tag === tag);
      if (index >= 0) stack.splice(index);
    } else if (!voidTags.has(tag) && !/\/\s*>$/.test(match[0])) {
      const classes = match[0].match(/\sclass\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
      const classNames = (classes?.[1] || classes?.[2] || classes?.[3] || "").split(/\s+/);
      stack.push({ tag, quoted: quoted() || tag === "blockquote" || classNames.some(name => /^gmail_quote(?:_container)?$/i.test(name)) });
    }
    if (!quoted() && (tag === "br" || tag === "hr" || /^(?:div|p|li|tr|table|h[1-6])$/.test(tag))) text += "\n";
    offset = match.index + match[0].length;
  }
  if (!quoted()) text += html.slice(offset);
  return text
    .replace(/&(?:#(x[0-9a-f]+|[0-9]+)|(nbsp|amp|lt|gt|quot|apos));/gi, (entity, numeric: string | undefined, named: string | undefined) => {
      if (numeric) {
        const point = /^x/i.test(numeric) ? parseInt(numeric.slice(1), 16) : parseInt(numeric, 10);
        return point > 0 && point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff) ? String.fromCodePoint(point) : "\ufffd";
      }
      return ({ nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" } as Record<string, string>)[named?.toLowerCase() || ""] || entity;
    })
    .split(/\r?\n/).map(line => line.replace(/[ \t]+/g, " ").trim())
    .join("\n").replace(/\n{2,}/g, "\n").trim();
}

function findBody(part: GmailPart | undefined, mimeType: string): string {
  // Text attachments are documents, not the customer's reply.
  if (!part || part.filename?.trim() || part.mimeType === "message/rfc822") return "";
  if (part.mimeType === mimeType && part.body?.data) {
    const decoded = decodeBase64Url(part.body.data);
    if (decoded.trim()) return decoded;
  }
  for (const child of part.parts || []) {
    const found = findBody(child, mimeType);
    if (found) return found;
  }
  return "";
}

function messageBody(part?: GmailPart): string {
  // MIME alternatives can be nested beneath multipart/mixed in any order.
  return findBody(part, "text/plain") || stripHtml(findBody(part, "text/html"));
}

function headerMap(headers: GmailHeader[] = []) {
  return Object.fromEntries(headers.map((header) => [String(header.name || "").toLowerCase(), String(header.value || "")]));
}

function emailAddress(value = "") {
  const angleMatch = value.match(/<([^<>\s]+@[^<>\s]+)>/);
  const plainMatch = value.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  return (angleMatch?.[1] || plainMatch?.[0] || "").toLowerCase();
}

function displayName(value = "") {
  const beforeAngle = value.split("<")[0].replaceAll('"', "").trim();
  return beforeAngle || emailAddress(value).split("@")[0] || "Unknown sender";
}

function addressList(value = "") {
  return value.split(",").map(emailAddress).filter(Boolean);
}

function isAutomatedSystemMessage(sender: string, subject: string, headers: Record<string, string>) {
  const localPart = sender.split("@")[0] || "";
  const normalizedSubject = subject.toLowerCase();
  const autoSubmitted = (headers["auto-submitted"] || "").toLowerCase();
  const precedence = (headers.precedence || "").toLowerCase();

  return (
    /(?:^|[._-])(?:no-?reply|do-?not-?reply|mailer-daemon|postmaster)(?:$|[._-])/.test(localPart) ||
    /^(?:notifications?|alerts?|security-alerts?)$/.test(localPart) ||
    (autoSubmitted !== "" && autoSubmitted !== "no") ||
    /^(?:bulk|junk|list)$/.test(precedence) ||
    Boolean(headers["list-id"]) ||
    Boolean(headers["list-unsubscribe"]) ||
    /^(?:security alert|delivery status notification|undeliverable|mail delivery failed)\b/.test(normalizedSubject)
  );
}

async function gmailFetch(path: string, accessToken: string, dependencies: Dependencies) {
  const pause = dependencies.sleep || ((milliseconds: number) => new Promise<void>(resolve => setTimeout(resolve, milliseconds)));
  // Only idempotent Gmail reads are retried. Authorization, missing resources,
  // rate limits, parsing errors and failed database writes stay visible.
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await dependencies.fetcher(`https://gmail.googleapis.com/gmail/v1/users/me/${path}`, {
      method: "GET",
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(15_000),
    });
    if (response.ok) return response.json();
    await response.body?.cancel();
    if (attempt < 2 && [500, 502, 503, 504].includes(response.status)) {
      await pause(1000 * 2 ** attempt);
      continue;
    }
    throw new Error(`Gmail API HTTP ${response.status}`);
  }
  throw new Error("Gmail API retry limit reached");
}

type Dependencies = { createClient: typeof serviceClient; fetcher: typeof fetch; authorize: typeof authorizeWebhook; serviceAuthorized: typeof authorizeServiceRole; sleep?: (milliseconds: number) => Promise<void> };
const defaults: Dependencies = { createClient: serviceClient, fetcher: fetch, authorize: authorizeWebhook, serviceAuthorized: authorizeServiceRole };
async function refreshAccessToken(clientId: string, clientSecret: string, refreshToken: string, dependencies: Dependencies): Promise<string> {
  const pause = dependencies.sleep || ((milliseconds: number) => new Promise<void>(resolve => setTimeout(resolve, milliseconds)));
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await dependencies.fetcher("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: "refresh_token" }),
      signal: AbortSignal.timeout(15_000),
    });
    const data = await response.json().catch(() => ({}));
    if (response.ok && typeof data.access_token === "string" && data.access_token) return data.access_token;
    // Retry temporary provider failures only. Invalid grants require operator recovery.
    if (attempt < 2 && [500, 502, 503, 504].includes(response.status)) {
      await pause(250 * (attempt + 1));
      continue;
    }
    throw new Error(`Google OAuth HTTP ${response.status}: ${data.error || "access_token_missing"}`);
  }
  throw new Error("Google OAuth retry limit reached");
}
function checked<T>(r: {data:T;error:unknown}): T { if(r.error) throw new Error(errorText(r.error)); return r.data; }
export function replyText(body: string) {
  return body.split(/\nOn [^\n]+wrote:|\n-{2,}\s*Original Message\s*-{2,}|\nFrom: [^\n]+\nSent:/i)[0].split("\n").filter(line=>!/^\s*>/.test(line)).join("\n").trim();
}
export async function handleGmailRequest(request: Request, dependencies: Dependencies = defaults) {
  if(request.method!=="POST") return new Response("Method not allowed",{status:405});
  let MAILBOX = Deno.env.get("GMAIL_MAILBOX")?.trim().toLowerCase() || "unverified";
  const unauthorized = await dependencies.authorize(request, "GMAIL_INGESTION_WEBHOOK_SECRET");
  if (unauthorized && !(await dependencies.serviceAuthorized(request))) return unauthorized;
  const supabase = dependencies.createClient();
  const { data: config, error: configError } = await supabase
    .from("system_config")
    .select("master_enabled,gmail_ingestion_enabled,gmail_llm_classification_enabled")
    .eq("id", true)
    .single();
  if (configError) return functionError("config_query_failed");
  if (!config.master_enabled || !config.gmail_ingestion_enabled) {
    return Response.json({ processed: 0, inserted: 0, sync_completed: false, skipped: true, reason: "gmail_ingestion_disabled" });
  }
  const llmClassificationEnabled = Boolean(config.gmail_llm_classification_enabled);

  const clientId = Deno.env.get("GMAIL_CLIENT_ID");
  const clientSecret = Deno.env.get("GMAIL_CLIENT_SECRET");
  const refreshToken = Deno.env.get("GMAIL_REFRESH_TOKEN");
  if (!clientId || !clientSecret || !refreshToken) {
    if (MAILBOX !== "unverified") await supabase.from("mailbox_sync_state").upsert({
      mailbox: MAILBOX, provider: "gmail",
      status: "not_configured",
      last_error: "Gmail OAuth secrets are incomplete",
    }, { onConflict: "mailbox" });
    await supabase.from("agent_log").insert({ agent_name: "gmail-reply-ingestion", action: "poll_inbox", outcome: "failed", error: "Gmail OAuth secrets are incomplete", decision: { mailbox: MAILBOX } });
    return new Response("Gmail OAuth is not configured", { status: 503 });
  }

  try {
    const accessToken = await refreshAccessToken(clientId, clientSecret, refreshToken, dependencies);

    const profile = await gmailFetch("profile", accessToken, dependencies);
    if (!profile.emailAddress) throw new Error("Gmail profile identity missing");
    if (MAILBOX!=="unverified" && MAILBOX!==profile.emailAddress.toLowerCase()) throw new Error("Gmail mailbox identity mismatch");
    MAILBOX=profile.emailAddress.toLowerCase();
    const previous = checked(await supabase.from("mailbox_sync_state").select("*").eq("mailbox",MAILBOX).maybeSingle());
    const previousMeta=previous?.metadata || {};
    const since=previous?.last_synced_at ? Date.parse(previous.last_synced_at)-86400000 : Date.now()-30*86400000;
    const scanQuery=previousMeta.next_page_token && previousMeta.scan_query ? previousMeta.scan_query : `after:${Math.floor(since/1000)} -in:spam -in:trash -from:${MAILBOX}`;
    const page=previousMeta.next_page_token ? `&pageToken=${encodeURIComponent(previousMeta.next_page_token)}` : "";
    checked(await supabase.from("mailbox_sync_state").upsert({mailbox:MAILBOX,provider:"gmail",status:"syncing",last_error:null},{onConflict:"mailbox"}));
    const pageSize = 50;
    const listing = await gmailFetch(`messages?maxResults=${pageSize}&q=${encodeURIComponent(scanQuery)}${page}`,accessToken,dependencies);
    // A full final page is valid. Only the continuation token indicates more work.
    if (!listing || typeof listing !== "object" || Array.isArray(listing) ||
        ("messages" in listing && !Array.isArray(listing.messages)) ||
        ("nextPageToken" in listing && (typeof listing.nextPageToken !== "string" || !listing.nextPageToken.trim()))) {
      throw new Error("Invalid Gmail page");
    }
    const summaries: Array<{ id: string }> = listing.messages || [];
    if (summaries.length > pageSize || summaries.some(item => typeof item?.id !== "string" || !item.id)) {
      throw new Error("Invalid Gmail message list");
    }
    const fullMessages: GmailMessage[] = [];
    for (const summary of summaries) {
      const { data: existing, error: existingError } = await supabase
        .from("messages")
        .select("id")
        .eq("provider", "gmail")
        .eq("provider_message_id", summary.id)
        .maybeSingle();
      if (existingError) throw existingError;
      if (!existing) fullMessages.push(await gmailFetch(`messages/${summary.id}?format=full`, accessToken, dependencies));
    }
    fullMessages.sort((a, b) => Number(a.internalDate || 0) - Number(b.internalDate || 0));

    let inserted = 0;
    let skippedAutomated = 0;
    let skippedUnmatched = 0;
    let newestInternalDate = Number(previousMeta.scan_max_internal_date || previous?.last_message_internal_date || 0);
    for (const message of fullMessages) {
      const headers = headerMap(message.payload?.headers);
      const sender = emailAddress(headers.from);
      if (!sender || sender === MAILBOX) continue;
      const body = replyText(messageBody(message.payload).slice(0, 50_000));
      const subject = headers.subject || "(no subject)";
      const classification = await classifyReply(subject, body, llmClassificationEnabled, errorText);
      if (isAutomatedSystemMessage(sender, subject, headers) && classification.classification !== "out_of_office") {
        skippedAutomated++;
        continue;
      }

      let { data: prospect, error: prospectError } = await supabase
        .from("prospects")
        .select("id,source")
        .eq("email_normalized", sender)
        .maybeSingle();

      if (prospectError) throw prospectError;
      const inReplyTo = headers["in-reply-to"] || "";
      const [threadMatch, headerMatch] = await Promise.all([
        message.threadId
          ? supabase.from("messages").select("id").eq("direction", "outbound").eq("provider_thread_id", message.threadId).limit(1).maybeSingle()
          : Promise.resolve({ data: null, error: null }),
        inReplyTo
          ? supabase.from("messages").select("id").eq("direction", "outbound").eq("header_message_id", inReplyTo).limit(1).maybeSingle()
          : Promise.resolve({ data: null, error: null }),
      ]);
      if (threadMatch.error || headerMatch.error) throw new Error("Outbound thread lookup failed");
      const priorOutbound=prospect ? checked(await supabase.from("messages").select("id").eq("prospect_id",prospect.id).eq("direction","outbound").in("status",["sent","delivered"]).limit(1).maybeSingle()) : null;
      const matchesKnownOutbound = Boolean(threadMatch.data || headerMatch.data || priorOutbound);

      // Inbox warming and unrelated mail must never manufacture sales prospects.
      // Only a known inbound lead may be captured without thread evidence. Apollo,
      // Gmail-imported, test, and brand-new senders must match a recorded outbound.
      if (!matchesKnownOutbound && prospect?.source !== "inbound" && !(prospect && ["unsubscribe","complaint","legal","not_interested"].includes(classification.classification))) {
        skippedUnmatched++;
        continue;
      }
      if (!prospect) {
        const created = await supabase.from("prospects").insert({
          full_name: displayName(headers.from),
          email: sender,
          source: "gmail_reply",
          status: "replied",
          last_inbound_at: new Date(Number(message.internalDate || Date.now())).toISOString(),
        }).select("id,source").single();
        prospect = created.data;
        if (!prospect && created.error?.code === "23505") {
          const raced = await supabase.from("prospects").select("id,source").eq("email_normalized", sender).single();
          prospect = raced.data;
        }
      }
      if (!prospect) throw new Error(`Could not resolve prospect for ${sender}`);

      const receivedAt = new Date(Number(message.internalDate || Date.now())).toISOString();
      const { error: insertError } = await supabase.from("messages").insert({
        prospect_id: prospect.id,
        direction: "inbound",
        message_type: "inbound_reply",
        provider: "gmail",
        provider_message_id: message.id,
        provider_thread_id: message.threadId || null,
        header_message_id: headers["message-id"] || null,
        in_reply_to: headers["in-reply-to"] || null,
        reference_headers: headers.references?.split(/\s+/).filter(Boolean) || [],
        from_address: sender,
        to_addresses: addressList(headers.to),
        cc_addresses: addressList(headers.cc),
        subject,
        body_text: body,
        snippet: message.snippet || body.slice(0, 300),
        raw_headers: {
          from: headers.from || null,
          to: headers.to || null,
          cc: headers.cc || null,
          date: headers.date || null,
          auto_submitted: headers["auto-submitted"] || null,
          precedence: headers.precedence || null,
        },
        status: "received",
        classification: classification.classification,
        classification_confidence: classification.confidence,
        classification_method: classification.method,
        decision_reason: classification.reason,
        received_at: receivedAt,
      });
      if (insertError && insertError.code !== "23505") throw insertError;
      if (!insertError) inserted++;
      newestInternalDate = Math.max(newestInternalDate, Number(message.internalDate || 0));
    }

    const nextToken = listing.nextPageToken ?? null;
    const checkpoint = {
      status: nextToken ? "syncing" : "healthy",
      last_synced_at: nextToken ? previous?.last_synced_at || null : new Date().toISOString(),
      last_message_internal_date: newestInternalDate || null,
      last_error: null,
      metadata: { scanned: summaries.length, inserted, skipped_automated: skippedAutomated, skipped_unmatched: skippedUnmatched, next_page_token: nextToken, scan_query: nextToken ? scanQuery : null, scan_max_internal_date: newestInternalDate },
    };
    const {data:saved,error:saveError} = await supabase.from("mailbox_sync_state").update(checkpoint)
      .eq("mailbox", MAILBOX).eq("status","syncing")
      .select("mailbox,provider,status,last_synced_at,last_message_internal_date,metadata").single();
    if (saveError || !saved || saved.mailbox !== MAILBOX || saved.provider !== "gmail" ||
        saved.status !== checkpoint.status || saved.metadata?.next_page_token !== nextToken ||
        saved.metadata?.scan_query !== checkpoint.metadata.scan_query ||
        saved.metadata?.scan_max_internal_date !== newestInternalDate ||
        saved.last_message_internal_date !== checkpoint.last_message_internal_date ||
        (checkpoint.last_synced_at === null ? saved.last_synced_at !== null :
          Date.parse(saved.last_synced_at) !== Date.parse(checkpoint.last_synced_at))) {
      throw new Error("Gmail checkpoint not confirmed");
    }
    await supabase.from("agent_log").insert({
      agent_name: "gmail-reply-ingestion",
      action: "poll_inbox",
      outcome: "completed",
      decision: { mailbox: MAILBOX, scanned: summaries.length, inserted, skipped_automated: skippedAutomated, skipped_unmatched: skippedUnmatched },
    });
    return Response.json({ processed: summaries.length, inserted, skipped_automated: skippedAutomated, skipped_unmatched: skippedUnmatched, sync_completed: nextToken === null });
  } catch (error) {
    const message = errorText(error).slice(0, 1000);
    // Before Google confirms identity there is no mailbox checkpoint to update.
    // Keep pre-identity failures in the agent log, never a fictitious mailbox row.
    if (MAILBOX !== "unverified") await supabase.from("mailbox_sync_state").upsert({
      mailbox: MAILBOX, provider:"gmail", status: "error",
      last_error: message,
    },{onConflict:"mailbox"});
    await supabase.from("agent_log").insert({
      agent_name: "gmail-reply-ingestion",
      action: "poll_inbox",
      outcome: "failed",
      error: message,
      decision: { mailbox: MAILBOX },
    });
    return new Response("Gmail ingestion failed", { status: 500 });
  }
}
