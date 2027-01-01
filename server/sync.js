// Shared cart and orders for the website and the mobile app, one record per sync code.
// Demo data only: anyone who knows a code can read and change it.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, PUT, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};
const MAX_BODY = 20 * 1024;
export const SYNC_PATH = /^\/api\/sync\/([a-z0-9-]{6,32})$/;

function reply(status, data) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...CORS } });
}
const int = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
const text = (v, re) => typeof v === "string" && re.test(v);
const validCart = (c) => Array.isArray(c) && c.length <= 12 && c.every((l) => l && int(l.id, 1, 12) && int(l.qty, 1, 99));
const validOrders = (o) => Array.isArray(o) && o.length <= 20 && o.every((x) => x &&
  text(x.no, /^KT-\d{1,8}$/) && text(x.date, /^\d{4}-\d{2}-\d{2}$/) && text(x.status, /^[A-Za-z ]{1,20}$/) &&
  typeof x.items === "string" && x.items.length <= 600 && Number.isFinite(x.total));

// store: { get(): Promise<object|undefined>, put(object): Promise<void> }
export function createSync(store) {
  let queue = Promise.resolve();
  async function handle(request) {
    const state = (await store.get()) || { version: 0, cart: [], orders: [] };
    if (request.method === "GET") return reply(200, state);
    if (request.method !== "PUT") return reply(405, { message: "Use GET or PUT" });
    const raw = await request.text();
    if (raw.length > MAX_BODY) return reply(413, { message: "Request body is too large" });
    let body;
    try { body = JSON.parse(raw); } catch { return reply(400, { message: "Body is not valid JSON" }); }
    if (!body || (body.cart === undefined && body.orders === undefined)) return reply(422, { message: "Send cart, orders or both" });
    if (body.cart !== undefined && !validCart(body.cart)) return reply(422, { message: "Invalid cart" });
    if (body.orders !== undefined && !validOrders(body.orders)) return reply(422, { message: "Invalid orders" });
    const next = { version: state.version + 1, cart: body.cart ?? state.cart, orders: body.orders ?? state.orders };
    await store.put(next);
    return reply(200, next);
  }
  return function (request) {
    if (request.method === "OPTIONS") return Promise.resolve(new Response(null, { status: 204, headers: CORS }));
    const result = queue.then(() => handle(request));
    queue = result.catch(() => {});
    return result;
  };
}
