// Run the same API on this computer: node server/local.mjs  (data is kept in memory)
import http from "node:http";
import { createApp } from "./app.js";
import { createSync, SYNC_PATH } from "./sync.js";
import { qa, createQaState, stateKey, QA_PREFIX } from "./qa.js";

let db;
const app = createApp({ get: async () => db && structuredClone(db), put: async (v) => { db = structuredClone(v); } });
const port = Number(process.env.PORT) || 8787;

const syncs = new Map();
function syncFor(code) {
  if (!syncs.has(code)) {
    let v;
    syncs.set(code, createSync({ get: async () => v && structuredClone(v), put: async (n) => { v = structuredClone(n); } }));
  }
  return syncs.get(code);
}

const states = new Map();
function stateFor(key) {
  if (!states.has(key)) {
    let v;
    states.set(key, createQaState({ get: async () => v && structuredClone(v), put: async (n) => { v = structuredClone(n); } }));
  }
  return states.get(key);
}
function handlerFor(path) {
  if (path.startsWith(QA_PREFIX)) { const key = stateKey(path); return key ? stateFor(key) : qa; }
  const match = SYNC_PATH.exec(path);
  return match ? syncFor(match[1]) : app;
}

http.createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const hasBody = req.method !== "GET" && req.method !== "HEAD";
  const request = new Request("http://localhost:" + port + req.url, { method: req.method, headers: req.headers, body: hasBody ? Buffer.concat(chunks) : undefined });
  const response = await handlerFor(new URL(request.url).pathname)(request);
  const headers = Object.fromEntries(response.headers);
  const cookies = response.headers.getSetCookie();
  if (cookies.length) headers["set-cookie"] = cookies;
  res.writeHead(response.status, headers);
  res.end(Buffer.from(await response.arrayBuffer()));
}).listen(port, "127.0.0.1", () => console.log("Kartly Petstore on http://localhost:" + port + "/api/v3"));
