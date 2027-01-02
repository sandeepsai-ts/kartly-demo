// QA endpoints under /api/qa/ for API test steps: echo, sign-in types, GraphQL, slow and failing replies,
// files, cookies, redirects, and receivers that record what arrives.
import { json, CORS, DEMO, enc, hex, sha256, cleanHeaders, readBytes, MAX_QA_BODY } from "./qa-util.js";
import { auth, authorize, token } from "./qa-auth.js";

export const QA_PREFIX = "/api/qa/";
const STATE_PATH = /^\/api\/qa\/(hooks|flaky|counter)\/([a-z0-9-]{6,32})(\/log)?$/;
export const stateKey = (pathname) => { const m = STATE_PATH.exec(pathname); return m ? m[1] + ":" + m[2] : null; };

// Redirects only go to these hosts, so this server cannot be used to send people elsewhere.
const HOSTS = ["kartly-petstore.kankanala-sandeepsai.workers.dev", "kartly-receiver.kankanala-sandeepsai.workers.dev", "localhost", "127.0.0.1"];

const SAMPLE = {
  id: 101, name: "Kartly sample", active: true, deleted: false, note: null, price: 49.5, big: 9007199254740991,
  text: "Café ₹ \"quotes\" <tags> & spaces",
  owner: { name: "QA Tester", roles: ["tester", "viewer"] },
  items: [{ id: 1, name: "Pen", qty: 2 }, { id: 2, name: "Book", qty: 1 }, { id: 3, name: "Lamp", qty: 5 }],
  empty: []
};
function variant(name) {
  const data = structuredClone(SAMPLE);
  if (name === "extra") data.extraField = "only in this variant";
  if (name === "missing") delete data.price;
  if (name === "reordered") data.items.reverse();
  if (name === "type") data.id = "101";
  if (name === "value") data.items[1].qty = 99;
  return data;
}
const FILES = {
  "sample.json": ["application/json", () => JSON.stringify(SAMPLE, null, 2)],
  "sample.csv": ["text/csv", () => "id,name,qty\n" + SAMPLE.items.map((i) => [i.id, i.name, i.qty].join(",")).join("\n") + "\n"],
  "sample.xml": ["application/xml", () => '<?xml version="1.0" encoding="UTF-8"?>\n<order id="101">\n' + SAMPLE.items.map((i) => `  <item id="${i.id}" qty="${i.qty}">${i.name}</item>`).join("\n") + "\n</order>\n"],
  "sample.txt": ["text/plain; charset=utf-8", () => "Kartly sample file\nline 2\n"],
  "sample.bin": ["application/octet-stream", () => Uint8Array.from({ length: 1024 }, (_, i) => i % 256)]
};
const plain = (status, type, data, headers) => new Response(data, { status, headers: { "Content-Type": type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...CORS, ...headers } });
const pause = (seconds) => new Promise((done) => setTimeout(done, seconds * 1000));
const cookiesOf = (request) => Object.fromEntries((request.headers.get("cookie") || "").split(";").map((c) => c.trim()).filter(Boolean).map((c) => { const i = c.indexOf("="); return [c.slice(0, i), c.slice(i + 1)]; }));

async function describe(request, url, bytes) {
  const type = request.headers.get("content-type") || "";
  const query = {};
  for (const [k, v] of url.searchParams) query[k] = k in query ? [].concat(query[k], v) : v;
  const out = { method: request.method, path: url.pathname, query, headers: cleanHeaders(request.headers), cookies: cookiesOf(request), contentType: type, bodyBytes: bytes.length, bodySha256: hex(await sha256(bytes)) };
  if (!bytes.length) return out;
  if (/multipart\/form-data|x-www-form-urlencoded/i.test(type)) {
    try {
      const form = await new Response(bytes, { headers: { "content-type": type } }).formData();
      out.form = {}; out.files = [];
      for (const [k, v] of form) {
        if (typeof v === "string") out.form[k] = k in out.form ? [].concat(out.form[k], v) : v;
        else out.files.push({ field: k, name: v.name, type: v.type, bytes: v.size, sha256: hex(await sha256(new Uint8Array(await v.arrayBuffer()))) });
      }
      return out;
    } catch { out.formError = "The body could not be read as a form"; }
  }
  if (/json|text|xml|javascript|urlencoded/i.test(type) || !type) {
    const text = new TextDecoder().decode(bytes);
    out.text = text.slice(0, 20000);
    if (/json/i.test(type)) { try { out.json = JSON.parse(text); } catch { out.jsonError = "The body is not valid JSON"; } }
  }
  return out;
}

