// Cloudflare Worker entry. A single Durable Object holds the shared demo data.
import { createApp } from "./app.js";

export class Petstore {
  constructor(state) {
    this.app = createApp({ get: () => state.storage.get("db"), put: (db) => state.storage.put("db", db) });
  }
  fetch(request) { return this.app(request); }
}

export default {
  fetch(request, env) {
    return env.PETSTORE.get(env.PETSTORE.idFromName("shared")).fetch(request);
  }
};
