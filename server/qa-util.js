// Shared replies and encoders for the QA endpoints under /api/qa/.
export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, X-API-Key, X-QA-Mark, X-Amz-Date, X-Amz-Content-Sha256, X-Amz-Security-Token",
  "Access-Control-Expose-Headers": "*"
};

// Made-up values for testing only. They are public, so they protect nothing.
export const DEMO = {
  user: "qa_user",
  password: "QA-MARK-basic-2026",
  bearer: "QA-MARK-bearer-2026",
  apiKey: "QA-MARK-apikey-2026",
  clientId: "qa-client",
  clientSecret: "QA-MARK-secret-2026",
  awsKey: "QAMARKACCESSKEY0001",
  awsSecret: "QA-MARK-aws-secret-2026",
  hawkId: "qa-hawk",
  hawkKey: "QA-MARK-hawk-key-2026",
  domain: "QA"
};

export function json(status, data, headers) {
  const h = new Headers({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...CORS });
  for (const [k, v] of headers || []) h.append(k, v);
  const empty = status === 204 || status === 205 || status === 304;
  return new Response(empty ? null : JSON.stringify(data), { status, headers: h });
}

export const enc = new TextEncoder();
export const hex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
export const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
export const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const b64url = (bytes) => b64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const unb64url = (s) => unb64(s.replace(/-/g, "+").replace(/_/g, "/"));
export const sha256 = async (data) => new Uint8Array(await crypto.subtle.digest("SHA-256", typeof data === "string" ? enc.encode(data) : data));
export async function hmac(key, data) {
  const k = await crypto.subtle.importKey("raw", typeof key === "string" ? enc.encode(key) : key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(data)));
}

// Signed, stateless tokens and codes: no storage needed.
const SIGNING = "kartly-qa-signing-value";
export async function issue(prefix, data, seconds) {
  const body = b64url(enc.encode(JSON.stringify({ ...data, exp: Math.floor(Date.now() / 1000) + seconds })));
  return prefix + body + "." + b64url(await hmac(SIGNING, prefix + body));
}
export async function read(prefix, token) {
  if (typeof token !== "string" || !token.startsWith(prefix)) return null;
  const [body, mac] = token.slice(prefix.length).split(".");
  if (!mac || b64url(await hmac(SIGNING, prefix + body)) !== mac) return null;
  const data = JSON.parse(new TextDecoder().decode(unb64url(body)));
  return data.exp >= Math.floor(Date.now() / 1000) ? data : null;
}

// Headers added by the hosting network carry the caller's address, so they are never returned or stored.
const NETWORK = /^(cf-|x-forwarded-|x-real-ip$|true-client-ip$|cdn-loop$|forwarded$)/i;
export function cleanHeaders(headers) {
  return Object.fromEntries([...headers].filter(([k]) => !NETWORK.test(k)));
}

export const MAX_QA_BODY = 1024 * 1024;
export async function readBytes(request) {
  if (request.method === "GET" || request.method === "HEAD") return new Uint8Array(0);
  return new Uint8Array(await request.arrayBuffer());
}