export async function qa(request) {
  const url = new URL(request.url);
  const parts = url.pathname.slice(QA_PREFIX.length).split("/").filter(Boolean);
  const [head, arg] = parts;
  const method = request.method;
  if (method === "OPTIONS" && (head !== "echo" || request.headers.has("access-control-request-method"))) return new Response(null, { status: 204, headers: CORS });
  if (Number(request.headers.get("content-length")) > MAX_QA_BODY) return json(413, { message: "Body is larger than 1 MB" });
  const body = await readBytes(request);
  if (body.length > MAX_QA_BODY) return json(413, { message: "Body is larger than 1 MB" });

  if (head === "echo") return json(200, await describe(request, url, body), [["X-Request-Method", method], ["Allow", CORS["Access-Control-Allow-Methods"]]]);
  if (head === "auth") return auth(arg, request, url, body);
  if (head === "oauth" && arg === "authorize") return authorize(url);
  if (head === "oauth" && arg === "token") return token(request, url, body);
  // Loaded only when called, so the rest of the server runs without the GraphQL package installed.
  if (head === "graphql") return (await import("./qa-graphql.js")).graphqlReply(request, url, body);
  if (head === "json") return json(200, variant(url.searchParams.get("variant")), [["X-QA-Sample", url.searchParams.get("variant") || "base"]]);
  if (head === "file") {
    const file = FILES[arg];
    return file ? plain(200, file[0], file[1](), { "Content-Disposition": `attachment; filename="${arg}"` }) : json(404, { message: "Use " + Object.keys(FILES).join(", ") });
  }
  if (head === "status") {
    const code = Number(arg);
    if (!(code >= 200 && code <= 599)) return json(400, { message: "Use a status from 200 to 599" });
    return json(code, { status: code }, [["X-QA-Status", String(code)]]);
  }
  if (head === "delay") {
    const seconds = Math.min(Math.max(Number(arg) || 0, 0), 150);
    await pause(seconds);
    return json(200, { waitedSeconds: seconds });
  }
  if (head === "redirect") {
    const left = Math.min(Math.max(parseInt(arg, 10) || 1, 1), 20);
    const status = [301, 302, 303, 307, 308].includes(Number(url.searchParams.get("status"))) ? Number(url.searchParams.get("status")) : 302;
    const to = left > 1 ? `${QA_PREFIX}redirect/${left - 1}?status=${status}` : `${QA_PREFIX}echo?redirected=1`;
    return new Response(null, { status, headers: { Location: to, ...CORS } });
  }
  if (head === "redirect-to") {
    let to;
    try { to = new URL(url.searchParams.get("to"), url); } catch { return json(400, { message: "Send ?to=" }); }
    if (!/^https?:$/.test(to.protocol) || !HOSTS.includes(to.hostname)) return json(400, { message: "Redirects only go to " + HOSTS.join(", ") });
    return new Response(null, { status: Number(url.searchParams.get("status")) === 307 ? 307 : 302, headers: { Location: to.href, ...CORS } });
  }
  if (head === "cookies") {
    if (arg === "set") {
      const set = [...url.searchParams].filter(([k, v]) => /^\w{1,40}$/.test(k) && /^[\w.-]{0,200}$/.test(v));
      return json(200, { set: Object.fromEntries(set) }, set.map(([k, v]) => ["Set-Cookie", `${k}=${v}; Path=/api/qa; SameSite=Lax` + (k.startsWith("h_") ? "; HttpOnly" : "")]));
    }
    if (arg === "delete") {
      const names = [...url.searchParams.keys()].filter((k) => /^\w{1,40}$/.test(k));
      return json(200, { deleted: names }, names.map((k) => ["Set-Cookie", `${k}=; Path=/api/qa; Max-Age=0`]));
    }
    return json(200, { cookies: cookiesOf(request) });
  }
  if (head === "items") {
    const count = Math.min(Math.max(parseInt(url.searchParams.get("count") ?? "3", 10) || 0, 0), 200);
    const item = (i) => ({ id: i, name: "Item " + i, price: i * 10, even: i % 2 === 0 });
    if (arg === undefined) return json(200, { count, items: Array.from({ length: count }, (_, i) => item(i + 1)) });
    if (arg === url.searchParams.get("failAt")) return json(500, { message: "Item " + arg + " fails on purpose" });
    return /^\d{1,6}$/.test(arg) ? json(200, item(Number(arg))) : json(400, { message: "Item id must be a number" });
  }
  if (head === "xml") return plain(200, "application/xml", FILES["sample.xml"][1]());
  if (head === "text") return plain(200, "text/plain; charset=utf-8", "Kartly plain text reply\n");
  if (head === "large") {
    const kb = Math.min(Math.max(parseInt(url.searchParams.get("kb"), 10) || 100, 1), 2048);
    return json(200, { kilobytes: kb, data: "x".repeat(kb * 1024) });
  }
  if (!head) return json(200, { endpoints: ["echo", "auth/{none|basic|bearer|apikey|digest|awsv4|hawk|ntlm}", "oauth/authorize", "oauth/token", "graphql", "json", "file/{name}", "status/{code}", "delay/{seconds}", "redirect/{n}", "redirect-to?to=", "cookies", "items", "xml", "text", "large", "hooks/{code}", "flaky/{code}", "counter/{code}"], demoValues: DEMO });
  return json(404, { message: "Unknown path. GET " + QA_PREFIX + " lists the endpoints" });
}

