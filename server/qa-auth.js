// One endpoint per sign-in type. Replies never repeat the secret that was sent.
import { json, DEMO, enc, hex, b64, unb64, sha256, hmac, issue, read } from "./qa-util.js";
import { md4, md5, hmacMd5 } from "./qa-hash.js";

const ok = (type, extra) => json(200, { authenticated: true, type, ...extra });
const no = (type, reason, challenge) => json(401, { authenticated: false, type, reason }, challenge ? [["WWW-Authenticate", challenge]] : []);
const params = (text) => Object.fromEntries([...text.matchAll(/(\w+)=(?:"([^"]*)"|([^",\s]*))/g)].map((m) => [m[1], m[2] ?? m[3]]));
export const basicPair = (header) => {
  try { const t = new TextDecoder().decode(unb64(header.slice(6).trim())); const i = t.indexOf(":"); return i < 0 ? null : [t.slice(0, i), t.slice(i + 1)]; }
  catch { return null; }
};

export async function bearerUser(header) {
  const token = (/^Bearer\s+(.+)$/i.exec(header || "") || [])[1];
  if (!token) return null;
  if (token === DEMO.bearer) return { sub: "static" };
  return read("qa_at_", token);
}

async function digest(request, url, auth) {
  const algorithm = url.searchParams.get("algorithm") === "SHA-256" ? "SHA-256" : "MD5";
  const qop = url.searchParams.get("qop") === "none" ? "" : "auth";
  const realm = "kartly-qa", nonce = "kartly-qa-nonce";
  const challenge = `Digest realm="${realm}", nonce="${nonce}", algorithm=${algorithm}, opaque="kartly"` + (qop ? `, qop="${qop}"` : "");
  if (!auth.startsWith("Digest ")) return no("digest", "No Digest header yet", challenge);
  const p = params(auth.slice(7));
  const H = async (s) => hex(algorithm === "MD5" ? md5(enc.encode(s)) : await sha256(s));
  const ha1 = await H(`${DEMO.user}:${realm}:${DEMO.password}`), ha2 = await H(`${request.method}:${p.uri}`);
  const want = qop ? await H(`${ha1}:${nonce}:${p.nc}:${p.cnonce}:${p.qop}:${ha2}`) : await H(`${ha1}:${nonce}:${ha2}`);
  if (p.username !== DEMO.user || p.nonce !== nonce || p.response !== want) return no("digest", "Wrong user name or password", challenge);
  if (p.uri !== url.pathname + url.search) return no("digest", "uri in the header does not match the address called", challenge);
  return ok("digest", { user: p.username, algorithm, qop: p.qop || "none" });
}

const rfc3986 = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
async function awsv4(request, url, auth, body) {
  const m = /^AWS4-HMAC-SHA256\s+Credential=([^,]+),\s*SignedHeaders=([^,]+),\s*Signature=([0-9a-f]{64})/.exec(auth);
  if (!m) return no("aws", "No AWS Signature V4 Authorization header");
  const [akid, date, region, service] = m[1].split("/");
  if (akid !== DEMO.awsKey) return no("aws", "Unknown access key");
  const amzDate = request.headers.get("x-amz-date") || "";
  const query = [...url.searchParams].map(([k, v]) => [rfc3986(k), rfc3986(v)]).sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : 1) : a[0] < b[0] ? -1 : 1)).map((p) => p.join("=")).join("&");
  const headers = m[2].split(";").map((h) => h + ":" + (request.headers.get(h) ?? (h === "host" ? url.host : "")).trim().replace(/\s+/g, " ") + "\n").join("");
  const payload = request.headers.get("x-amz-content-sha256") || hex(await sha256(body));
  const canonical = [request.method, url.pathname, query, headers, m[2], payload].join("\n");
  const toSign = ["AWS4-HMAC-SHA256", amzDate, `${date}/${region}/${service}/aws4_request`, hex(await sha256(canonical))].join("\n");
  let key = await hmac("AWS4" + DEMO.awsSecret, date);
  for (const part of [region, service, "aws4_request"]) key = await hmac(key, part);
  if (hex(await hmac(key, toSign)) !== m[3]) return no("aws", "Signature does not match");
  return ok("aws", { region, service });
}

