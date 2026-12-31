// Kartly Petstore: a mock REST API that runs in a service worker, because the site is static.
// Only requests under <base>api/v3/ are answered here; everything else goes to the network untouched.
// It works for pages of this site in a browser. Tools such as curl or Postman cannot reach it.
(function () {
  var BASE = self.location.pathname.replace(/[^/]*$/, "");
  var API = BASE + "api/v3";
  var STORE = "kartly-petstore-v1";
  var KEY = self.location.origin + BASE + "api/__state";
  var API_KEY = "demo-api-key";
  var STATUSES = ["available", "pending", "sold"];
  var ORDER_STATUSES = ["placed", "approved", "delivered"];

  function seed() {
    function pet(id, name, cat, status, tag) {
      return { id: id, name: name, category: cat, photoUrls: [], tags: [{ id: id, name: tag }], status: status };
    }
    var dogs = { id: 1, name: "Dogs" }, cats = { id: 2, name: "Cats" }, birds = { id: 3, name: "Birds" };
    return {
      pets: [pet(1, "Bruno", dogs, "available", "friendly"), pet(2, "Misty", cats, "available", "indoor"),
        pet(3, "Kiwi", birds, "pending", "talks"), pet(4, "Rocky", dogs, "sold", "trained"),
        pet(5, "Luna", cats, "pending", "indoor"), pet(6, "Max", dogs, "available", "trained")],
      orders: [{ id: 1, petId: 4, quantity: 1, shipDate: "2026-01-15T10:00:00.000Z", status: "delivered", complete: true },
        { id: 2, petId: 3, quantity: 1, shipDate: "2026-02-01T10:00:00.000Z", status: "placed", complete: false }],
      users: [{ id: 1, username: "demo_shopper", firstName: "Demo", lastName: "Shopper", email: "demo_shopper@example.com", password: "Demo-Only-2026", phone: "0000000000", userStatus: 1 }]
    };
  }

  function load() {
    return caches.open(STORE).then(function (c) { return c.match(KEY); })
      .then(function (r) { return r ? r.json() : seed(); });
  }
  function save(db) {
    return caches.open(STORE).then(function (c) { return c.put(KEY, new Response(JSON.stringify(db))); });
  }

  function send(status, body, headers) {
    var h = { "Content-Type": "application/json", "Cache-Control": "no-store" };
    for (var k in headers || {}) h[k] = headers[k];
    return new Response(JSON.stringify(body), { status: status, headers: h });
  }
  function fail(status, message) { return send(status, { code: status, message: message }); }

  function isObject(v) { return v !== null && typeof v === "object" && !Array.isArray(v); }
  function isId(v) { return Number.isSafeInteger(v) && v > 0; }
  function nextId(list) { return list.reduce(function (m, x) { return Math.max(m, x.id || 0); }, 0) + 1; }
  function byId(list, id) { return list.filter(function (x) { return x.id === id; })[0]; }
  function without(list, item) { return list.filter(function (x) { return x !== item; }); }

  function petError(p) {
    if (!isObject(p)) return "Request body must be a JSON object";
    if (p.id !== undefined && !isId(p.id)) return "id must be a positive integer";
    if (typeof p.name !== "string" || !p.name.trim()) return "name is required";
    if (!Array.isArray(p.photoUrls)) return "photoUrls is required and must be an array";
    if (p.status !== undefined && STATUSES.indexOf(p.status) < 0) return "status must be one of " + STATUSES.join(", ");
    return "";
  }
  function userError(u) {
    if (!isObject(u)) return "Each user must be a JSON object";
    if (u.id !== undefined && !isId(u.id)) return "id must be a positive integer";
    if (typeof u.username !== "string" || !u.username.trim()) return "username is required";
    return "";
  }

  function pets(db, method, parts, url, req, body) {
    var q = url.searchParams, i, p;
    if (parts.length === 1) {
      if (method !== "POST" && method !== "PUT") return fail(405, "Method not allowed");
      var err = petError(body);
      if (err) return fail(422, err);
      if (method === "POST") {
        if (body.id === undefined) body.id = nextId(db.pets);
        else if (byId(db.pets, body.id)) return fail(409, "A pet with this id already exists");
        if (!body.status) body.status = "available";
        db.pets.push(body);
        return send(200, body);
      }
      if (body.id === undefined) return fail(400, "id is required to update a pet");
      p = byId(db.pets, body.id);
      if (!p) return fail(404, "Pet not found");
      db.pets[db.pets.indexOf(p)] = body;
      return send(200, body);
    }
    if (parts[1] === "findByStatus" && parts.length === 2) {
      if (method !== "GET") return fail(405, "Method not allowed");
      var status = q.get("status");
      if (STATUSES.indexOf(status) < 0) return fail(400, "Invalid status value");
      return send(200, db.pets.filter(function (x) { return x.status === status; }));
    }
    if (parts[1] === "findByTags" && parts.length === 2) {
      if (method !== "GET") return fail(405, "Method not allowed");
      var tags = q.getAll("tags").join(",").split(",").filter(Boolean);
      if (!tags.length) return fail(400, "Invalid tag value");
      return send(200, db.pets.filter(function (x) { return (x.tags || []).some(function (t) { return t && tags.indexOf(t.name) > -1; }); }));
    }
    if (!/^\d+$/.test(parts[1])) return fail(400, "Invalid ID supplied");
    p = byId(db.pets, Number(parts[1]));
    if (parts.length === 3 && parts[2] === "uploadImage") {
      if (method !== "POST") return fail(405, "Method not allowed");
      if (!p) return fail(404, "Pet not found");
      if (!body) return fail(400, "No file uploaded");
      var name = "uploads/pet-" + p.id + "-" + ((p.photoUrls || []).length + 1);
      p.photoUrls = (p.photoUrls || []).concat(name);
      return send(200, { code: 200, type: "upload", message: "Uploaded " + body + " bytes to " + name + (q.get("additionalMetadata") ? " (" + q.get("additionalMetadata") + ")" : "") });
    }
    if (parts.length !== 2) return fail(404, "Unknown path");
    if (method === "GET") return p ? send(200, p) : fail(404, "Pet not found");
    if (method === "POST") {
      if (!p) return fail(404, "Pet not found");
      var newName = q.get("name"), newStatus = q.get("status");
      if ((newName === null && newStatus === null) || newName === "" || (newStatus !== null && STATUSES.indexOf(newStatus) < 0)) return fail(400, "Invalid input");
      if (newName !== null) p.name = newName;
      if (newStatus !== null) p.status = newStatus;
      return send(200, p);
    }
    if (method === "DELETE") {
      if (req.headers.get("api_key") !== API_KEY) return fail(401, "Missing or wrong api_key header");
      i = db.pets.indexOf(p);
      if (i < 0) return fail(404, "Pet not found");
      db.pets.splice(i, 1);
      return send(200, { code: 200, message: "Pet deleted" });
    }
    return fail(405, "Method not allowed");
  }

  function store(db, method, parts, req, body) {
    if (parts[1] === "inventory" && parts.length === 2) {
      if (method !== "GET") return fail(405, "Method not allowed");
      if (req.headers.get("api_key") !== API_KEY) return fail(401, "Missing or wrong api_key header");
      var counts = { available: 0, pending: 0, sold: 0 };
      db.pets.forEach(function (p) { if (p.status in counts) counts[p.status]++; });
      return send(200, counts);
    }
    if (parts[1] !== "order" || parts.length > 3) return fail(404, "Unknown path");
    if (parts.length === 2) {
      if (method !== "POST") return fail(405, "Method not allowed");
      if (!isObject(body)) return fail(400, "Request body must be a JSON object");
      if (body.id !== undefined && !isId(body.id)) return fail(422, "id must be a positive integer");
      if (!isId(body.petId)) return fail(422, "petId is required and must be a positive integer");
      if (!isId(body.quantity)) return fail(422, "quantity is required and must be a positive integer");
      if (body.status !== undefined && ORDER_STATUSES.indexOf(body.status) < 0) return fail(422, "status must be one of " + ORDER_STATUSES.join(", "));
      if (!byId(db.pets, body.petId)) return fail(404, "Pet not found");
      if (body.id === undefined) body.id = nextId(db.orders);
      else if (byId(db.orders, body.id)) return fail(409, "An order with this id already exists");
      if (!body.status) body.status = "placed";
      if (body.complete === undefined) body.complete = false;
      db.orders.push(body);
      return send(200, body);
    }
    if (!/^\d+$/.test(parts[2])) return fail(400, "Invalid ID supplied");
    var order = byId(db.orders, Number(parts[2]));
    if (method === "GET") return order ? send(200, order) : fail(404, "Order not found");
    if (method === "DELETE") {
      if (!order) return fail(404, "Order not found");
      db.orders = without(db.orders, order);
      return send(200, { code: 200, message: "Order deleted" });
    }
    return fail(405, "Method not allowed");
  }

  function users(db, method, parts, url, body) {
    function find(name) { return db.users.filter(function (u) { return u.username === name; })[0]; }
    function add(list) {
      var seen = {};
      for (var i = 0; i < list.length; i++) {
        var err = userError(list[i]);
        if (err) return fail(422, err);
        if (find(list[i].username) || seen["$" + list[i].username]) return fail(409, "Username already exists: " + list[i].username);
        seen["$" + list[i].username] = true;
      }
      list.forEach(function (u) { if (u.id === undefined) u.id = nextId(db.users); db.users.push(u); });
      return null;
    }
    if (parts.length === 1) {
      if (method !== "POST") return fail(405, "Method not allowed");
      return add([body]) || send(200, body);
    }
    if (parts.length !== 2) return fail(404, "Unknown path");
    var name = decodeURIComponent(parts[1]);
    if (name === "createWithList" && method === "POST") {
      if (!Array.isArray(body) || !body.length) return fail(400, "Request body must be a non-empty array");
      return add(body) || send(200, body);
    }
    if (name === "login" && method === "GET") {
      var u = find(url.searchParams.get("username"));
      if (!u || u.password !== url.searchParams.get("password")) return fail(400, "Invalid username/password supplied");
      return send(200, { code: 200, message: "Logged in user session: " + Date.now() },
        { "X-Rate-Limit": "5000", "X-Expires-After": new Date(Date.now() + 3600000).toUTCString() });
    }
    if (name === "logout" && method === "GET") return send(200, { code: 200, message: "User logged out" });
    var user = find(name);
    if (method === "GET") return user ? send(200, user) : fail(404, "User not found");
    if (method === "PUT") {
      if (!user) return fail(404, "User not found");
      var err = userError(body);
      if (err) return fail(422, err);
      if (body.username !== name && find(body.username)) return fail(409, "Username already exists: " + body.username);
      if (body.id === undefined) body.id = user.id;
      db.users[db.users.indexOf(user)] = body;
      return send(200, body);
    }
    if (method === "DELETE") {
      if (!user) return fail(404, "User not found");
      db.users = without(db.users, user);
      return send(200, { code: 200, message: "User deleted" });
    }
    return fail(405, "Method not allowed");
  }

  function readBody(req, parts) {
    if (req.method !== "POST" && req.method !== "PUT") return Promise.resolve({ value: null });
    if (parts[2] === "uploadImage") return req.arrayBuffer().then(function (b) { return { value: b.byteLength }; });
    return req.text().then(function (t) {
      if (!t) return { value: null };
      try { return { value: JSON.parse(t) }; } catch (e) { return { bad: true }; }
    });
  }

  function handle(req, url) {
    var parts = url.pathname.slice(API.length).split("/").filter(Boolean);
    return readBody(req, parts).then(function (body) {
      // POST /pet/{id} takes its values from the query string, so it has no body to parse.
      if (body.bad) return fail(400, "Malformed JSON in request body");
      return load().then(function (db) {
        var res;
        if (parts[0] === "_reset" && req.method === "POST") { db = seed(); res = send(200, { code: 200, message: "Data reset" }); }
        else if (parts[0] === "pet") res = pets(db, req.method, parts, url, req, body.value);
        else if (parts[0] === "store") res = store(db, req.method, parts, req, body.value);
        else if (parts[0] === "user") res = users(db, req.method, parts, url, body.value);
        else res = fail(404, "Unknown path");
        if (req.method === "GET" || res.status >= 400) return res;
        return save(db).then(function () { return res; });
      });
    }).catch(function (e) { return fail(500, "Mock API error: " + e.message); });
  }

  // One request at a time, so two writes cannot overwrite each other.
  var queue = Promise.resolve();

  self.addEventListener("install", function () { self.skipWaiting(); });
  self.addEventListener("activate", function (e) { e.waitUntil(self.clients.claim()); });
  self.addEventListener("message", function (e) { if (e.data === "claim") self.clients.claim(); });
  self.addEventListener("fetch", function (e) {
    var url = new URL(e.request.url);
    if (url.origin !== self.location.origin || url.pathname.indexOf(API + "/") !== 0) return;
    var result = queue.then(function () { return handle(e.request, url); });
    queue = result.catch(function () {});
    e.respondWith(result);
  });
})();
