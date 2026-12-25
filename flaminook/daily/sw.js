// Flaminook Daily's service worker. It keeps a copy of this folder's own files so that the page opens without a
// connection, and does nothing else: its scope is the folder it lies in, /flaminook/daily/, and it answers only requests
// for that folder. Other pages of the site, the forwarder /flaminook/?daily among them, never reach it.
//
// The page always comes from the network first. The copy is used only when the network fails or takes longer than
// three seconds, so nobody stays on an old version while online. tools/build.mjs writes VERSION and FILES; every build
// gets a cache of its own, and the old ones are deleted. To switch the worker off for good, see REPORT.md.
"use strict";
var VERSION = "566a26fbbf";
var PREFIX = "flaminook-daily-";
var CACHE = PREFIX + VERSION;
var FILES = ["fonts/OFL.txt","fonts/body.4c08d7a6e1.woff2","fonts/body_bold.2a61f1250d.woff2","fonts/display.e362cac2fd.woff2","game.812fc51353.js","icon-512.png","icon-maskable.png","icon.png","manifest.webmanifest","style.1e6bfa4a35.css"];
var SCOPE = new URL("./", self.location.href);
var PAGE = SCOPE.href;
var WAIT = 3000;
var KNOWN = {};
FILES.forEach(function (name) { KNOWN[new URL(name, SCOPE).href] = true; });

self.addEventListener("install", function (event) {
  event.waitUntil(caches.open(CACHE).then(function (cache) {
    // Checked with the server, so that the copy is all of this version and none of the last; a file the page has just
    // loaded is answered "not modified" and comes from the browser's cache instead of being downloaded twice.
    return Promise.all([PAGE].concat(Object.keys(KNOWN)).map(function (url) {
      return fetch(new Request(url, { cache: "no-cache" })).then(function (response) {
        if (!response.ok) throw new Error(url + " answered " + response.status);
        return cache.put(url, response);
      });
    }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (event) {
  event.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (key) { return key.indexOf(PREFIX) === 0 && key !== CACHE; }).map(function (key) { return caches.delete(key); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener("fetch", function (event) {
  var request = event.request;
  if (request.method !== "GET") return;
  var url = new URL(request.url);
  if (url.origin !== SCOPE.origin || url.pathname.indexOf(SCOPE.pathname) !== 0) return;
  if (request.mode === "navigate") {
    if (url.pathname === SCOPE.pathname || url.pathname === SCOPE.pathname + "index.html") event.respondWith(page(request));
    return;
  }
  var key = url.origin + url.pathname;
  if (url.search || !KNOWN[key]) return;
  event.respondWith(caches.open(CACHE).then(function (cache) { return cache.match(key); }).then(function (kept) {
    return kept || fetch(request);
  }));
});

/** The page from the network, or the kept copy when the network fails, answers with a server error or is slow. */
function page(request) {
  return new Promise(function (resolve) {
    var done = false;
    function give(response) {
      if (done || !response) return false;
      done = true;
      resolve(response);
      return true;
    }
    var timer = setTimeout(function () { copy().then(give); }, WAIT);
    fetch(request).then(function (response) {
      if (response.status >= 500) {
        return copy().then(function (kept) {
          clearTimeout(timer);
          give(kept || response);
        });
      }
      clearTimeout(timer);
      give(response);
    }, function () {
      clearTimeout(timer);
      return copy().then(function (kept) { give(kept || Response.error()); });
    });
  });
}

function copy() {
  return caches.open(CACHE).then(function (cache) { return cache.match(PAGE); }).then(function (kept) {
    // A navigation must not be answered with a response that was redirected on its way into the cache.
    if (kept && kept.redirected) return kept.blob().then(function (body) { return new Response(body, { status: 200, headers: kept.headers }); });
    return kept;
  }).catch(function () { return undefined; });
}
