// Disposable inbox on the public Guerrilla Mail API. Mail HTML is parsed inertly and never rendered.
Kartly.header();
(function () {
  var $ = Lab.$, API = "https://api.guerrillamail.com/ajax.php", user = "", turn = 0, timer;

  // Reads like a real person, e.g. priya.walker4821. The number keeps two testers from sharing an inbox.
  var FIRST = ("aarav aditi alex amelia ananya arjun ava ben carlos chloe daniel david diya elena emily emma ethan grace hannah isha " +
    "jack james kabir kavya leo liam lucas maria maya meera mia neha nikhil noah olivia priya rahul riya rohan sam sara sofia tara vikram zoe").split(" ");
  var LAST = ("anderson bennett brooks carter clark cooper das davis evans fernandez foster garcia gupta hayes iyer jones kapoor khan kumar lee " +
    "lopez martin mehta miller mitchell morgan nair parker patel rao reddy reed rivera shah sharma singh smith taylor thomas turner verma walker ward wilson wright young").split(" ");
  function randomName() {
    var n = crypto.getRandomValues(new Uint32Array(3));
    return FIRST[n[0] % FIRST.length] + "." + LAST[n[1] % LAST.length] + (1000 + n[2] % 9000);
  }

  function call(params) {
    return fetch(API + "?" + new URLSearchParams(params), { referrerPolicy: "no-referrer", cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error("mail service returned " + r.status);
      return r.json();
    });
  }
  // A fresh session per check, so an expired one can never switch us to another inbox.
  function session() {
    return call({ f: "set_email_user", email_user: user, lang: "en" }).then(function (d) {
      if (!d.sid_token) throw new Error("mail service did not open the inbox");
      return d.sid_token;
    });
  }
  function status(msg, cls) { $("#status").textContent = msg; $("#status").className = "banner " + cls; }
  function plain(s) { return new DOMParser().parseFromString(String(s || ""), "text/html").documentElement.textContent; }
  function address() { return user ? user + "@" + $("#domain").value : "none yet"; }

  function open(name) {
    name = String(name).trim().toLowerCase().split("@")[0];
    if (!/^[a-z0-9._-]{3,40}$/.test(name)) { status("Use 3 to 40 letters, digits, dots, hyphens or underscores.", "warn"); return; }
    user = name; turn++;
    $("#name").value = user;
    $("#address").textContent = address();
    $("#copy").disabled = $("#refresh").disabled = false;
    $("#list").textContent = ""; $("#message").hidden = true;
    history.replaceState(null, "", "#u=" + user);
    refresh();
  }

  function refresh() {
    var mine = ++turn;
    clearTimeout(timer);
    status("Checking for mail...", "info");
    session().then(function (sid) { return call({ f: "get_email_list", offset: 0, sid_token: sid }); }).then(function (d) {
      if (mine !== turn) return;
      var mails = d.list || [];
      $("#list").textContent = "";
      mails.forEach(function (m) {
        var b = document.createElement("button");
        b.type = "button"; b.className = "btn sec"; b.setAttribute("data-testid", "message-row");
        b.textContent = plain(m.mail_subject) + "  (from " + m.mail_from + ", " + m.mail_date + ")";
        b.addEventListener("click", function () { show(m.mail_id); });
        $("#list").appendChild(b);
      });
      status(mails.length + " message(s). Checks again every 10 seconds.", "good");
    }).catch(function (e) {
      if (mine === turn) status("Could not check mail: " + e.message + ". Retrying.", "warn");
    }).then(function () { if (mine === turn) timer = setTimeout(refresh, 10000); });
  }

  function linksIn(html) {
    var doc = new DOMParser().parseFromString(html, "text/html"), found = [];
    function add(u) {
      u = u.replace(/[.,;:!?)\]]+$/, "");
      if (/^https?:\/\//i.test(u) && found.indexOf(u) < 0) found.push(u);
    }
    Array.prototype.forEach.call(doc.querySelectorAll("a[href]"), function (a) { add(a.getAttribute("href")); });
    (doc.body.textContent.match(/https?:\/\/[^\s<>"']+/g) || []).forEach(add);
    return { links: found, text: doc.body.textContent.trim() };
  }

  function show(id) {
    var owner = user;
    session().then(function (sid) { return call({ f: "fetch_email", email_id: id, sid_token: sid }); }).then(function (m) {
      if (owner !== user) return;
      var parsed = linksIn(String(m.mail_body || ""));
      $("#subject").textContent = plain(m.mail_subject);
      $("#from").textContent = "From " + m.mail_from;
      $("#body").textContent = parsed.text;
      $("#links").textContent = "";
      parsed.links.forEach(function (u, i) {
        var li = document.createElement("li"), a = document.createElement("a");
        a.href = u; a.textContent = u; a.target = "_blank"; a.rel = "noopener noreferrer";
        a.setAttribute("data-testid", "mail-link-" + (i + 1));
        li.appendChild(a); $("#links").appendChild(li);
      });
      if (!parsed.links.length) $("#links").textContent = "No links found.";
      $("#message").hidden = false;
    }).catch(function (e) { status("Could not open the message: " + e.message, "warn"); });
  }

  $("#open").addEventListener("submit", function (e) { e.preventDefault(); open($("#name").value); });
  $("#random").addEventListener("click", function () { open(randomName()); });
  $("#domain").addEventListener("change", function () { $("#address").textContent = address(); });
  $("#refresh").addEventListener("click", refresh);
  $("#copy").addEventListener("click", function () {
    navigator.clipboard.writeText(address()).then(function () { Lab.toast("Address copied"); }, function () { Lab.toast("Copy failed, select the address instead"); });
  });
  function fromHash() { var m = /^#u=(.+)$/.exec(location.hash); if (m && m[1] !== user) open(m[1]); }
  window.addEventListener("hashchange", fromHash);
  fromHash();
})();
