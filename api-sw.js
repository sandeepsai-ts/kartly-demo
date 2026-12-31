// Kartly Petstore: a mock REST API that runs in a service worker, because the site is static.
// Only requests under <base>api/v3/ are answered here; everything else goes to the network untouched.
// It works for pages of this site in a browser. Tools such as curl or Postman need the hosted backend (server/).
importScripts("api-core.js");

(function () {
  var BASE = self.location.pathname.replace(/[^/]*$/, "");
  var API = BASE + "api/v3";
  var STORE = "kartly-petstore-v1";
  var KEY = self.location.origin + BASE + "api/__state";

  var storage = {
    load: function (seed) {
      return caches.open(STORE).then(function (c) { return c.match(KEY); })
        .then(function (r) { return r ? r.json() : seed(); });
    },
    save: function (db) {
      return caches.open(STORE).then(function (c) { return c.put(KEY, new Response(JSON.stringify(db))); });
    }
  };

  // One request at a time, so two writes cannot overwrite each other.
  var queue = Promise.resolve();

  self.addEventListener("install", function () { self.skipWaiting(); });
  self.addEventListener("activate", function (e) { e.waitUntil(self.clients.claim()); });
  self.addEventListener("message", function (e) { if (e.data === "claim") self.clients.claim(); });
  self.addEventListener("fetch", function (e) {
    var url = new URL(e.request.url);
    if (url.origin !== self.location.origin || url.pathname.indexOf(API + "/") !== 0) return;
    var result = queue.then(function () { return KartlyApi.handle(e.request, url.pathname.slice(API.length), url, storage); });
    queue = result.catch(function () {});
    e.respondWith(result);
  });
})();