// Receivers, flaky replies and counters. Each code has its own record.
// store: { get(): Promise<object|undefined>, put(object): Promise<void> }
export function createQaState(store) {
  let queue = Promise.resolve();
  const HOUR = 3600 * 1000;
  async function handle(request) {
    const url = new URL(request.url);
    const [, kind, code, log] = STATE_PATH.exec(url.pathname);
    const now = Date.now();
    const state = (await store.get()) || {};
    const entries = (state.entries || []).filter((e) => now - e.at < HOUR);

    if (kind === "hooks" && log) {
      if (request.method === "DELETE") { await store.put({ entries: [] }); return json(200, { cleared: true }); }
      const text = url.searchParams.get("contains");
      if (text !== null) {
        const where = [];
        entries.forEach((e, i) => ["path", "query", "headers", "body"].forEach((part) => { if (text && JSON.stringify(e[part]).includes(text)) where.push({ entry: i + 1, part }); }));
        return json(200, { received: entries.length, found: where.length > 0, where });
      }
      return json(200, { received: entries.length, last: entries[entries.length - 1] || null, entries: entries.map((e) => ({ ...e, at: new Date(e.at).toISOString() })) });
    }
    if (kind === "hooks") {
      const bytes = await readBytes(request);
      if (bytes.length > MAX_QA_BODY) return json(413, { message: "Body is larger than 1 MB" });
      // Basic sign-in is decoded too, so ?contains= can find a password inside it.
      const headers = cleanHeaders(request.headers);
      if (/^Basic /.test(headers.authorization || "")) { try { headers["authorization-decoded"] = atob(headers.authorization.slice(6)); } catch {} }
      entries.push({ at: now, method: request.method, path: url.pathname, query: Object.fromEntries(url.searchParams), headers, body: new TextDecoder().decode(bytes).slice(0, 4000) });
      await store.put({ entries: entries.slice(-20) });
      return json(200, { received: true, count: Math.min(entries.length, 20) });
    }
    const fresh = state.at && now - state.at < HOUR ? state.n || 0 : 0;
    const n = fresh + 1;
    if (kind === "flaky") {
      const fail = Math.min(Math.max(parseInt(url.searchParams.get("fail"), 10) || 2, 0), 20);
      const status = [429, 500, 502, 503, 504].includes(Number(url.searchParams.get("status"))) ? Number(url.searchParams.get("status")) : 503;
      // Succeeds after `fail` failures, then starts over so the next run behaves the same way.
      await store.put({ n: n > fail ? 0 : n, at: now });
      return n > fail ? json(200, { ok: true, attempt: n }) : json(status, { ok: false, attempt: n }, [["Retry-After", "1"]]);
    }
    const target = Math.max(parseInt(url.searchParams.get("target"), 10) || 3, 1);
    await store.put({ n: n >= target ? 0 : n, at: now });
    return json(200, { value: n, target, done: n >= target });
  }
  return function (request) {
    if (request.method === "OPTIONS") return Promise.resolve(new Response(null, { status: 204, headers: CORS }));
    const result = queue.then(() => handle(request));
    queue = result.catch(() => {});
    return result;
  };
}
