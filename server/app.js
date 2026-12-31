// HTTP layer for the hosted backend: CORS, size limits and one-at-a-time processing around api-core.js.
import "../api-core.js";

const MAX_BODY = 100 * 1024;
const MAX_STATE = 1024 * 1024;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, api_key",
  "Access-Control-Expose-Headers": "X-Rate-Limit, X-Expires-After"
};

function reply(status, message) {
  return new Response(JSON.stringify({ code: status, message }), { status, headers: { "Content-Type": "application/json", ...CORS } });
}

// store: { get(): Promise<object|undefined>, put(object): Promise<void> }
export function createApp(store) {
  let queue = Promise.resolve();
  const storage = {
    load: async (seed) => (await store.get()) || seed(),
    save: async (db) => {
      if (JSON.stringify(db).length > MAX_STATE) throw new Error("Demo data is full; call POST /api/v3/_reset");
      await store.put(db);
    }
  };
  return async function (request) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (!url.pathname.startsWith("/api/v3/")) return reply(404, "Unknown path. The API is under /api/v3/");
    let body;
    if (request.method === "POST" || request.method === "PUT") {
      body = await request.arrayBuffer();
      if (body.byteLength > MAX_BODY) return reply(413, "Request body is larger than 100 KB");
    }
    const copy = new Request(request.url, { method: request.method, headers: request.headers, body });
    const result = queue.then(() => globalThis.KartlyApi.handle(copy, url.pathname.slice("/api/v3".length), url, storage));
    queue = result.catch(() => {});
    const res = await result;
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries(CORS)) headers.set(k, v);
    return new Response(res.body, { status: res.status, headers });
  };
}