export async function hawkMac(key, method, url, p) {
  const port = url.port || (url.protocol === "https:" ? "443" : "80");
  const ext = (p.ext || "").replace(/\\/g, "\\\\").replace(/\n/g, "\\n");
  const text = ["hawk.1.header", p.ts, p.nonce, method, url.pathname + url.search, url.hostname, port, p.hash || "", ext, ""].join("\n");
  return b64(await hmac(key, text));
}
async function hawk(request, url, auth, body) {
  if (!auth.startsWith("Hawk ")) return no("hawk", "No Hawk header", "Hawk");
  const p = params(auth.slice(5));
  if (p.id !== DEMO.hawkId) return no("hawk", "Unknown id", "Hawk");
  if ((await hawkMac(DEMO.hawkKey, request.method, url, p)) !== p.mac) return no("hawk", "mac does not match", "Hawk");
  if (p.hash) {
    const type = (request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    const want = b64(await sha256(`hawk.1.payload\n${type}\n${new TextDecoder().decode(body)}\n`));
    if (want !== p.hash) return no("hawk", "payload hash does not match", "Hawk");
  }
  return ok("hawk", { skewSeconds: Math.floor(Date.now() / 1000) - Number(p.ts) });
}

const utf16 = (s) => { const out = new Uint8Array(s.length * 2); for (let i = 0; i < s.length; i++) { out[i * 2] = s.charCodeAt(i) & 255; out[i * 2 + 1] = s.charCodeAt(i) >> 8; } return out; };
const join = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };
const u16 = (n) => new Uint8Array([n & 255, n >> 8]);
const u32 = (n) => join(u16(n & 65535), u16(n >>> 16));
const CHALLENGE = new Uint8Array([0x4b, 0x61, 0x72, 0x74, 0x6c, 0x79, 0x51, 0x41]);
function ntlmType2() {
  const target = utf16(DEMO.domain);
  const pair = (id, value) => join(u16(id), u16(value.length), value);
  const info = join(pair(2, target), pair(1, utf16("KARTLY")), pair(0, new Uint8Array(0)));
  const head = 48;
  return join(enc.encode("NTLMSSP\0"), u32(2), u16(target.length), u16(target.length), u32(head), u32(0x00898205),
    CHALLENGE, new Uint8Array(8), u16(info.length), u16(info.length), u32(head + target.length), target, info);
}
export function ntlmProof(password, user, domain, challenge, blob) {
  const key = hmacMd5(md4(utf16(password)), utf16(user.toUpperCase() + domain));
  return hmacMd5(key, join(challenge, blob));
}
function ntlm(auth) {
  if (!auth.startsWith("NTLM ")) return no("ntlm", "No NTLM header yet", "NTLM");
  let msg;
  try { msg = unb64(auth.slice(5).trim()); } catch { return no("ntlm", "Header is not base64", "NTLM"); }
  if (msg[8] === 1) return no("ntlm", "Challenge sent", "NTLM " + b64(ntlmType2()));
  if (msg[8] !== 3) return no("ntlm", "Unexpected NTLM message", "NTLM");
  const view = new DataView(msg.buffer);
  const field = (at) => msg.slice(view.getUint32(at + 4, true), view.getUint32(at + 4, true) + view.getUint16(at, true));
  const text = (bytes) => new TextDecoder("utf-16le").decode(bytes);
  const response = field(20), domain = text(field(28)), user = text(field(36));
  if (response.length <= 24) return no("ntlm", "Only NTLMv2 is accepted", "NTLM");
  if (user !== DEMO.user || hex(ntlmProof(DEMO.password, user, domain, CHALLENGE, response.slice(16))) !== hex(response.slice(0, 16))) return no("ntlm", "Wrong user name or password", "NTLM");
  return ok("ntlm", { user, domain });
}

export async function auth(kind, request, url, body) {
  const header = request.headers.get("authorization") || "";
  if (kind === "none") return ok("none", { sentAuthorizationHeader: header !== "" });
  if (kind === "basic") {
    const pair = header.startsWith("Basic ") && basicPair(header);
    return pair && pair[0] === DEMO.user && pair[1] === DEMO.password ? ok("basic", { user: pair[0] }) : no("basic", "Wrong or missing user name and password", 'Basic realm="kartly-qa"');
  }
  if (kind === "bearer") {
    const who = await bearerUser(header);
    return who ? ok("bearer", { subject: who.sub, scope: who.scope || "" }) : no("bearer", "Wrong, expired or missing token", "Bearer");
  }
  if (kind === "apikey") {
    const inHeader = request.headers.get("x-api-key"), inQuery = url.searchParams.get("api_key");
    return inHeader === DEMO.apiKey || inQuery === DEMO.apiKey ? ok("apikey", { sentIn: inHeader === DEMO.apiKey ? "header X-API-Key" : "query api_key" }) : no("apikey", "Wrong or missing key");
  }
  if (kind === "digest") return digest(request, url, header);
  if (kind === "awsv4") return awsv4(request, url, header, body);
  if (kind === "hawk") return hawk(request, url, header, body);
  if (kind === "ntlm") return ntlm(header);
  return json(404, { message: "Unknown sign-in type" });
}

// ---- OAuth 2.0 ----
const oauthError = (status, error, description) => json(status, { error, error_description: description });
// Only these are redirected to automatically. Any other address gets a page naming it, with a link to click,
// so this server cannot silently send people elsewhere.
const AUTO = ["localhost", "127.0.0.1", "oauth.pstmn.io"];
const webAddress = (uri) => { try { const u = new URL(uri); return u.protocol === "https:" || u.protocol === "http:" ? u : null; } catch { return null; } };
const escape = (s) => String(s).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");

