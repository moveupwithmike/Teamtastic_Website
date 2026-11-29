import { randomUUID } from "node:crypto";
import { allowedMarketingOrigin } from "@/lib/marketing-intake-origins";

export function GET(request) {
  const url = new URL(request.url), parent = url.searchParams.get("parent"), id = url.searchParams.get("id");
  if (!allowedMarketingOrigin(parent) || !/^[a-zA-Z0-9-]{1,80}$/.test(id || "")) return new Response("Verification unavailable", { status: 403 });
  const key = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  const nonce = randomUUID();
  const json = value => JSON.stringify(value).replace(/</g, "\\u003c");
  const html = `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Teamtastic secure verification</title><body style="margin:0;background:#0f172a;color:#e2e8f0;font:14px sans-serif"><div id="verification"></div><p id="status" role="status">Loading secure verification…</p><script nonce="${nonce}">
  const send = token => parent.postMessage({type:"teamtastic:intake-verification",id:${json(id)},token},${json(parent)});
  window.ready = () => {
    ${key ? `turnstile.render("#verification",{sitekey:${json(key)},theme:"dark",size:"compact",callback:token=>{document.getElementById("status").textContent="Verification complete";send(token)},"expired-callback":()=>{document.getElementById("status").textContent="Verification expired. Please verify again.";send("")},"error-callback":()=>{document.getElementById("status").textContent="Verification unavailable. Please retry.";send("")}});` : 'document.getElementById("status").textContent="Secure verification is temporarily unavailable.";send("");'}
  };
  </script><script src="https://challenges.cloudflare.com/turnstile/v0/api.js?onload=ready&render=explicit" async defer></script></body></html>`;
  return new Response(html, { headers: {
    "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; connect-src https://challenges.cloudflare.com; style-src 'unsafe-inline'; frame-ancestors ${parent}; base-uri 'none'; form-action 'none'`,
  } });
}
