// Cloudflare Worker entry. One Durable Object holds the shared Petstore data; each sync code gets its own.
import { createApp } from "./app.js";
import { createSync, SYNC_PATH } from "./sync.js";

export class Petstore {
  constructor(state) {
    const store = (key) => ({ get: () => state.storage.get(key), put: (v) => state.storage.put(key, v) });
    this.app = createApp(store("db"));
    this.sync = createSync(store("sync"));
  }
  fetch(request) { return SYNC_PATH.test(new URL(request.url).pathname) ? this.sync(request) : this.app(request); }
}

export default {
  fetch(request, env) {
    const match = SYNC_PATH.exec(new URL(request.url).pathname);
    return env.PETSTORE.get(env.PETSTORE.idFromName(match ? "sync:" + match[1] : "shared")).fetch(request);
  }
};
