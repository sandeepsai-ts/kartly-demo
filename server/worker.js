// Cloudflare Worker entry. One Durable Object holds the shared Petstore data; each sync code gets its own.
import { createApp } from "./app.js";
import { createSync, SYNC_PATH } from "./sync.js";
import { qa, createQaState, stateKey, QA_PREFIX } from "./qa.js";

export class Petstore {
  constructor(state) {
    const store = (key) => ({ get: () => state.storage.get(key), put: (v) => state.storage.put(key, v) });
    this.app = createApp(store("db"));
    this.sync = createSync(store("sync"));
    this.qaState = createQaState(store("qa"));
  }
  fetch(request) {
    const path = new URL(request.url).pathname;
    if (path.startsWith(QA_PREFIX)) return this.qaState(request);
    return SYNC_PATH.test(path) ? this.sync(request) : this.app(request);
  }
}

export default {
  fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path.startsWith(QA_PREFIX)) {
      // Stateless endpoints run here, so a slow reply never holds up anyone else.
      const key = stateKey(path);
      return key ? env.PETSTORE.get(env.PETSTORE.idFromName("qa:" + key)).fetch(request) : qa(request);
    }
    const match = SYNC_PATH.exec(path);
    return env.PETSTORE.get(env.PETSTORE.idFromName(match ? "sync:" + match[1] : "shared")).fetch(request);
  }
};