export async function authorize(url) {
  const q = url.searchParams, uri = q.get("redirect_uri");
  if (q.get("client_id") !== DEMO.clientId) return oauthError(400, "invalid_client", "Unknown client_id");
  if (!uri || !webAddress(uri)) return oauthError(400, "invalid_request", "redirect_uri must be an http or https address");
  if (q.get("response_type") !== "code") return oauthError(400, "unsupported_response_type", "Only response_type=code");
  const decision = q.get("decision");
  if (decision) {
    const to = new URL(uri);
    if (decision === "allow") to.searchParams.set("code", await issue("qa_code_", { uri, challenge: q.get("code_challenge") || "", method: q.get("code_challenge_method") || "plain", scope: q.get("scope") || "" }, 300));
    else to.searchParams.set("error", "access_denied");
    if (q.get("state")) to.searchParams.set("state", q.get("state"));
    if (AUTO.includes(to.hostname)) return new Response(null, { status: 302, headers: { Location: to.href, "Cache-Control": "no-store" } });
    return html(`<h1>Continue to ${escape(to.host)}?</h1><p>This test server is about to hand you to that address.</p><p><a href="${escape(to.href)}" data-testid="oauth-continue">Continue</a></p>`);
  }
  const hidden = [...q].map(([k, v]) => `<input type="hidden" name="${escape(k)}" value="${escape(v)}">`).join("");
  return html(`<h1>Kartly test sign-in</h1><p>A test server with made-up data. Allow <b>${escape(DEMO.clientId)}</b> to continue to <b>${escape(webAddress(uri).host)}</b>?</p>
<form method="get">${hidden}<button name="decision" value="allow" data-testid="oauth-allow">Allow</button> <button name="decision" value="deny" data-testid="oauth-deny">Deny</button></form>`);
}
const html = (body) => new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Kartly test sign-in</title><body style="font:16px system-ui;max-width:420px;margin:60px auto;padding:0 16px">${body}</body>`,
  { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });

export async function token(request, url, body) {
  if (request.method !== "POST") return oauthError(405, "invalid_request", "Use POST");
  const text = new TextDecoder().decode(body);
  let f;
  if ((request.headers.get("content-type") || "").includes("json")) { try { f = new URLSearchParams(JSON.parse(text)); } catch { return oauthError(400, "invalid_request", "Body is not valid JSON"); } }
  else f = new URLSearchParams(text);
  const header = request.headers.get("authorization") || "";
  const pair = header.startsWith("Basic ") && basicPair(header);
  const how = pair ? "header" : f.get("client_secret") ? "body" : "none";
  const [id, secret] = pair || [f.get("client_id"), f.get("client_secret")];
  const require = url.searchParams.get("require");
  if (require && require !== how) return oauthError(401, "invalid_client", `This address needs the client secret in the ${require}; it arrived in: ${how}`);
  const grant = f.get("grant_type");
  let sub = "client", scope = f.get("scope") || "", code;
  if (grant === "authorization_code") {
    code = await read("qa_code_", f.get("code"));
    if (!code || code.uri !== f.get("redirect_uri")) return oauthError(400, "invalid_grant", "Wrong or expired code, or a different redirect_uri");
    if (code.challenge) {
      const verifier = f.get("code_verifier") || "";
      const got = code.method === "S256" ? b64(await sha256(verifier)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") : verifier;
      if (got !== code.challenge) return oauthError(400, "invalid_grant", "code_verifier does not match");
    }
    sub = "user"; scope = code.scope;
  }
  // A public client using PKCE has no secret; every other case needs it.
  if (id !== DEMO.clientId || (secret !== DEMO.clientSecret && !(code && code.challenge && how === "none"))) return oauthError(401, "invalid_client", "Wrong client id or secret");
  if (grant === "password") {
    if (f.get("username") !== DEMO.user || f.get("password") !== DEMO.password) return oauthError(400, "invalid_grant", "Wrong user name or password");
    sub = "user";
  } else if (grant === "refresh_token") {
    const old = await read("qa_rt_", f.get("refresh_token"));
    if (!old) return oauthError(400, "invalid_grant", "Wrong or expired refresh token");
    sub = old.sub; scope = old.scope;
  } else if (grant !== "client_credentials" && grant !== "authorization_code") {
    return oauthError(400, "unsupported_grant_type", "Use client_credentials, password, authorization_code or refresh_token");
  }
  const seconds = Math.min(Number(url.searchParams.get("expires_in")) || 3600, 86400);
  return json(200, { access_token: await issue("qa_at_", { sub, scope }, seconds), token_type: "Bearer", expires_in: seconds, refresh_token: await issue("qa_rt_", { sub, scope }, 86400), scope, client_auth: how });
}
