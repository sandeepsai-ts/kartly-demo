// Run the same API on this computer: node server/local.mjs  (data is kept in memory)
import http from "node:http";
import { createApp } from "./app.js";
import { createSync, SYNC_PATH } from "./sync.js";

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

http.createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const hasBody = req.method === "POST" || req.method === "PUT";
  const match = SYNC_PATH.exec(req.url);
  const response = await (match ? syncFor(match[1]) : app)(new Request("http://localhost:" + port + req.url, { method: req.method, headers: req.headers, body: hasBody ? Buffer.concat(chunks) : undefined }));
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}).listen(port, "127.0.0.1", () => console.log("Kartly Petstore on http://localhost:" + port + "/api/v3"));
