(function () {
"use strict";
// config.js
// Mattopolis for the web. All game files share the object M.
var M = {};

M.config = {
  // The one switch. False for CrazyGames and other portals whose rules forbid store links inside a game.
  // True for our own website and itch.io: the end screen then links to the game in the Android store.
  // tools/build.mjs builds build/ with false, and build-own-site/ and build-itch/ with true, each with its own
  // playLink from track.py, so Play Console counts the installs from each place apart.
  ownSite: true,
  playLink: "https://play.google.com/store/apps/details?id=app.nabeelmehar.mattopolis&referrer=utm_source%3Dwebsite%26utm_medium%3Dgame%26utm_campaign%3Dmattopolis",
};

// js/random.js
// Kotlin's kotlin.random.Random (XorWow), bit for bit, so the daily jobs and the noise in the sounds match the Android game.
(function () {
  function KRandom(lo, hi) {
    // Random(seed: Long) is XorWowRandom(seed.toInt(), (seed shr 32).toInt()); Random(seed: Int) is XorWowRandom(seed, seed shr 31).
    var s1 = lo | 0;
    var s2 = hi | 0;
    this.x = s1;
    this.y = s2;
    this.z = 0;
    this.w = 0;
    this.v = ~s1;
    this.addend = (s1 << 10) ^ (s2 >>> 4);
    for (var i = 0; i < 64; i++) this.nextInt();
  }

  KRandom.fromInt = function (seed) {
    return new KRandom(seed | 0, (seed | 0) >> 31);
  };

  // Only for seeds that fit in 53 bits, which is every day number and every seed used here.
  KRandom.fromLong = function (seed) {
    var lo = Number(BigInt.asIntN(32, BigInt(seed)));
    var hi = Number(BigInt.asIntN(32, BigInt(seed) >> 32n));
    return new KRandom(lo, hi);
  };

  KRandom.prototype.nextInt = function () {
    var t = this.x;
    t = t ^ (t >>> 2);
    this.x = this.y;
    this.y = this.z;
    this.z = this.w;
    var v0 = this.v;
    this.w = v0;
    t = (t ^ (t << 1)) ^ v0 ^ (v0 << 4);
    this.v = t | 0;
    this.addend = (this.addend + 362437) | 0;
    return (t + this.addend) | 0;
  };

  KRandom.prototype.nextBits = function (bitCount) {
    return bitCount === 0 ? 0 : this.nextInt() >>> (32 - bitCount);
  };

  // nextInt(from, until) from kotlin.random.Random, for a positive range.
  KRandom.prototype.nextIntRange = function (from, until) {
    var n = (until - from) | 0;
    var r;
    if ((n & -n) === n) {
      r = this.nextBits(31 - Math.clz32(n));
    } else {
      var bits, v;
      do {
        bits = this.nextInt() >>> 1;
        v = bits % n;
      } while (((bits - v + (n - 1)) | 0) < 0);
      r = v;
    }
    return from + r;
  };

  KRandom.prototype.nextFloat = function () {
    return this.nextBits(24) / 16777216;
  };

  // MutableList.shuffle(random) from the Kotlin standard library.
  KRandom.prototype.shuffle = function (list) {
    for (var i = list.length - 1; i >= 1; i--) {
      var j = this.nextIntRange(0, i + 1);
      var keep = list[i];
      list[i] = list[j];
      list[j] = keep;
    }
    return list;
  };

  M.KRandom = KRandom;
})();

// js/rules.js
// The rules of Mattopolis, ported line by line from GameRules.kt. Kotlin works in 32-bit Float, so every
// sum and product goes through Math.fround; tools/check-rules.mjs compares this file with the compiled Kotlin.
(function () {
  var F = Math.fround;
  var F012 = F(1.2);
  var F003 = F(0.03);
  var F016 = F(0.16);
  var F0004 = F(0.004);

  function Floor(x, z, w, d, clean) {
    this.x = F(x);
    this.z = F(z);
    this.w = F(w);
    this.d = F(d);
    this.clean = !!clean;
  }

  Floor.prototype.residents = function () {
    return Math.max(1, Math.round(F(F(this.w * this.d) / 1000)));
  };

  Floor.prototype.copy = function (change) {
    var f = new Floor(this.x, this.z, this.w, this.d, this.clean);
    for (var k in change) f[k] = k === "clean" ? change[k] : F(change[k]);
    return f;
  };

  var BaseFloor = new Floor(0, 0, 100, 100, false);
  var TOWN = "Town build";

  function GameRules() {
    this.phase = "Ready";
    this.floors = [];
    this.town = false;
    this.run = 0;
    this.round = 0;
    this.placed = 0;
    this.cleans = 0;
    this.cuts = 0;
    this.grows = 0;
    this.bullseyes = 0;
    this.offcut = null;
    this.offcutAlongX = true;
    this.offcutSign = 1;
    this.travel = 0;
    this.cooldown = 0;
    this.lastDt = F(1 / 60);
    this.seed = 1;
  }

  var P = GameRules.prototype;

  Object.defineProperty(P, "score", { get: function () { return this.floors.length; } });
  Object.defineProperty(P, "top", { get: function () { return this.floors.length ? this.floors[this.floors.length - 1] : BaseFloor; } });
  Object.defineProperty(P, "alongX", { get: function () { return this.floors.length % 2 === 1; } });
  Object.defineProperty(P, "speed", { get: function () { return F(Math.min(F(173 + F(2 * this.floors.length)), 300)); } });
  // Where the sliding floor is, measured from the top floor along its axis.
  Object.defineProperty(P, "offset", { get: function () { return this.offsetAt(this.travel); } });

  P.offsetAt = function (t) {
    var p = F(F(F(t % 520) + 520) % 520);
    return p <= 260 ? F(p - 130) : F(390 - p);
  };

  P.clear = function () {
    this.floors = [];
    this.town = false;
    this.run = 0;
    this.placed = 0;
    this.cleans = 0;
    this.cuts = 0;
    this.grows = 0;
    this.bullseyes = 0;
    this.offcut = null;
    this.travel = 0;
    this.cooldown = F(0.5);
    this.round++;
  };

  P.start = function (level, seed) {
    this.clear();
    this.seed = seed;
    this.phase = "Playing";
  };

  P.step = function (seconds) {
    if (this.phase !== "Playing") return;
    seconds = F(seconds);
    this.lastDt = seconds;
    this.travel = F(F(this.travel + F(this.speed * seconds)) % 520);
    this.cooldown = Math.max(0, F(this.cooldown - seconds));
  };

  // A move is {type: "tap", x, y} or {type: "press", label}. y carries how long before or after the last step
  // the finger landed, in seconds from 0.5.
  P.play = function (move) {
    if (this.phase !== "Playing") return;
    if (move.type === "press" && move.label === TOWN && this.floors.length === 0) this.town = true;
    if (move.type === "tap" && this.cooldown <= 0) {
      var lag = Math.min(F003, Math.max(-F003, F(F(move.y) - 0.5)));
      this.drop(this.offsetAt(F(this.travel + F(this.speed * lag))));
    }
  };

  P.drop = function (off) {
    var below = this.top;
    var x = this.alongX;
    var size = x ? below.w : below.d;
    var centre = x ? below.x : below.z;
    var over = Math.abs(off);
    var sign = off < 0 ? -1 : 1;
    this.cooldown = F(0.18);
    if (F(size - over) < 0.5) {
      this.offcut = x ? below.copy({ x: F(centre + off) }) : below.copy({ z: F(centre + off) });
      this.offcutAlongX = x;
      this.offcutSign = sign;
      this.run = 0;
      this.phase = "Lost";
      return;
    }
    var clean = over <= 3.5;
    var newSize = size;
    var newCentre = centre;
    if (clean) {
      this.run++;
      this.cleans++;
      var centred = over <= F012;
      if (centred) this.bullseyes++;
      // A long run grows the floor most; a dead-centre drop always wins a little back
      var growth = this.run >= 8 ? 8 : centred ? 4 : 0;
      if (growth > 0 && size < 100) {
        newSize = Math.min(100, F(size + growth));
        this.grows++;
      }
    } else {
      this.run = 0;
      this.cuts++;
      newSize = F(size - over);
      newCentre = F(centre + F(off / 2));
      var at = F(centre + F(F(sign * F(size + over)) / 2));
      this.offcut = x ? below.copy({ x: at, w: over }) : below.copy({ z: at, d: over });
      this.offcutAlongX = x;
      this.offcutSign = sign;
    }
    this.floors.push(x ? new Floor(newCentre, below.z, newSize, below.d, clean) : new Floor(below.x, newCentre, below.w, newSize, clean));
    this.placed++;
    this.travel = 0;
    if (this.town && this.floors.length >= 30) this.phase = "Won";
  };

  // What a good player would tap this moment, or null to wait. Asking changes nothing.
  P.best = function () {
    if (this.phase !== "Playing" || this.cooldown > 0) return null;
    // A good player grows less exact on a very tall tower
    var n = this.floors.length;
    var wobble = F(((((n * 7919 + Math.abs(this.seed % 1000)) * 31) % 201) - 100) / 100);
    var aim = F(F(wobble * Math.max(0, n - 60)) * F016);
    var forward = F(this.travel % 520) <= 260;
    var wait = F(F(aim - this.offset) / (forward ? this.speed : -this.speed));
    var limit = Math.min(F003, Math.max(F0004, F(this.lastDt / 2)));
    return Math.abs(wait) <= limit ? { type: "tap", x: 0.5, y: F(0.5 + wait) } : null;
  };

  // Sets up a moment for a picture: a cover or the start of a film.
  P.arrange = function (list, townBuild, cleanRun, at, done) {
    this.clear();
    for (var i = 0; i < list.length; i++) this.floors.push(list[i]);
    this.town = townBuild;
    this.run = cleanRun;
    this.travel = F(at + 130);
    this.cooldown = 0;
    this.phase = done ? "Won" : "Playing";
  };

  P.save = function () {
    return (this.town ? 1 : 0) + "," + this.run + "," + this.travel + "," + this.seed + "|" + encodeFloors(this.floors);
  };

  P.load = function (text) {
    var head = text.split("|")[0].split(",");
    if (head.length < 4) return;
    this.clear();
    this.town = head[0] === "1";
    this.run = parseInt(head[1], 10) || 0;
    var t = parseFloat(head[2]);
    this.travel = isFinite(t) ? F(t) : 0;
    var s = parseInt(head[3], 10);
    this.seed = isFinite(s) ? s : 1;
    var at = text.indexOf("|");
    this.floors = decodeFloors(at < 0 ? text : text.slice(at + 1));
    this.phase = this.town && this.floors.length >= 30 ? "Won" : "Playing";
  };

  function encodeFloors(floors) {
    return floors.map(function (f) { return f.x + "," + f.z + "," + f.w + "," + f.d + "," + (f.clean ? 1 : 0); }).join(";");
  }

  function decodeFloors(text) {
    var out = [];
    text.split(";").forEach(function (part) {
      var v = part.split(",");
      if (v.length < 5) return;
      var n = [parseFloat(v[0]), parseFloat(v[1]), parseFloat(v[2]), parseFloat(v[3])];
      if (!n.every(isFinite)) return;
      out.push(new Floor(n[0], n[1], n[2], n[3], v[4] === "1"));
    });
    return out;
  }

  M.Floor = Floor;
  M.BaseFloor = BaseFloor;
  M.TOWN = TOWN;
  M.GameRules = GameRules;
  M.encodeFloors = encodeFloors;
  M.decodeFloors = decodeFloors;
})();

// js/book.js
// Everything kept in the browser: best height, stamps, settings, the town and the day's jobs. Ported from Book.kt.
// localStorage can be blocked (private windows, iframes with storage turned off), so every access is guarded and
// the game then keeps its progress in memory for as long as the page is open.
(function () {
  var PREFIX = "mattopolis.";

  function Store() {
    this.memory = {};
    this.works = false;
    try {
      var probe = PREFIX + "probe";
      window.localStorage.setItem(probe, "1");
      window.localStorage.removeItem(probe);
      this.works = true;
    } catch (e) {
      this.works = false;
    }
  }

  Store.prototype.get = function (key) {
    if (this.works) {
      try {
        var v = window.localStorage.getItem(PREFIX + key);
        if (v !== null) return v;
      } catch (e) {}
    }
    return Object.prototype.hasOwnProperty.call(this.memory, key) ? this.memory[key] : null;
  };

  Store.prototype.set = function (key, value) {
    this.memory[key] = String(value);
    if (!this.works) return;
    try {
      window.localStorage.setItem(PREFIX + key, String(value));
    } catch (e) {}
  };

  Store.prototype.remove = function (key) {
    delete this.memory[key];
    if (!this.works) return;
    try {
      window.localStorage.removeItem(PREFIX + key);
    } catch (e) {}
  };

  function Building(material, floors) {
    this.material = material;
    this.floors = floors;
  }
  Building.prototype.residents = function () {
    return this.floors.reduce(function (n, f) { return n + f.residents(); }, 0);
  };
  Building.prototype.cleans = function () {
    return this.floors.filter(function (f) { return f.clean; }).length;
  };
  Building.prototype.encode = function () {
    return this.material + ":" + M.encodeFloors(this.floors);
  };

  function decodeBuilding(text) {
    if (!text) return null;
    var colon = text.indexOf(":");
    var floors = M.decodeFloors(colon < 0 ? "" : text.slice(colon + 1));
    if (!floors.length) return null;
    var material = parseInt(colon < 0 ? text : text.slice(0, colon), 10);
    return new Building(isFinite(material) ? material : 0, floors);
  }

  var JobTypes = ["Place", "Reach", "Clean", "Run", "Build"];

  function Job(type, target) {
    this.type = type;
    this.target = target;
  }
  Job.prototype.title = function () {
    var t = this.target;
    switch (this.type) {
      case "Place": return "Place " + t + " floors";
      case "Reach": return "Reach " + t + " floors in one Tower game";
      case "Clean": return "Land " + t + " clean drops";
      case "Run": return "Make a clean run of " + t;
      default: return "Finish a town building of " + t + " floors";
    }
  };

  // The same three jobs as the Android game on the same date: Kotlin's Random(day), shuffled the same way.
  function jobsFor(day) {
    var random = M.KRandom.fromLong(day);
    random.nextInt();
    return random.shuffle(JobTypes.slice()).slice(0, 3).map(function (type) {
      var target;
      switch (type) {
        case "Place": target = random.nextIntRange(8, 21) * 5; break;
        case "Reach": target = random.nextIntRange(3, 9) * 5; break;
        case "Clean": target = random.nextIntRange(2, 7) * 5; break;
        case "Run": target = random.nextIntRange(3, 9); break;
        default: target = random.nextIntRange(10, 21);
      }
      return new Job(type, target);
    });
  }

  // Year * 1000 + day of the year, in local time, like java.util.Calendar on the phone.
  function today(now) {
    var d = now || new Date();
    var start = new Date(d.getFullYear(), 0, 1);
    var day = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - start) / 86400000) + 1;
    return d.getFullYear() * 1000 + day;
  }

  function Book(store, clock) {
    this.store = store;
    this.clock = clock || function () { return new Date(); };
    var self = this;
    var town = {};
    (this.str("town") || "").split("\n").forEach(function (line) {
      var eq = line.indexOf("=");
      var at = /^-?\d+$/.test(eq < 0 ? line : line.slice(0, eq)) ? parseInt(line.slice(0, eq), 10) : null;
      var building = decodeBuilding(eq < 0 ? "" : line.slice(eq + 1));
      if (at !== null && building) town[at] = building;
    });
    this.town = town;
    this.pending = decodeBuilding(this.str("pending"));
    this.jobs = jobsFor(today(this.clock()));
    this.progress = [0, 0, 0];
    if (this.int("jobDay", 0) === today(this.clock())) {
      var v = (this.str("jobProgress") || "").split(",").map(function (s) { return /^-?\d+$/.test(s) ? parseInt(s, 10) : null; })
        .filter(function (n) { return n !== null; });
      if (v.length === 3) this.progress = v;
    } else {
      self.refresh();
    }
  }

  var B = Book.prototype;

  B.int = function (key, fallback) {
    var v = this.store.get(key);
    var n = v === null ? NaN : parseInt(v, 10);
    return isFinite(n) ? n : fallback;
  };
  B.bool = function (key, fallback) {
    var v = this.store.get(key);
    return v === null ? fallback : v === "1";
  };
  B.str = function (key) {
    return this.store.get(key) || "";
  };

  function intField(name, key, fallback) {
    Object.defineProperty(B, name, {
      get: function () { return this.int(key, fallback); },
      set: function (v) { this.store.set(key, v | 0); },
    });
  }
  function boolField(name, key, fallback) {
    Object.defineProperty(B, name, {
      get: function () { return this.bool(key, fallback); },
      set: function (v) { this.store.set(key, v ? "1" : "0"); },
    });
  }

  intField("best", "towerBest", 0);
  intField("stamps", "stamps", 0);
  intField("material", "material", 0);
  boolField("sound", "sound", true);
  boolField("vibration", "vibration", true);
  boolField("shadow", "shadow", true);
  boolField("hinted", "hinted", false);
  intField("plot", "plot", -1);
  intField("buildMaterial", "buildMaterial", 0);
  boolField("recorded", "recorded", true);

  B.refresh = function () {
    var day = today(this.clock());
    if (this.int("jobDay", 0) === day) return;
    this.store.set("jobDay", day);
    this.jobs = jobsFor(day);
    this.progress = [0, 0, 0];
    this.store.set("jobProgress", "0,0,0");
  };

  // Adds to, or raises, a job's progress and returns the job if that finished it.
  B.count = function (type, amount, add) {
    this.refresh();
    var i = -1;
    for (var k = 0; k < this.jobs.length; k++) if (this.jobs[k].type === type) { i = k; break; }
    if (i < 0) return null;
    var job = this.jobs[i];
    var old = this.progress[i];
    var now = Math.min(add ? old + amount : Math.max(old, amount), job.target);
    if (now === old) return null;
    this.progress = this.progress.slice();
    this.progress[i] = now;
    this.store.set("jobProgress", this.progress.join(","));
    if (now < job.target) return null;
    this.stamps = this.stamps + 1;
    return job;
  };

  Object.defineProperty(B, "districts", {
    get: function () {
      var n = 0;
      for (;;) {
        var full = true;
        for (var i = 0; i < 9; i++) if (!this.town[n * 9 + i]) { full = false; break; }
        if (!full) break;
        n++;
      }
      return n + 1;
    },
  });

  Object.defineProperty(B, "residents", {
    get: function () {
      var self = this;
      return Object.keys(this.town).reduce(function (n, k) { return n + self.town[k].residents(); }, 0);
    },
  });

  B.put = function (at, building) {
    this.town[at] = building;
    var self = this;
    this.store.set("town", Object.keys(this.town).map(function (k) { return k + "=" + self.town[k].encode(); }).join("\n"));
  };

  B.finishBuild = function (floors) {
    if (this.recorded) return;
    this.recorded = true;
    var plot = this.plot;
    if (!floors.length || plot < 0) return;
    var building = new Building(this.buildMaterial, floors.slice());
    if (this.town[plot]) {
      this.pending = building;
      this.store.set("pending", building.encode());
    } else {
      this.put(plot, building);
    }
  };

  B.keep = function (fresh) {
    var building = this.pending;
    if (!building) return;
    if (fresh && this.plot >= 0) this.put(this.plot, building);
    this.pending = null;
    this.store.set("pending", "");
  };

  M.Store = Store;
  M.Book = Book;
  M.Building = Building;
  M.Job = Job;
  M.jobsFor = jobsFor;
  M.today = today;
})();

// js/color.js
// Colours as [r, g, b, a] with r, g, b from 0 to 255 and a from 0 to 1. Compose mixes colours in Oklab,
// so lerp does too; results are cached because the same mixes are asked for every frame.
(function () {
  function argb(n) {
    return [(n >>> 16) & 255, (n >>> 8) & 255, n & 255, ((n >>> 24) & 255) / 255];
  }

  function css(c) {
    if (c.css) return c.css;
    c.css = "rgba(" + Math.round(c[0]) + "," + Math.round(c[1]) + "," + Math.round(c[2]) + "," + Math.round(c[3] * 1000) / 1000 + ")";
    return c.css;
  }

  function withAlpha(c, a) {
    return [c[0], c[1], c[2], Math.max(0, Math.min(1, a))];
  }

  function toLinear(v) {
    v /= 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  }

  function toSrgb(v) {
    v = Math.max(0, Math.min(1, v));
    return 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
  }

  function toOklab(c) {
    var r = toLinear(c[0]), g = toLinear(c[1]), b = toLinear(c[2]);
    var l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    var m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    var s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ];
  }

  function fromOklab(L, A, B, alpha) {
    var l = L + 0.3963377774 * A + 0.2158037573 * B;
    var m = L - 0.1055613458 * A - 0.0638541728 * B;
    var s = L - 0.0894841775 * A - 1.291485548 * B;
    l = l * l * l;
    m = m * m * m;
    s = s * s * s;
    return [
      toSrgb(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
      toSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
      toSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
      alpha,
    ];
  }

  var cache = new Map();

  function lerp(a, b, t) {
    t = Math.max(0, Math.min(1, t));
    var key = css(a) + css(b) + Math.round(t * 1024);
    var hit = cache.get(key);
    if (hit) return hit;
    if (cache.size > 8000) cache.clear();
    var p = a.lab || (a.lab = toOklab(a));
    var q = b.lab || (b.lab = toOklab(b));
    var out = fromOklab(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t, a[3] + (b[3] - a[3]) * t);
    cache.set(key, out);
    return out;
  }

  M.color = { argb: argb, css: css, lerp: lerp, withAlpha: withAlpha };
  M.Palette = {
    background: argb(0xff22324a),
    surface: argb(0xff18253a),
    ink: argb(0xffffffff),
    muted: argb(0xffc3cfe0),
    accent: argb(0xffffc83d),
    accent2: argb(0xffff9478),
    onAccent: argb(0xff1e2420),
    white: argb(0xffffffff),
  };
})();

// js/painter.js
// The isometric painter from Blocks.kt: x runs to the lower right, z to the lower left, height goes up.
// Coordinates are in CSS pixels; `scale` turns game units into pixels.
(function () {
  var C = M.color;
  var hex = C.argb;
  var lerp = C.lerp;
  var css = C.css;

  var Materials = [
    { name: "Painted Card", stamps: 0, bands: [0xffff9478, 0xfff2c063, 0xffede3cc, 0xff8ec6c0, 0xff9da9d8, 0xffe58ba4].map(hex) },
    { name: "Brick", stamps: 3, bands: [0xffc8664a, 0xffb4503f, 0xffd38b5d, 0xff9c5a55, 0xffd9a273].map(hex) },
    { name: "Balsa", stamps: 8, bands: [0xffe8cb98, 0xffd6ae74, 0xfff1dcb2, 0xffc3955f].map(hex) },
    { name: "Glazed Tile", stamps: 15, bands: [0xff3fa7a0, 0xff4a86c5, 0xff7d6fb8, 0xffd7e5df, 0xff5db985].map(hex) },
    { name: "Copper", stamps: 24, bands: [0xffcb7a49, 0xffb8925a, 0xff7fae93, 0xff5e9d97, 0xffa9603f].map(hex) },
    { name: "Night Shift", stamps: 35, bands: [0xff3a4566, 0xff4a3d66, 0xff2f5266, 0xff55586a].map(hex) },
  ];

  var Dark = hex(0xff1e2420);
  var Cream = hex(0xfffff6e0);
  var Lit = hex(0xffffe27a);
  var Glass = hex(0xff2e4a55);
  var Leaf = hex(0xff5e9b4c);
  var Soil = hex(0xff6e5138);
  var White = hex(0xffffffff);
  var Tile = hex(0xffb8503e);
  var Path = hex(0xffd9c7a0);

  function clampMaterial(m) {
    return Math.max(0, Math.min(Materials.length - 1, m | 0));
  }

  function bandColor(material, index) {
    var n = material.bands.length;
    var band = Math.floor(index / 10) % n;
    var t = (index % 10) / 10;
    return lerp(material.bands[band], material.bands[(band + 1) % n], t * t * (3 - 2 * t));
  }

  function Painter(ctx) {
    this.ctx = ctx;
    this.scale = 1;
    this.originX = 0;
    this.originY = 0;
    // Android draws the landing outline with 14 by 10 pixel dashes on a phone of about 2.75 pixels per dp.
    this.dashUnit = 1 / 2.75;
  }

  var P = Painter.prototype;

  P.at = function (x, y, z) {
    return [this.originX + (x - z) * 0.866 * this.scale, this.originY + ((x + z) * 0.5 - y) * this.scale];
  };

  P.quad = function (a, b, c, d, color, stroke) {
    var g = this.ctx;
    g.beginPath();
    g.moveTo(a[0], a[1]);
    g.lineTo(b[0], b[1]);
    g.lineTo(c[0], c[1]);
    g.lineTo(d[0], d[1]);
    g.closePath();
    if (stroke) {
      g.strokeStyle = css(color);
      g.lineWidth = stroke.width;
      g.lineCap = "butt";
      g.lineJoin = "miter";
      g.setLineDash(stroke.dash || []);
      g.stroke();
      if (stroke.dash) g.setLineDash([]);
    } else {
      g.fillStyle = css(color);
      g.fill();
    }
  };

  P.line = function (color, a, b, width) {
    var g = this.ctx;
    g.beginPath();
    g.moveTo(a[0], a[1]);
    g.lineTo(b[0], b[1]);
    g.strokeStyle = css(color);
    g.lineWidth = width;
    g.lineCap = "butt";
    g.stroke();
  };

  P.circle = function (color, r, c) {
    var g = this.ctx;
    g.beginPath();
    g.arc(c[0], c[1], Math.max(0, r), 0, Math.PI * 2);
    g.fillStyle = css(color);
    g.fill();
  };

  P.flat = function (x, z, w, d, y, color, stroke) {
    this.quad(
      this.at(x - w / 2, y, z - d / 2), this.at(x + w / 2, y, z - d / 2),
      this.at(x + w / 2, y, z + d / 2), this.at(x - w / 2, y, z + d / 2), color, stroke
    );
  };

  P.dashed = function (x, z, w, d, y, color, width, density) {
    var k = (density || 2.75) * this.dashUnit;
    this.flat(x, z, w, d, y, color, { width: width, dash: [14 * k, 10 * k] });
  };

  P.prism = function (x, z, w, d, y, h, color) {
    var left = this.at(x - w / 2, y, z + d / 2);
    var front = this.at(x + w / 2, y, z + d / 2);
    var right = this.at(x + w / 2, y, z - d / 2);
    var up = -h * this.scale;
    var leftUp = [left[0], left[1] + up];
    var frontUp = [front[0], front[1] + up];
    var rightUp = [right[0], right[1] + up];
    this.quad(left, front, frontUp, leftUp, lerp(color, Dark, 0.14));
    this.quad(front, right, rightUp, frontUp, lerp(color, Dark, 0.32));
    this.flat(x, z, w, d, y + h, lerp(color, White, 0.16));
    var edge = lerp(color, White, 0.55);
    var line = Math.max(1, this.scale * 0.9);
    this.line(edge, leftUp, frontUp, line);
    this.line(edge, frontUp, rightUp, line);
    this.line(edge, front, frontUp, line * 0.7);
  };

  P.floor = function (f, y, h, material, index) {
    var m = Materials[clampMaterial(material)];
    var color = bandColor(m, index);
    this.prism(f.x, f.z, f.w, f.d, y, h, color);
    var front = this.at(f.x + f.w / 2, y, f.z + f.d / 2);
    this.face(this.at(f.x - f.w / 2, y, f.z + f.d / 2), front, f.w, h, material, lerp(color, Dark, 0.14), f.clean, index);
    this.face(front, this.at(f.x + f.w / 2, y, f.z - f.d / 2), f.d, h, material, lerp(color, Dark, 0.32), f.clean, index);
  };

  P.on = function (a, b, u, v, h) {
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - v * h * this.scale];
  };

  P.patch = function (a, b, h, u0, u1, v0, v1, color) {
    this.quad(this.on(a, b, u0, v0, h), this.on(a, b, u1, v0, h), this.on(a, b, u1, v1, h), this.on(a, b, u0, v1, h), color);
  };

  P.face = function (a, b, length, h, material, color, lit, index) {
    var self = this;
    var seam = lerp(color, Dark, 0.28);
    var pale = lerp(color, White, 0.3);
    var thin = Math.max(0.7, this.scale * 0.6);
    function across(v, c) {
      self.line(c, self.on(a, b, 0, v, h), self.on(a, b, 1, v, h), thin);
    }
    function upright(u, v0, v1, c) {
      self.line(c, self.on(a, b, u, v0, h), self.on(a, b, u, v1, h), thin);
    }
    var u;
    switch (material) {
      case 0:
        across(0.86, pale);
        break;
      case 1:
        for (var row = 0; row <= 3; row++) {
          across(row / 4, pale);
          u = row % 2 === 0 ? 6 : 12;
          while (u < length) {
            upright(u / length, row / 4, (row + 1) / 4, pale);
            u += 13;
          }
        }
        break;
      case 2:
        across(0.14, seam);
        this.line(seam, this.on(a, b, 0.05, 0.82, h), this.on(a, b, 0.6, 0.9, h), thin);
        this.line(seam, this.on(a, b, 0.4, 0.08, h), this.on(a, b, 0.95, 0.2, h), thin);
        break;
      case 3:
        across(0.12, pale);
        across(0.9, pale);
        u = 9;
        while (u < length) {
          upright(u / length, 0, 1, seam);
          u += 9;
        }
        break;
      case 4:
        u = 3;
        while (u < length) {
          upright(u / length, 0, 1, seam);
          this.circle(pale, thin, this.on(a, b, u / length, 0.9, h));
          u += 16;
        }
        break;
      default:
        across(0.92, pale);
        across(0.08, seam);
    }
    var spacing = material === 2 ? 30 : material === 3 ? 16 : material === 5 ? 25 : 22;
    var width = material === 2 ? 18 : material === 3 ? 6 : material === 5 ? 15 : 10;
    var count = Math.max(Math.trunc(length / spacing), length > width + 3 ? 1 : 0);
    var glass = lit ? Lit : Glass;
    var frame = lerp(color, Dark, 0.45);
    for (var i = 0; i < count; i++) {
      var mid = (i + 0.5) / count;
      var half = width / 2 / length;
      var u0 = mid - half;
      var u1 = mid + half;
      if (material === 1) {
        this.patch(a, b, h, u0, u1, 0.2, 0.64, glass);
        this.quad(this.on(a, b, u0, 0.64, h), this.on(a, b, mid - half / 2, 0.8, h), this.on(a, b, mid + half / 2, 0.8, h), this.on(a, b, u1, 0.64, h), glass);
        this.patch(a, b, h, u0 - half * 0.2, u1 + half * 0.2, 0.14, 0.21, Cream);
      } else if (material === 4) {
        var c = this.on(a, b, mid, 0.5, h);
        this.circle(frame, 5.6 * this.scale, c);
        this.circle(glass, 4.1 * this.scale, c);
      } else if (material === 5) {
        this.patch(a, b, h, u0, mid - half * 0.15, 0.24, 0.76, glass);
        this.patch(a, b, h, mid + half * 0.15, u1, 0.24, 0.76, glass);
      } else {
        var low = material === 3 ? 0.14 : 0.24;
        var high = material === 3 ? 0.86 : 0.74;
        this.patch(a, b, h, u0 - half * 0.18, u1 + half * 0.18, low - 0.07, high + 0.07, frame);
        this.patch(a, b, h, u0, u1, low, high, glass);
        upright(mid, low, high, frame);
      }
    }
    if (index % 2 === 0) across(0.02, seam);
  };

  // Flat under 5 clean drops, gabled from 5, a roof garden from 12.
  P.roof = function (f, y, material, index, cleans) {
    var color = bandColor(Materials[clampMaterial(material)], index);
    if (cleans < 5) {
      this.prism(f.x, f.z, f.w + 4, f.d + 4, y, 4, lerp(color, Cream, 0.4));
      this.prism(f.x - f.w * 0.15, f.z - f.d * 0.15, f.w * 0.3, f.d * 0.3, y + 4, 8, lerp(color, Dark, 0.2));
    } else if (cleans < 12) {
      var w = f.w / 2 + 3;
      var d = f.d / 2 + 3;
      var rise = 14 + Math.min(f.w, f.d) * 0.2;
      var back = this.at(f.x - w, y, f.z - d);
      var left = this.at(f.x - w, y, f.z + d);
      var front = this.at(f.x + w, y, f.z + d);
      var right = this.at(f.x + w, y, f.z - d);
      var ridgeA = this.at(f.x - w, y + rise, f.z);
      var ridgeB = this.at(f.x + w, y + rise, f.z);
      this.quad(back, right, ridgeB, ridgeA, lerp(Tile, Dark, 0.3));
      this.quad(left, front, ridgeB, ridgeA, Tile);
      this.quad(front, right, ridgeB, ridgeB, lerp(color, Dark, 0.25));
      this.line(Cream, ridgeA, ridgeB, 2 * this.scale);
      this.line(Cream, front, ridgeB, this.scale);
      this.line(Cream, right, ridgeB, this.scale);
    } else {
      this.prism(f.x, f.z, f.w + 4, f.d + 4, y, 5, Cream);
      this.flat(f.x, f.z, f.w * 0.86, f.d * 0.86, y + 5, Leaf);
      this.flat(f.x, f.z, f.w * 0.2, f.d * 0.86, y + 5, Path);
      for (var i = 0; i <= 3; i++) {
        var bx = f.x + f.w * (i < 2 ? -0.28 : 0.28);
        var bz = f.z + f.d * (i % 2 === 0 ? -0.24 : 0.24);
        this.prism(bx, bz, f.w * 0.07, f.d * 0.07, y + 5, 9, Soil);
        var c = this.at(bx, y + 19, bz);
        var r = (4 + Math.min(f.w, f.d) * 0.07) * this.scale;
        this.circle(lerp(Leaf, Dark, 0.25), r, c);
        this.circle(lerp(Leaf, White, 0.18), r * 0.65, [c[0] - r * 0.2, c[1] - r * 0.25]);
      }
    }
  };

  M.Materials = Materials;
  M.Painter = Painter;
  M.bandColor = bandColor;
})();

// js/sky.js
// The paper-cut sky from Sky.kt: it drifts by itself and changes with the height of the tower.
// Lengths written in dp on Android use `dp` here, which is the page's unit in CSS pixels.
(function () {
  var C = M.color;
  var hex = C.argb;
  var lerp = C.lerp;
  var css = C.css;
  var alpha = C.withAlpha;
  var F = Math.fround;
  var Pal = M.Palette;

  var ZONE = 12;
  // Day, sunset, dusk, night, space, northern lights, plum; the last four repeat for ever.
  var Skies = [0xff3187a8, 0xffc4605f, 0xff6a4a93, 0xff252c63, 0xff17163a, 0xff0f4a55, 0xff4a2458].map(hex);
  var Tints = [0xffbde3dc, 0xffffc98a, 0xfff08fa0, 0xff6f7fd0, 0xff8d5fc4, 0xff4fd0a8, 0xfff0829a].map(hex);
  var Shade = hex(0xff10182a);
  var White = hex(0xffffffff);
  var PlaneShade = hex(0xffc9d3e2);
  var Basket = hex(0xff8a5a3a);

  function zoneColor(colors, floors) {
    var zone = Math.trunc(floors / ZONE);
    function at(i) { return colors[i < 7 ? i : 3 + ((i - 3) % 4)]; }
    return lerp(at(zone), at(zone + 1), floors / ZONE - zone);
  }

  function wrap(value, length) {
    return value - Math.floor(value / length) * length;
  }

  // Kotlin works this out in 32-bit floats; doing the same keeps the same stars, windows and clouds.
  function chance(i, salt) {
    var v = F(F(Math.sin(F(F(i * F(12.9898)) + F(salt * F(78.233))))) * F(437.585));
    return F(v - F(Math.floor(v) * 1));
  }

  function Sky(ctx) {
    this.g = ctx;
  }

  var S = Sky.prototype;

  S.circle = function (color, r, x, y) {
    var g = this.g;
    g.beginPath();
    g.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
    g.fillStyle = css(color);
    g.fill();
  };

  S.rect = function (color, x, y, w, h) {
    this.g.fillStyle = css(color);
    this.g.fillRect(x, y, w, h);
  };

  S.line = function (color, x0, y0, x1, y1, width) {
    var g = this.g;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.strokeStyle = css(color);
    g.lineWidth = width;
    g.lineCap = "butt";
    g.stroke();
  };

  // [heat] is the clean run from 0 to 1, [pulse] a beat that fades from 1 to 0.
  S.draw = function (w, h, dp, time, spin, floors, ground, heat, pulse) {
    this.w = w;
    this.h = h;
    this.dp = dp;
    var base = zoneColor(Skies, floors);
    var tint = zoneColor(Tints, floors);
    var mx = w / 2;
    var my = h * 0.42;
    var dark = Math.max(0, Math.min(1, (floors - 18) / 16));

    this.rect(base, 0, 0, w, h);
    for (var k = 1; k <= 4; k++) {
      var radius = h * (0.68 - k * 0.125) + Math.sin(time * 0.8 + k * 0.9) * 7 * dp + pulse * k * 9 * dp;
      this.circle(lerp(base, Shade, 0.16), radius, mx, my + 5 * dp);
      this.circle(lerp(base, tint, 0.09 * k), radius, mx, my);
    }
    this.rays(mx, my, h, spin, alpha(tint, 0.07 + 0.13 * heat + 0.06 * pulse));
    if (dark > 0) this.stars(time, floors, dark);
    if (floors > 28) this.planet(w * 0.85, (((floors - 28) % 50) * 24 - 80) * dp, tint, base);
    this.skyline(time, ground, base, tint, 0.76, 9, 50, 0.22, 3);
    this.balloon(w * 0.14 + Math.sin(time * 0.35) * 10 * dp, h * 0.36 + Math.sin(time * 0.9) * 9 * dp + ground * 20 * dp);
    for (var i = 0; i < 7; i++) {
      var depth = 0.45 + 0.55 * chance(i, 1);
      var x = wrap(chance(i, 2) * w * 1.6 + time * depth * 15 * dp, w * 1.6) - w * 0.3;
      var y = wrap((i / 7) * h * 1.3 + floors * depth * 26 * dp, h * 1.3) - h * 0.15;
      this.cloud(x, y, depth * 34 * dp, base, tint, depth * (1 - 0.55 * dark));
    }
    this.skyline(time, ground, base, tint, 0.86, 15, 64, 0.42, 7);
    this.plane(time, 0, 46, 0.27);
    this.plane(time, 1, 33, 0.62);
  };

  S.rays = function (x, y, reach, spin, color) {
    var g = this.g;
    g.beginPath();
    for (var i = 0; i < 12; i++) {
      var a = ((spin + i * 30) * Math.PI) / 180;
      var b = a + 0.24;
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a) * reach, y + Math.sin(a) * reach);
      g.lineTo(x + Math.cos(b) * reach, y + Math.sin(b) * reach);
      g.closePath();
    }
    g.fillStyle = css(color);
    g.fill();
  };

  S.stars = function (time, floors, amount) {
    var g = this.g;
    var dp = this.dp;
    for (var i = 0; i < 44; i++) {
      var x = chance(i, 3) * this.w;
      var y = wrap(chance(i, 4) * this.h + floors * 7 * dp, this.h);
      var glint = 0.55 + 0.45 * Math.sin(time * (1.2 + chance(i, 5) * 2) + i);
      var color = alpha(i % 5 === 0 ? Pal.accent : White, amount * glint);
      var r = (1.2 + chance(i, 6) * 1.6) * dp;
      if (i % 4 === 0) {
        var long = r * 3;
        g.beginPath();
        g.moveTo(x, y - long);
        g.lineTo(x + r * 0.7, y - r * 0.7);
        g.lineTo(x + long, y);
        g.lineTo(x + r * 0.7, y + r * 0.7);
        g.lineTo(x, y + long);
        g.lineTo(x - r * 0.7, y + r * 0.7);
        g.lineTo(x - long, y);
        g.lineTo(x - r * 0.7, y - r * 0.7);
        g.closePath();
        g.fillStyle = css(color);
        g.fill();
      } else {
        this.circle(color, r, x, y);
      }
    }
    var beat = time + 3;
    var t = (beat % 6) / 0.9;
    if (t < 1) {
      var n = Math.trunc(beat / 6);
      var fx = this.w * chance(n, 7);
      var fy = this.h * 0.4 * chance(n, 8);
      var hx = fx + t * 220 * dp;
      var hy = fy + t * 110 * dp;
      this.line(alpha(White, amount * (1 - t)), hx - 56 * dp, hy - 28 * dp, hx, hy, 2.5 * dp);
    }
  };

  S.planet = function (x, y, tint, base) {
    var g = this.g;
    var r = 30 * this.dp;
    this.circle(lerp(base, Shade, 0.4), r, x, y + 4 * this.dp);
    this.circle(lerp(tint, Pal.accent2, 0.5), r, x, y);
    this.circle(lerp(tint, Shade, 0.25), r * 0.24, x - r * 0.35, y - r * 0.3);
    this.circle(lerp(tint, Shade, 0.25), r * 0.15, x + r * 0.3, y - r * 0.5);
    g.save();
    g.translate(x, y);
    g.rotate((-18 * Math.PI) / 180);
    g.beginPath();
    g.ellipse(0, 0, r * 1.6, r * 0.4, 0, (-20 * Math.PI) / 180, (200 * Math.PI) / 180);
    g.strokeStyle = css(Pal.accent);
    g.lineWidth = 4 * this.dp;
    g.lineCap = "butt";
    g.stroke();
    g.restore();
  };

  S.skyline = function (time, ground, base, tint, level, fall, width, depth, pace) {
    var dp = this.dp;
    var horizon = this.h * level + ground * fall * dp;
    if (horizon - 110 * dp > this.h) return;
    var wide = width * dp;
    var moved = (time * pace * dp) / wide;
    var first = Math.floor(moved);
    var color = lerp(lerp(base, tint, 0.2), Shade, depth);
    var lit = alpha(Pal.accent, 0.25 + depth * 0.8);
    var salt = width | 0;
    var last = Math.trunc(this.w / wide) + 1;
    for (var i = 0; i <= last; i++) {
      var id = first + i;
      var x = (id - moved) * wide;
      var top = horizon - chance(id, salt) * 95 * dp;
      this.rect(color, x, top, wide + 1, Math.max(0, this.h - top));
      if (id % 3 === 0) this.rect(color, x + wide * 0.35, top - 14 * dp, wide * 0.3, 15 * dp);
      for (var row = 0; row < 7; row++) {
        for (var column = 0; column < 3; column++) {
          var window = id * 31 + row * 7 + column;
          if (chance(window, salt + 1 + Math.trunc(F(F(time * 0.25) + chance(window, 9)))) < 0.5) continue;
          this.rect(lit, x + wide * (0.18 + column * 0.25), top + (10 + row * 17) * dp, wide * 0.13, 8 * dp);
        }
      }
    }
  };

  S.cloud = function (x, y, r, base, tint, light) {
    this.puff(x, y + 5 * this.dp, r, lerp(base, Shade, 0.22));
    this.puff(x, y, r, lerp(lerp(base, tint, 0.4), White, light * 0.65));
  };

  S.puff = function (x, y, r, color) {
    var g = this.g;
    var rx = x - r * 1.9;
    var ry = y - r * 0.1;
    var rw = r * 3.8;
    var rh = r * 0.8;
    var c = Math.min(r * 0.4, rw / 2, rh / 2);
    g.beginPath();
    g.moveTo(rx + c, ry);
    g.arcTo(rx + rw, ry, rx + rw, ry + rh, c);
    g.arcTo(rx + rw, ry + rh, rx, ry + rh, c);
    g.arcTo(rx, ry + rh, rx, ry, c);
    g.arcTo(rx, ry, rx + rw, ry, c);
    g.closePath();
    g.fillStyle = css(color);
    g.fill();
    this.circle(color, r * 0.65, x - r * 0.8, y);
    this.circle(color, r * 0.9, x + r * 0.1, y - r * 0.25);
    this.circle(color, r * 0.55, x + r * 1.05, y + r * 0.1);
  };

  S.balloon = function (x, y) {
    var g = this.g;
    var dp = this.dp;
    var r = 21 * dp;
    if (y - r > this.h) return;
    var basket = y + r * 1.75;
    this.line(Pal.ink, x - r * 0.7, y + r * 0.6, x - r * 0.25, basket, dp);
    this.line(Pal.ink, x + r * 0.7, y + r * 0.6, x + r * 0.25, basket, dp);
    this.circle(Pal.accent2, r, x, y);
    g.beginPath();
    g.ellipse(x, y, r * 0.62, r, 0, 0, Math.PI * 2);
    g.fillStyle = css(Pal.accent);
    g.fill();
    g.beginPath();
    g.ellipse(x, y, r * 0.24, r, 0, 0, Math.PI * 2);
    g.fillStyle = css(Pal.accent2);
    g.fill();
    this.rect(Basket, x - r * 0.3, basket, r * 0.6, r * 0.42);
  };

  S.plane = function (time, index, pace, level) {
    var g = this.g;
    var dp = this.dp;
    var span = this.w + 260 * dp;
    var go = wrap(time * pace * dp + (0.2 + index * 0.62) * span, span) - 130 * dp;
    var right = index === 0;
    var x = right ? go : this.w - go;
    var y = this.h * level + Math.sin(time * 1.5 + index * 2) * 15 * dp;
    var s = (right ? 15 : -12) * dp;
    var u = 13 * dp;
    g.beginPath();
    g.moveTo(x + s, y);
    g.lineTo(x - s, y - u * 0.75);
    g.lineTo(x - s * 0.55, y);
    g.closePath();
    g.fillStyle = css(White);
    g.fill();
    g.beginPath();
    g.moveTo(x + s, y);
    g.lineTo(x - s * 0.55, y);
    g.lineTo(x - s * 0.75, y + u * 0.5);
    g.closePath();
    g.fillStyle = css(PlaneShade);
    g.fill();
  };

  M.Sky = Sky;
})();

// js/particles.js
// Small bursts of paper from Particles.kt. Units are CSS pixels and seconds.
(function () {
  var css = M.color.css;
  var alpha = M.color.withAlpha;

  function Particles(limit) {
    this.limit = limit || 240;
    this.bits = [];
    this.chance = Math.random;
  }

  var P = Particles.prototype;

  P.burst = function (x, y, color, count, speed, size, seconds, square) {
    var n = Math.min(count, this.limit - this.bits.length);
    for (var i = 0; i < n; i++) {
      var angle = this.chance() * 2 * Math.PI;
      var pace = speed * (0.35 + 0.65 * this.chance());
      var span = seconds * (0.6 + 0.4 * this.chance());
      this.bits.push({
        x: x, y: y, vx: Math.cos(angle) * pace, vy: Math.sin(angle) * pace,
        life: span, span: span, size: size * (0.5 + 0.5 * this.chance()), color: color,
        turn: this.chance() * 360, spin: this.chance() * 720 - 360, square: square,
      });
    }
  };

  P.step = function (dt, gravity) {
    var kept = [];
    for (var i = 0; i < this.bits.length; i++) {
      var b = this.bits[i];
      b.life -= dt;
      if (b.life <= 0) continue;
      b.vy += gravity * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.turn += b.spin * dt;
      kept.push(b);
    }
    this.bits = kept;
  };

  P.clear = function () {
    this.bits = [];
  };

  P.draw = function (g) {
    for (var i = 0; i < this.bits.length; i++) {
      var b = this.bits[i];
      var t = Math.max(0, Math.min(1, b.life / b.span));
      var s = b.size * (0.4 + 0.6 * t);
      g.fillStyle = css(alpha(b.color, b.color[3] * t));
      if (b.square) {
        g.save();
        g.translate(b.x, b.y);
        g.rotate((b.turn * Math.PI) / 180);
        g.fillRect(-s / 2, -s / 2, s, s);
        g.restore();
      } else {
        g.beginPath();
        g.arc(b.x, b.y, s / 2, 0, Math.PI * 2);
        g.fill();
      }
    }
  };

  M.Particles = Particles;
})();

// js/sound.js
// The game's five sounds, synthesised exactly as kit/Sound.kt does, so the web build ships no audio files.
// The AudioContext is made on the first press or key, because browsers only allow sound after the player acts.
(function () {
  var RATE = 44100;
  var Sine = 0, Triangle = 1, Square = 2, Saw = 3, Noise = 4, Pluck = 5, Bell = 6;

  function midi(n) {
    return 440 * Math.pow(2, (n - 69) / 12);
  }

  function tone(hz, ms, wave, o) {
    o = o || {};
    return { hz: hz, ms: ms, wave: wave, to: o.to === undefined ? hz : o.to, gain: o.gain === undefined ? 0.5 : o.gain, at: o.at || 0, decay: o.decay === undefined ? 4 : o.decay };
  }

  var recipes = {
    wood: [tone(523, 110, Pluck, { gain: 0.6 }), tone(1600, 25, Noise, { gain: 0.25, decay: 8 })],
    chime: [tone(midi(84), 320, Bell, { gain: 0.4 }), tone(midi(91), 360, Bell, { gain: 0.35, at: 90 })],
    snip: [tone(3200, 35, Noise, { gain: 0.4, decay: 9 }), tone(2400, 45, Noise, { gain: 0.45, at: 55, decay: 9 }), tone(900, 60, Triangle, { to: 300, gain: 0.2, at: 55 })],
    thud: [tone(110, 260, Sine, { to: 45, gain: 0.8 }), tone(200, 80, Noise, { gain: 0.3 })],
    stamp: [tone(180, 90, Triangle, { gain: 0.6 }), tone(midi(79), 220, Bell, { gain: 0.3, at: 80 })],
  };

  function render(tones) {
    var length = 0;
    tones.forEach(function (t) { length = Math.max(length, t.at + t.ms); });
    var mix = new Float32Array(Math.floor((RATE * length) / 1000) + 1);
    tones.forEach(function (t) {
      var start = Math.floor((RATE * t.at) / 1000);
      var count = Math.floor((RATE * t.ms) / 1000);
      var noise = M.KRandom.fromInt(7);
      var phase = 0;
      var held = 0;
      for (var i = 0; i < count; i++) {
        var index = start + i;
        if (index >= mix.length) break;
        var k = i / count;
        var hz = t.hz + (t.to - t.hz) * k;
        phase += hz / RATE;
        var p = phase - Math.floor(phase);
        var s = Math.sin(2 * Math.PI * phase);
        var raw;
        switch (t.wave) {
          case Sine: raw = s; break;
          case Triangle: raw = 4 * Math.abs(p - 0.5) - 1; break;
          case Square: raw = p < 0.5 ? 0.6 : -0.6; break;
          case Saw: raw = (2 * p - 1) * 0.6; break;
          case Noise:
            held += (noise.nextFloat() * 2 - 1 - held) * Math.max(0.02, Math.min(1, hz / 9000));
            raw = held;
            break;
          case Pluck:
            raw = (s + 0.45 * Math.sin(4 * Math.PI * phase) * (1 - k) + 0.2 * Math.sin(6 * Math.PI * phase) * (1 - k) * (1 - k)) * 0.65;
            break;
          default:
            raw = (s + 0.5 * Math.sin(2 * Math.PI * phase * 2.76) * (1 - k)) * 0.6;
        }
        var attack = Math.min(1, i / (RATE * 0.004));
        var tail = Math.min(1, (count - i) / (RATE * 0.012));
        mix[index] += raw * t.gain * attack * tail * Math.exp(-t.decay * k);
      }
    });
    for (var j = 0; j < mix.length; j++) mix[j] = (Math.trunc(Math.max(-1, Math.min(1, mix[j])) * 32000)) / 32768;
    return mix;
  }

  function Sounds() {
    this.ctx = null;
    this.buffers = {};
    this.muted = false;
    this.hidden = false;
    this.heard = null;
  }

  var S = Sounds.prototype;

  // Called from a press or key handler: browsers allow audio to start only inside one.
  S.wake = function () {
    if (!this.ctx) {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      try {
        this.ctx = new Ctx();
      } catch (e) {
        this.ctx = null;
        return;
      }
      for (var name in recipes) {
        var data = render(recipes[name]);
        var buffer = this.ctx.createBuffer(1, data.length, RATE);
        buffer.getChannelData(0).set(data);
        this.buffers[name] = buffer;
      }
    }
    if (this.ctx.state === "suspended" && !this.hidden) this.ctx.resume().catch(function () {});
  };

  S.setHidden = function (hidden) {
    this.hidden = hidden;
    if (!this.ctx) return;
    if (hidden) this.ctx.suspend().catch(function () {});
    else this.ctx.resume().catch(function () {});
  };

  S.play = function (name, rate, volume) {
    rate = Math.max(0.5, Math.min(2, rate === undefined ? 1 : rate));
    volume = volume === undefined ? 1 : volume;
    if (this.heard) this.heard.push({ name: name, rate: rate, volume: volume });
    if (this.muted || this.hidden || !this.ctx || !this.buffers[name]) return;
    try {
      var source = this.ctx.createBufferSource();
      source.buffer = this.buffers[name];
      source.playbackRate.value = rate;
      var gain = this.ctx.createGain();
      gain.gain.value = volume;
      source.connect(gain);
      gain.connect(this.ctx.destination);
      source.start();
    } catch (e) {}
  };

  M.Sounds = Sounds;
  M.renderSound = function (name) { return render(recipes[name]); };
})();

// js/fx.js
// Everything that only affects how a round looks, and the drawing of the tower, from PlayScreen.kt.
(function () {
  var H = 18;
  var BASE = 54;
  var HOVER = 26;
  var hex = M.color.argb;
  var alpha = M.color.withAlpha;
  var Pal = M.Palette;
  var White = hex(0xffffffff);
  var Ground = hex(0xff7fa86a);
  var Shadow = hex(0x40000000);
  var Plinth = hex(0xffcbbe9f);
  var Outline = hex(0x55806a48);
  var Landing = hex(0x80101c16);
  var Mint = hex(0xff6fd3c1);

  function clamp01(v) {
    return Math.max(0, Math.min(1, v));
  }

  function Fx() {
    this.time = 0;
    this.camera = 0;
    this.pull = 0;
    this.flash = 9;
    this.ripple = 9;
    this.settle = 9;
    this.fall = 9;
    this.endAge = 0;
    this.finished = [];
    this.stepped = 0;
    this.round = -1;
    this.placed = 0;
    this.cleans = 0;
    this.cuts = 0;
    this.grows = 0;
    this.bullseyes = 0;
    this.over = false;
    this.spin = 0;
    this.heat = 0;
    this.confetti = 0;
    this.mark = 0;
    this.note = "";
    this.noteAge = 9;
    this.bits = new M.Particles();
  }

  var X = Fx.prototype;

  X.say = function (text) {
    this.note = text;
    this.noteAge = 0;
    this.noteSerial = (this.noteSerial || 0) + 1;
  };

  X.drift = function (dt) {
    this.time += dt;
    this.spin += dt * (6 + 26 * this.heat);
  };

  X.sync = function (rules, best) {
    if (this.round === rules.round) return;
    this.round = rules.round;
    this.mark = best;
    this.bullseyes = rules.bullseyes;
    this.heat = Math.min(rules.run, 8) / 8;
    this.confetti = 0;
    this.noteAge = 9;
    this.bits.clear();
    this.placed = rules.placed;
    this.cleans = rules.cleans;
    this.cuts = rules.cuts;
    this.grows = rules.grows;
    this.over = false;
    this.camera = rules.floors.length * H;
    this.pull = 0;
    this.flash = 9;
    this.ripple = 9;
    this.settle = 9;
    this.fall = 9;
    this.endAge = 0;
    this.finished = [];
  };

  // Android eases the camera by min(1, dt * 9) each frame. Here it is 1 - e^(-9 dt), which comes to the same
  // feel at 60 Hz and gives exactly the same motion at any refresh rate.
  X.advance = function (dt, rules, ready, dp) {
    var target = ready ? 0 : rules.floors.length * H;
    this.camera += (target - this.camera) * (1 - Math.exp(-9 * dt));
    var ended = !ready && (rules.phase === "Lost" || rules.phase === "Won");
    this.pull = ended ? Math.min(1, this.pull + dt * 1.3) : Math.max(0, this.pull - dt * 4);
    this.endAge = ended ? this.endAge + dt : 0;
    this.flash += dt;
    this.ripple += dt;
    this.settle += dt;
    this.fall += dt;
    this.noteAge += dt;
    var warm = ready ? 0 : Math.min(rules.run, 8) / 8;
    this.heat += (warm - this.heat) * (1 - Math.exp(-4 * dt));
    // Android's 1800 px/s² on a phone of about 2.75 pixels per dp.
    this.bits.step(dt, 655 * dp);
    this.drift(dt);
  };

  // The tower, the moving floor, its landing shadow and the falling offcut. [w] and [h] are the canvas size in CSS pixels.
  function world(g, painter, view, w, h, dp) {
    var rules = view.rules;
    var fx = view.fx;
    var ready = view.ready;
    var count = ready ? 0 : rules.floors.length;
    var town = !ready && rules.town;
    var material = town ? view.book.buildMaterial : view.book.material;
    var over = view.phase === "Lost" || view.phase === "Won";
    var roofed = town && count > 0 && over;

    // Close view follows the top; the far view fits the whole tower between the score and the result.
    var near = Math.min(w / 310, h / 520);
    var tall = count * H + BASE + 100 + (roofed ? 40 : 0);
    var space = h * 0.46;
    var far = Math.min(near, space / tall);
    var t = fx.pull * fx.pull * (3 - 2 * fx.pull);
    var scale = near + (far - near) * t;
    var nearY = h * (ready ? 0.5 : 0.54) + fx.camera * near;
    var roofRoom = roofed ? 40 : 0;
    var farY = h * 0.2 + (space - tall * far) / 2 + (count * H + roofRoom + 50) * far;
    painter.ctx = g;
    painter.scale = scale;
    painter.originX = w / 2;
    var thump = clamp01(1 - fx.settle / 0.22);
    painter.originY = nearY + (farY - nearY) * t + thump * thump * 5 * scale;

    var p = painter;
    p.prism(0, 0, 142, 142, -BASE - 14, 14, Ground);
    p.flat(10, 10, 128, 128, -BASE, Shadow);
    p.prism(0, 0, 100, 100, -BASE, BASE, Plinth);
    p.flat(0, 0, 84, 84, 0, Outline, { width: scale });
    for (var i = 0; i < count; i++) {
      var y = i * H;
      if (p.at(0, y - 120, 0)[1] < -40 || p.at(0, y + 140, 0)[1] > h + 40) continue;
      var lift = i === count - 1 && fx.settle < 0.09 ? HOVER * (1 - fx.settle / 0.09) : 0;
      p.floor(rules.floors[i], y + lift, H, material, i);
    }
    var topY = count * H;
    var top = count === 0 ? M.BaseFloor : rules.floors[count - 1];

    if (fx.confetti > 0) {
      var colors = [Pal.accent, Pal.accent2, White, Mint];
      for (var corner = 0; corner < 4; corner++) {
        var cx = top.x + (top.w / 2) * (corner % 2 === 0 ? -1 : 1);
        var cz = top.z + (top.d / 2) * (corner < 2 ? -1 : 1);
        var at = p.at(cx, topY, cz);
        fx.bits.burst(at[0], at[1], colors[corner], fx.confetti, 260 * dp, 9 * dp, 0.9, true);
      }
      fx.confetti = 0;
    }

    if (fx.ripple < 0.6) {
      var r = fx.ripple / 0.6;
      for (var k = 0; k < Math.min(5, count); k++) {
        var f = rules.floors[count - 1 - k];
        var a = (1 - r) * (1 - k / 5);
        p.flat(f.x, f.z, f.w + 30 * r, f.d + 30 * r, topY - k * H, alpha(Pal.accent, a), { width: 3 * scale });
      }
    }
    if (fx.flash < 0.55 && count > 0) {
      var q = fx.flash / 0.55;
      p.flat(top.x, top.z, top.w + 4 + 46 * q, top.d + 4 + 46 * q, topY, alpha(White, 1 - q), { width: (4 - 2 * q) * scale });
    }
    if (roofed) {
      var drop = over ? 1 - clamp01(fx.endAge / 0.45) : 0;
      var cleans = rules.floors.filter(function (fl) { return fl.clean; }).length;
      p.roof(top, topY + drop * drop * 120, material, count - 1, cleans);
    }

    if (!ready && rules.phase === "Playing") {
      var x = rules.alongX;
      var off = rules.offset;
      var moving = x ? top.copy({ x: top.x + off, clean: false }) : top.copy({ z: top.z + off, clean: false });
      var overlap = (x ? top.w : top.d) - Math.abs(off);
      var sx = x ? top.x + off / 2 : top.x;
      var sz = x ? top.z : top.z + off / 2;
      var sw = x ? overlap : top.w;
      var sd = x ? top.d : overlap;
      var shadow = view.book.shadow && overlap >= 0.5;
      if (shadow) p.flat(sx, sz, sw, sd, topY, Landing);
      p.floor(moving, topY + HOVER, H, material, count);
      if (shadow) p.dashed(sx, sz, sw, sd, topY, White, 1.6 * scale, view.pixelsPerDp);
    }

    var piece = rules.offcut;
    if (!ready && piece && fx.fall < 1.4) {
      var age = fx.fall;
      var missed = rules.phase === "Lost";
      var driftBy = rules.offcutSign * age * 46;
      var moved = rules.offcutAlongX ? piece.copy({ x: piece.x + driftBy, clean: false }) : piece.copy({ z: piece.z + driftBy, clean: false });
      var py = (missed ? topY + HOVER : topY - H) - 520 * age * age;
      var centre = p.at(moved.x, py + H / 2, moved.z);
      var turn = rules.offcutSign * (rules.offcutAlongX ? 1 : -1) * age * 110;
      g.save();
      g.translate(centre[0], centre[1]);
      g.rotate((turn * Math.PI) / 180);
      g.translate(-centre[0], -centre[1]);
      p.floor(moved, py, H, material, missed ? count : count - 1);
      g.restore();
    }
  }

  M.H = H;
  M.Fx = Fx;
  M.world = world;
})();

// js/town.js
// The town: nine plots per district with the buildings finished on them, from TownScreen.kt.
(function () {
  var SPACING = 170;
  var STOREY = 10;
  // Back to front.
  var Order = [0, 1, 3, 2, 4, 6, 5, 7, 8];
  var hex = M.color.argb;
  var css = M.color.css;
  var Pal = M.Palette;
  var Shadow = hex(0x40000000);
  var Ground = hex(0xffb9ad8e);
  var Grass = hex(0xff8fa878);
  var Kerb = hex(0xffe8dfc6);

  function plotX(plot) {
    return ((plot % 3) - 1) * SPACING;
  }
  function plotZ(plot) {
    return (Math.floor(plot / 3) - 1) * SPACING;
  }

  // Draws the district into the rectangle (left, top, w, h) of the canvas.
  function drawTown(g, painter, book, district, left, top, w, h, dp) {
    var s = Math.min(w / 860, h / 790);
    painter.ctx = g;
    painter.scale = s;
    painter.originX = left + w / 2;
    painter.originY = top + h / 2 + 130 * s;
    var p = painter;
    p.flat(0, 0, 500, 500, -16, Shadow);
    p.prism(0, 0, 490, 490, -14, 14, Ground);
    Order.forEach(function (plot) {
      var x = plotX(plot);
      var z = plotZ(plot);
      p.flat(x, z, 132, 132, 0, Grass);
      p.flat(x, z, 118, 118, 0, Kerb, { width: 2 * s });
      var b = book.town[district * 9 + plot];
      if (!b) return;
      // Centred on its plot, keeping how the floors sit on each other.
      var dx = x - b.floors[0].x;
      var dz = z - b.floors[0].z;
      b.floors.forEach(function (f, i) {
        p.floor(f.copy({ x: f.x + dx, z: f.z + dz }), i * STOREY, STOREY, b.material, i);
      });
      var last = b.floors[b.floors.length - 1];
      p.roof(last.copy({ x: last.x + dx, z: last.z + dz }), b.floors.length * STOREY, b.material, b.floors.length - 1, b.cleans());
    });
    for (var plot = 0; plot < 9; plot++) {
      if (book.town[district * 9 + plot]) continue;
      var c = p.at(plotX(plot), 0, plotZ(plot));
      var r = 13 * dp;
      g.beginPath();
      g.arc(c[0], c[1], r, 0, Math.PI * 2);
      g.fillStyle = css(Pal.accent);
      g.fill();
      g.beginPath();
      g.moveTo(c[0] - r / 2, c[1]);
      g.lineTo(c[0] + r / 2, c[1]);
      g.moveTo(c[0], c[1] - r / 2);
      g.lineTo(c[0], c[1] + r / 2);
      g.strokeStyle = css(Pal.onAccent);
      g.lineWidth = 2.5 * dp;
      g.lineCap = "butt";
      g.stroke();
    }
  }

  // Which plot a tap at (x, y) means, using the painter as the last drawing left it: an empty plot's plus first,
  // then a building, front to back, then the grass of a plot.
  function plotAt(painter, book, district, x, y, dp) {
    var s = painter.scale;
    function ground(plot) {
      return painter.at(plotX(plot), 0, plotZ(plot));
    }
    var plot;
    for (plot = 0; plot < 9; plot++) {
      if (book.town[district * 9 + plot]) continue;
      var c = ground(plot);
      if (Math.hypot(c[0] - x, c[1] - y) < 24 * dp) return plot;
    }
    for (var i = Order.length - 1; i >= 0; i--) {
      plot = Order[i];
      var b = book.town[district * 9 + plot];
      if (!b) continue;
      var g = ground(plot);
      var half = (b.floors[0].w + b.floors[0].d) * 0.433 * s;
      if (Math.abs(x - g[0]) <= half && y <= g[1] + 40 * s && y >= g[1] - (b.floors.length * STOREY + 30) * s) return plot;
    }
    for (plot = 0; plot < 9; plot++) {
      var q = ground(plot);
      if (Math.abs(x - q[0]) / (110 * s) + Math.abs(y - q[1]) / (64 * s) <= 1) return plot;
    }
    return -1;
  }

  M.drawTown = drawTown;
  M.plotAt = plotAt;
})();

// js/ui.js
// The screens drawn over the canvas: start, score, result, pause, town, jobs and settings, after PlayScreen.kt,
// TownScreen.kt, JobsScreen.kt, SettingsScreen.kt and Parts.kt. Each part is rebuilt only when what it shows changes.
(function () {
  var Marks = {
    Back: "M19 12H5M11 6L5 12L11 18",
    Right: "M9 5L16 12L9 19",
    Left: "M15 5L8 12L15 19",
    Check: "M5 12.5L10 17.5L19 7",
    Settings: "M10.3 5.3L10.6 2.7L13.4 2.7L13.7 5.3L15.5 6.1L17.6 4.4L19.6 6.4L17.9 8.5L18.7 10.3L21.3 10.6L21.3 13.4L18.7 13.7L17.9 15.5L19.6 17.6L17.6 19.6L15.5 17.9L13.7 18.7L13.4 21.3L10.6 21.3L10.3 18.7L8.5 17.9L6.4 19.6L4.4 17.6L6.1 15.5L5.3 13.7L2.7 13.4L2.7 10.6L5.3 10.3L6.1 8.5L4.4 6.4L6.4 4.4L8.5 6.1ZM14.8 12A2.8 2.8 0 1 1 9.2 12A2.8 2.8 0 1 1 14.8 12",
    Pause: "M9 5.5V18.5M15 5.5V18.5",
    Lock: "M6 11H18V20H6ZM8.5 11V8A3.5 3.5 0 0 1 15.5 8V11",
  };

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  }

  // Adds children and returns the parent, for building a part in one expression.
  function add(parent) {
    for (var i = 1; i < arguments.length; i++) if (arguments[i]) parent.appendChild(arguments[i]);
    return parent;
  }

  // Adds one child and returns the child.
  function put(parent, child) {
    parent.appendChild(child);
    return child;
  }

  // Buttons act on click, so a press on one never reaches the canvas and never drops a floor.
  function act(node, onClick) {
    node.addEventListener("click", function (e) {
      e.stopPropagation();
      if (node.disabled) return;
      if (e.detail > 0) node.blur();
      onClick();
    });
    return node;
  }

  function icon(name, size, weight) {
    var ns = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("class", "icon" + (size ? " " + size : ""));
    svg.setAttribute("aria-hidden", "true");
    var path = document.createElementNS(ns, "path");
    path.setAttribute("d", Marks[name]);
    path.setAttribute("stroke-width", String(weight || 2));
    svg.appendChild(path);
    return svg;
  }

  function tape(text, onClick, plain, cls) {
    var b = el("button", "tape" + (plain ? " plain" : "") + (cls ? " " + cls : ""));
    b.type = "button";
    add(b, el("span", null, text));
    return act(b, onClick);
  }

  function markButton(name, label, onClick, enabled) {
    var b = el("button", "mark");
    b.type = "button";
    b.setAttribute("aria-label", label);
    b.title = label;
    if (enabled === false) b.disabled = true;
    add(b, icon(name));
    return act(b, onClick);
  }

  function sheet(cls) {
    return el("div", "sheet" + (cls ? " " + cls : ""));
  }

  function plural(n, one, many) {
    return n === 1 ? "1 " + one : n.toLocaleString("en-US") + " " + many;
  }

  function header(title, onBack) {
    return add(sheet("header"), markButton("Back", "Back", onBack), el("div", "title header-title", title));
  }

  function runBar(filled) {
    var bar = el("div", "run");
    bar.setAttribute("role", "img");
    bar.setAttribute("aria-label", "Clean run " + filled + " of 8");
    for (var i = 0; i < 8; i++) add(bar, el("i", i < filled ? "on" : null));
    return bar;
  }

  function playLink() {
    /*own-site*/
    if (M.config.ownSite && M.config.playLink) {
      var a = el("a", "store", "Get it on Google Play");
      a.href = M.config.playLink;
      a.target = "_blank";
      a.rel = "noopener";
      a.addEventListener("click", function (e) { e.stopPropagation(); });
      return a;
    }
    /*end-own-site*/
    return null;
  }

  // One replaceable part of the screen.
  function Part(parent) {
    this.parent = parent;
    this.key = null;
    this.node = null;
  }
  Part.prototype.show = function (key, build) {
    if (key === this.key) return this.node;
    this.key = key;
    var node = key === null ? null : build();
    if (this.node && this.node.parentNode) this.node.parentNode.removeChild(this.node);
    this.node = node;
    if (node) this.parent.appendChild(node);
    return node;
  };

  function UI(root, app) {
    this.root = root;
    this.app = app;
    this.shown = null;
    this.parts = {};
    this.screenNode = null;
    this.chosen = null;
    this.townArea = null;
    this.hidden = false;
  }

  var U = UI.prototype;

  U.part = function (name, parent) {
    if (!this.parts[name]) this.parts[name] = new Part(parent);
    return this.parts[name];
  };

  // Clears everything when the screen changes.
  U.screen = function (name) {
    if (this.shown === name) return false;
    this.shown = name;
    this.parts = {};
    this.chosen = null;
    this.townArea = null;
    this.root.textContent = "";
    this.root.className = "screen-" + name;
    return true;
  };

  U.frame = function () {
    var a = this.app;
    this.root.style.display = this.hidden ? "none" : "";
    var name = a.shownScreen();
    var fresh = this.screen(name);
    if (name === "tower") this.tower(fresh);
    else if (name === "town") this.town(fresh);
    else if (name === "jobs") this.jobs(fresh);
    else this.settings(fresh);
  };

  U.tower = function (fresh) {
    var a = this.app;
    var game = a.game;
    var rules = game.rules;
    var fx = a.fx;
    var book = a.book;
    var self = this;
    if (fresh) {
      this.column = put(this.root, el("div", "column"));
      this.top = put(this.column, el("div", "top"));
      this.middle = put(this.column, el("div", "middle"));
      this.bottom = put(this.column, el("div", "bottom"));
      this.overlay = put(this.root, el("div", "overlay-host"));
    }
    var ready = game.phase === "Ready";
    var over = game.phase === "Won" || game.phase === "Lost";
    var town = !ready && rules.town;
    var score = ready ? 0 : game.score;
    var tap = a.coarse ? "Tap" : "Click";

    if (ready) {
      this.part("top", this.top).show("ready|" + book.best, function () {
        var s = sheet("title-sheet");
        var name = put(s, el("div", "display fit", "Mattopolis"));
        add(s, el("div", "heading muted", "Best " + book.best));
        requestAnimationFrame(function () { fit(name, 56); });
        return s;
      });
    } else {
      var residents = rules.floors.reduce(function (n, f) { return n + f.residents(); }, 0);
      var filled = Math.min(rules.run, 8);
      var paused = game.paused;
      var key = [town, score, residents, filled, over, paused].join("|");
      this.part("top", this.top).show(key, function () {
        var box = el("div", "hud");
        var s = put(box, sheet("score"));
        if (town) {
          add(s, el("div", "heading", "Floor " + Math.min(score + (over ? 0 : 1), 30) + " of 30"));
          add(s, el("div", "body muted", plural(residents, "resident", "residents")));
        } else {
          add(s, el("div", "number", String(score)));
        }
        add(s, runBar(filled));
        if (!over && !paused) {
          add(box, add(sheet("corner"), markButton("Pause", "Pause", function () { a.pause(); })));
        }
        return box;
      });
    }

    // The short note after a dead-centre drop or a milestone pops in and fades.
    var noteShown = fx.noteAge < 1.2 && !ready && !over;
    var note = this.part("note", this.middle).show(noteShown ? fx.note + "|" + fx.round + "|" + fx.noteSerial : null, function () {
      return add(sheet("note"), el("div", "heading accent", fx.note));
    });
    if (note) {
      var grow = Math.min(1, fx.noteAge / 0.18);
      var fade = fx.noteAge < 1 ? Math.min(1, fx.noteAge / 0.12) : Math.max(0, 1 - (fx.noteAge - 1) / 0.2);
      note.style.opacity = String(fade);
      note.style.transform = "scale(" + (0.7 + 0.3 * (1 - Math.pow(1 - grow, 3))) + ")";
    }

    var hint = !over && !game.paused && !book.hinted && score < 3;
    var showResult = over && fx.endAge >= 0.6;
    var bottomKey = ready ? "ready" : hint ? "hint|" + a.coarse : showResult ? "result|" + fx.finished.length + "|" + !!book.pending : null;
    this.part("bottom", this.bottom).show(bottomKey, function () {
      if (ready) {
        var box = el("div", "start");
        add(box, tape(tap + " to build", function () { a.start(); }, false, "wide"));
        var row = add(el("div", "row"),
          tape("Town", function () { a.go("town"); }, true, "grow"),
          tape("Jobs", function () { a.go("jobs"); }, true, "grow"),
          add(sheet("corner"), markButton("Settings", "Settings", function () { a.go("settings"); })));
        add(box, row);
        return box;
      }
      if (hint) {
        var words = a.coarse ? "Tap when the shadow covers the top" : "Click or press Space when the shadow covers the top";
        return add(sheet("hint"), el("div", "body", words));
      }
      return self.result(town, score);
    });

    var pausedShown = game.paused && !over && !ready;
    this.part("pause", this.overlay).show(pausedShown ? "pause|" + town : null, function () {
      var host = el("div", "pause");
      var s = put(host, sheet("pause-sheet"));
      add(s, el("div", "title", "Paused"));
      add(s, tape(tap + " to carry on", function () { a.resume(); }, false, "full"));
      add(s, tape(town ? "Leave build" : "End game", function () { if (town) a.done(); else a.home(); }, true, "full"));
      return host;
    });
  };

  U.result = function (town, score) {
    var a = this.app;
    var fx = a.fx;
    var book = a.book;
    var floors = a.game.rules.floors;
    var cleans = floors.filter(function (f) { return f.clean; }).length;
    var cleanText = plural(cleans, "clean drop", "clean drops");
    var s = sheet("result");
    if (town) {
      if (!floors.length) {
        add(s, el("div", "body center", "No floors, so the plot stays as it was"));
      } else {
        var residents = floors.reduce(function (n, f) { return n + f.residents(); }, 0);
        add(s, el("div", "heading", plural(score, "floor", "floors")));
        add(s, el("div", "body", plural(residents, "resident", "residents")));
        add(s, el("div", "body muted", cleanText));
      }
    } else {
      var record = score > fx.mark;
      add(s, el("div", "heading" + (record ? " accent" : ""), record ? "New best " + score : "Best " + book.best));
      add(s, el("div", "body muted", cleanText));
    }
    fx.finished.forEach(function (job) {
      add(s, el("div", "label accent center", "Job done: " + job + " (+1 stamp)"));
    });
    if (!town) {
      add(s, add(el("div", "row"),
        tape("Home", function () { a.home(); }, true, "grow"),
        tape("Build again", function () { a.again(); }, false, "grow-more")));
    } else if (book.pending) {
      add(s, add(el("div", "row"),
        tape("Keep old", function () { book.keep(false); a.done(); }, true, "grow"),
        tape("Keep new", function () { book.keep(true); a.done(); }, false, "grow")));
    } else {
      add(s, tape("Done", function () { a.done(); }, false, "full"));
    }
    add(s, playLink());
    return s;
  };

  U.town = function (fresh) {
    var a = this.app;
    var book = a.book;
    var self = this;
    if (fresh) {
      var column = put(this.root, el("div", "column"));
      add(column, header("Town", function () { a.go("tower"); }));
      this.residentsHost = put(column, el("div", "residents-host"));
      this.townArea = put(column, el("div", "town-area"));
      this.districtHost = put(column, el("div", "district-host"));
      this.popupHost = put(this.root, el("div", "overlay-host"));
    }
    this.part("residents", this.residentsHost).show(String(book.residents), function () {
      return add(sheet("residents"), el("div", "heading", plural(book.residents, "resident", "residents")));
    });
    var district = a.district;
    var more = district < book.districts - 1;
    this.part("district", this.districtHost).show(district + "|" + more, function () {
      var row = sheet("district");
      add(row, markButton("Left", "Previous district", function () { a.setDistrict(district - 1); }, district > 0));
      add(row, el("div", "heading grow center", "District " + (district + 1)));
      add(row, markButton("Right", "Next district", function () { a.setDistrict(district + 1); }, more));
      return row;
    });
    var pending = book.pending;
    var building = this.chosen === null ? null : book.town[this.chosen];
    var key = pending ? "pending|" + pending.encode() : building ? "chosen|" + this.chosen : null;
    this.part("popup", this.popupHost).show(key, function () {
      var host = el("div", "popup");
      act(host, function () { self.chosen = null; });
      var shown = pending || building;
      var s = put(host, sheet("popup-sheet"));
      s.addEventListener("click", function (e) { e.stopPropagation(); });
      add(s, el("div", "heading", pending ? "Your rebuild" : M.Materials[Math.max(0, Math.min(M.Materials.length - 1, shown.material))].name));
      add(s, el("div", "body muted center", shown.floors.length + " floors, " + shown.residents() + " residents, " + shown.cleans() + " clean drops"));
      var row = put(s, el("div", "row"));
      if (pending) {
        add(row, tape("Keep old", function () { book.keep(false); }, true, "grow"), tape("Keep new", function () { book.keep(true); }, false, "grow"));
      } else {
        var at = self.chosen;
        add(row, tape("Close", function () { self.chosen = null; }, true, "grow"), tape("Rebuild", function () { a.build(at); }, false, "grow"));
      }
      return host;
    });
  };

  U.jobs = function (fresh) {
    var a = this.app;
    var book = a.book;
    if (fresh) {
      var column = put(this.root, el("div", "column"));
      add(column, header("Jobs", function () { a.go("tower"); }));
      this.jobsHost = put(column, el("div", "scroll"));
    }
    var key = [book.stamps, book.material, book.progress.join(","), book.jobs.map(function (j) { return j.type + j.target; }).join(",")].join("|");
    this.part("jobs", this.jobsHost).show(key, function () {
      var box = el("div", "stack");
      var list = put(box, sheet("jobs"));
      add(list, el("div", "heading accent", plural(book.stamps, "stamp", "stamps")));
      book.jobs.forEach(function (job, i) {
        var done = book.progress[i];
        var item = put(list, el("div", "job"));
        var line = put(item, el("div", "job-line"));
        add(line, el("div", "body grow", job.title()));
        if (done >= job.target) {
          var check = put(line, icon("Check", "small accent", 3));
          check.setAttribute("aria-label", "Done");
        } else {
          add(line, el("div", "label muted", done + " of " + job.target));
        }
        var bar = put(item, el("div", "bar"));
        put(bar, el("i")).style.width = Math.round((done / job.target) * 1000) / 10 + "%";
      });
      var grid = put(box, sheet("materials"));
      M.Materials.forEach(function (m, i) {
        var open = book.stamps >= m.stamps;
        var chosen = book.material === i;
        var tile = put(grid, el("button", "tile" + (chosen ? " chosen" : "")));
        tile.type = "button";
        tile.setAttribute("aria-pressed", String(chosen));
        if (!open) tile.disabled = true;
        act(tile, function () { book.material = i; });
        var preview = put(tile, el("div", "preview"));
        var canvas = put(preview, el("canvas"));
        if (!open) add(preview, icon("Lock", "lock"));
        add(tile, el("div", "label name", m.name));
        add(tile, el("div", "label " + (chosen ? "accent" : "muted"), chosen ? "Chosen" : open ? "Choose" : m.stamps + " stamps"));
        requestAnimationFrame(function () { drawPreview(canvas, i, open); });
      });
      return box;
    });
  };

  U.settings = function (fresh) {
    var a = this.app;
    var book = a.book;
    if (fresh) {
      var column = put(this.root, el("div", "column"));
      add(column, header("Settings", function () { a.go("tower"); }));
      this.settingsHost = put(column, el("div", "scroll"));
    }
    var key = [book.sound, book.vibration, book.shadow].join("|");
    this.part("settings", this.settingsHost).show(key, function () {
      var s = sheet("settings");
      add(s, toggle("Sound", null, book.sound, function (on) { book.sound = on; a.soundChanged(); }));
      if (a.canVibrate) add(s, toggle("Vibration", null, book.vibration, function (on) { book.vibration = on; }));
      add(s, toggle("Landing shadow", "Shows what will stay if you drop now", book.shadow, function (on) { book.shadow = on; }));
      return s;
    });
  };

  function toggle(title, detail, on, change) {
    var row = el("button", "switch-row");
    row.type = "button";
    row.setAttribute("role", "switch");
    row.setAttribute("aria-checked", String(on));
    var words = put(row, el("div", "words"));
    add(words, el("div", "body", title));
    if (detail) add(words, el("div", "detail", detail));
    add(row, add(el("div", "switch" + (on ? " on" : "")), el("i")));
    return act(row, function () { change(!on); });
  }

  // Fits one line of the display font into its box, as Compose's step-based auto size does.
  function fit(node, max) {
    var u = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--u")) || 1;
    var size = max;
    node.style.fontSize = size * u + "px";
    while (size > 20 && node.scrollWidth > node.clientWidth + 1) {
      size -= 2;
      node.style.fontSize = size * u + "px";
    }
  }

  function drawPreview(canvas, material, open) {
    var rect = canvas.getBoundingClientRect();
    var dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    var g = canvas.getContext("2d");
    if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    var p = new M.Painter(g);
    p.scale = Math.min(rect.width / 150, rect.height / 108);
    p.originX = rect.width / 2;
    p.originY = rect.height / 2 + 16 * p.scale;
    p.floor(new M.Floor(0, 0, 68, 68, true), -8, 20, material, 0);
    p.floor(new M.Floor(0, 0, 68, 68, false), 12, 20, material, 1);
    if (!open) {
      g.fillStyle = M.color.css(M.color.withAlpha(M.Palette.surface, 0.55));
      g.fillRect(0, 0, rect.width, rect.height);
    }
  }

  M.UI = UI;
})();

// js/main.js
// Starts the game: the round (Game.kt), what happens after each step (App.kt), the frame loop, input and saving.
(function () {
  var H = M.H;
  var store = new M.Store();
  var book = new M.Book(store);
  var fx = new M.Fx();
  var sounds = new M.Sounds();
  var canvas = document.getElementById("scene");
  var g = canvas.getContext("2d");
  var painter = new M.Painter(g);
  var sky = new M.Sky(g);
  var test = /(^|[#&])test\b/.test(location.hash);
  var coarse = !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
  var canVibrate = coarse && typeof navigator.vibrate === "function";

  // The round and its saving, as Game.kt does it: a round in play is kept under "round" and comes back paused.
  function Game() {
    this.rules = new M.GameRules();
    this.phase = "Ready";
    this.paused = false;
    this.rest = 0;
    this.score = 0;
    this.after = function () {};
  }
  var G = Game.prototype;
  G.start = function (seed) {
    this.rules.start(1, seed === undefined ? nextSeed() : seed);
    this.paused = false;
    this.rest = 0;
    this.changed();
  };
  G.play = function (move) {
    if (this.phase !== "Playing" || this.paused) return;
    this.rules.play(move);
    this.changed();
    this.after(this.rules, 0);
  };
  G.pause = function () {
    if (this.phase === "Playing") this.paused = true;
    this.keep();
  };
  G.resume = function () {
    this.paused = false;
  };
  G.leave = function () {
    this.phase = "Ready";
    this.paused = false;
    this.keep();
  };
  Object.defineProperty(G, "runs", {
    get: function () { return this.phase !== "Ready" && !this.paused && this.rest < 3; },
  });
  G.step = function (seconds) {
    if (this.phase === "Playing") {
      this.rules.step(seconds);
      this.changed();
    }
    if (this.phase !== "Playing") {
      // What was still moving when the round ended comes to rest.
      this.rules.step(seconds);
      this.rest += seconds;
    }
    this.after(this.rules, seconds);
  };
  G.changed = function () {
    this.phase = this.rules.phase;
    this.score = this.rules.score;
    if (this.phase === "Won" || this.phase === "Lost") this.keep();
  };
  G.keep = function () {
    store.set("round", this.phase === "Playing" ? this.rules.save() : "");
  };
  G.restore = function () {
    var text = store.get("round");
    if (!text) return;
    try {
      this.rules.load(text);
    } catch (e) {
      return;
    }
    if (this.rules.phase !== "Playing") return;
    this.paused = true;
    this.changed();
  };

  var seedCount = 0;
  function nextSeed() {
    if (app.seed !== null) return app.seed + seedCount++;
    return Math.floor(Math.random() * 2147483647) + 1;
  }

  var game = new Game();

  function buzz(pattern) {
    if (!canVibrate || !book.vibration) return;
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    try {
      navigator.vibrate(pattern);
    } catch (e) {}
  }
  var haptics = {
    tick: function () { buzz(10); },
    tap: function () { buzz(18); },
    success: function () { buzz([14, 90, 18, 90, 30]); },
    failure: function () { buzz([28, 70, 28]); },
  };

  // What a step or a drop changed, turned into sounds, sparks, notes and jobs, as in App.kt.
  game.after = function (rules) {
    fx.stepped = performance.now();
    if (rules.phase === "Ready") return;
    fx.sync(rules, book.best);
    var done = [];
    function job(type, amount, add) {
      var finished = book.count(type, amount, add);
      if (finished) done.push(finished);
    }
    var newClean = rules.cleans - fx.cleans;
    if (rules.placed > fx.placed) {
      job("Place", rules.placed - fx.placed, true);
      fx.settle = 0;
      if (!rules.town) {
        job("Reach", rules.score, false);
        if (rules.score > book.best) book.best = rules.score;
      }
      if (rules.score >= 3) book.hinted = true;
    }
    if (newClean > 0) {
      job("Clean", newClean, true);
      job("Run", rules.run, false);
      fx.flash = 0;
      sounds.play("wood", Math.pow(2, (Math.max(1, Math.min(12, rules.run)) - 1) / 12));
      haptics.tick();
    }
    if (rules.grows > fx.grows) {
      fx.ripple = 0;
      sounds.play("chime");
      haptics.success();
    }
    if (rules.cuts > fx.cuts) {
      fx.fall = 0;
      sounds.play("snip");
      haptics.tap();
    }
    if (newClean > 0) fx.confetti = 3;
    if (rules.bullseyes > fx.bullseyes) {
      fx.confetti = 7;
      fx.say(rules.grows > fx.grows ? "Dead centre, wider floor" : "Dead centre");
      sounds.play("chime", 1.5, 0.5);
    }
    if (rules.placed > fx.placed) {
      var record = !rules.town && fx.mark > 0 && rules.score === fx.mark + 1;
      if (record || rules.score % 10 === 0) {
        fx.confetti = 18;
        fx.say(record ? "New best" : rules.score + " floors up");
        sounds.play("stamp");
        haptics.success();
      }
    }
    fx.bullseyes = rules.bullseyes;
    fx.placed = rules.placed;
    fx.cleans = rules.cleans;
    fx.cuts = rules.cuts;
    fx.grows = rules.grows;
    var over = rules.phase === "Lost" || rules.phase === "Won";
    if (over && !fx.over) {
      fx.over = true;
      if (rules.phase === "Lost") {
        fx.fall = 0;
        sounds.play("thud");
        haptics.failure();
      } else {
        sounds.play("chime", 0.8);
        haptics.success();
      }
      if (rules.town) {
        if (rules.score > 0) job("Build", rules.score, false);
        book.finishBuild(rules.floors);
      }
    }
    if (done.length) {
      fx.finished = fx.finished.concat(done.map(function (j) { return j.title(); }));
      sounds.play("stamp");
    }
  };

  var app = {
    game: game,
    book: book,
    fx: fx,
    coarse: coarse,
    canVibrate: canVibrate,
    screen: "tower",
    district: 0,
    seed: null,
    shownScreen: function () {
      return game.phase !== "Ready" ? "tower" : app.screen;
    },
    go: function (screen) {
      if (screen === "town") app.district = Math.max(0, book.districts - 1);
      if (screen !== "tower") book.refresh();
      app.screen = screen;
    },
    start: function () {
      game.start();
    },
    again: function () {
      game.start();
    },
    home: function () {
      game.leave();
      app.screen = "tower";
    },
    done: function () {
      game.leave();
      app.screen = "town";
      book.refresh();
    },
    pause: function () {
      game.pause();
    },
    resume: function () {
      game.resume();
    },
    build: function (plot) {
      book.plot = plot;
      book.buildMaterial = book.material;
      book.recorded = false;
      game.start();
      game.play({ type: "press", label: M.TOWN });
    },
    setDistrict: function (d) {
      app.district = Math.max(0, Math.min(book.districts - 1, d));
    },
    soundChanged: function () {
      sounds.muted = !book.sound;
    },
  };

  var ui = new M.UI(document.getElementById("ui"), app);
  sounds.muted = !book.sound;
  game.restore();
  if (game.phase === "Playing") fx.sync(game.rules, book.best);

  // Sizes: the canvas fills the page; the interface grows with the page in units of `u` CSS pixels, so its
  // smallest text (14u) is 11.2 px at 800 by 450.
  var view = { w: 1, h: 1, u: 1, dpr: 1 };
  function resize() {
    var w = Math.max(1, window.innerWidth);
    var h = Math.max(1, window.innerHeight);
    var dpr = Math.min(3, window.devicePixelRatio || 1);
    view.w = w;
    view.h = h;
    view.dpr = dpr;
    view.u = Math.max(0.8, Math.min(2.4, Math.min(w / 400, h / 640)));
    document.documentElement.style.setProperty("--u", view.u + "px");
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  window.addEventListener("resize", resize);
  resize();

  function tick(dt) {
    var playing = game.phase !== "Ready";
    var screen = app.shownScreen();
    if (game.runs) game.step(dt);
    if (screen === "tower") {
      if (!game.paused) fx.advance(dt, game.rules, game.phase === "Ready", view.u);
    } else {
      fx.drift(dt);
    }
    return playing;
  }

  function draw() {
    var w = view.w;
    var h = view.h;
    var u = view.u;
    g.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    var screen = app.shownScreen();
    if (screen === "tower") {
      var floors = fx.camera / H;
      sky.draw(w, h, u, fx.time, fx.spin, floors, floors * (1 - fx.pull), fx.heat, Math.max(0, Math.min(1, 1 - fx.flash / 0.55)));
      M.world(g, painter, {
        rules: game.rules, fx: fx, book: book, ready: game.phase === "Ready", phase: game.phase, pixelsPerDp: u,
      }, w, h, u);
      fx.bits.draw(g);
    } else {
      sky.draw(w, h, u, fx.time, fx.spin, 0, 0, 0, 0);
      if (screen === "town" && ui.townArea) {
        var area = ui.townArea.getBoundingClientRect();
        app.townRect = { left: 0, top: area.top, w: w, h: Math.max(1, area.height) };
        M.drawTown(g, painter, book, app.district, 0, area.top, w, Math.max(1, area.height), u);
      }
    }
  }

  // The loop. Everything moves by the time since the last frame, capped at 1/20 s as on Android, so the game runs at
  // the same speed at 60, 120, 144 or 165 Hz.
  var last = null;
  var manual = false;
  var hidden = document.hidden;
  function frame(ts) {
    var dt = last === null ? 0 : Math.max(0, Math.min(0.05, (ts - last) / 1000));
    last = ts;
    if (!hidden) tick(dt);
    ui.frame();
    draw();
  }
  function loop(ts) {
    if (!manual) frame(ts);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  // Input. A press on the scene starts, drops, resumes or plays again, as a finger on the Android board does.
  function lagOf(e) {
    if (manual || !fx.stepped) return 0;
    return Math.max(-0.03, Math.min(0.03, (e.timeStamp - fx.stepped) / 1000));
  }
  function press(e) {
    sounds.wake();
    var screen = app.shownScreen();
    if (screen !== "tower") return false;
    if (game.paused) {
      game.resume();
    } else if (game.phase === "Ready") {
      game.start();
    } else if (game.phase === "Playing") {
      game.play({ type: "tap", x: 0.5, y: 0.5 + lagOf(e) });
    } else if (!game.rules.town && fx.endAge >= 0.6) {
      app.again();
    } else {
      return false;
    }
    return true;
  }
  canvas.addEventListener("pointerdown", function (e) {
    if (e.button !== undefined && e.button > 0) return;
    e.preventDefault();
    if (app.shownScreen() === "town") {
      sounds.wake();
      var r = app.townRect;
      if (!r || e.clientY < r.top || e.clientY > r.top + r.h) return;
      var plot = M.plotAt(painter, book, app.district, e.clientX, e.clientY, view.u);
      if (plot < 0) return;
      var at = app.district * 9 + plot;
      if (book.town[at]) ui.chosen = at;
      else app.build(at);
      return;
    }
    press(e);
  });
  canvas.addEventListener("contextmenu", function (e) { e.preventDefault(); });

  // Browsers only allow sound after a press or a key, and iOS only inside touchend or click.
  ["pointerdown", "keydown", "touchend", "click"].forEach(function (type) {
    window.addEventListener(type, function () { sounds.wake(); }, { capture: true, passive: true });
  });
  // The canvas cancels pointerdown, which also stops the browser moving focus into a portal's iframe,
  // so without this Space would scroll the portal's page instead of dropping.
  window.addEventListener("pointerdown", function () { window.focus(); }, { capture: true, passive: true });

  window.addEventListener("keydown", function (e) {
    var key = e.key;
    if (key === " " || key === "Spacebar" || e.code === "Space") {
      e.preventDefault();
      if (e.repeat) return;
      press(e);
    } else if (key === "Escape" || key === "p" || key === "P") {
      if (app.shownScreen() === "tower") {
        if (game.paused) game.resume();
        else if (game.phase === "Playing") game.pause();
      } else if (key === "Escape") {
        if (ui.chosen !== null) ui.chosen = null;
        else app.go("tower");
      }
    }
  });
  window.addEventListener("keyup", function (e) {
    if (e.key === " " || e.code === "Space") e.preventDefault();
  });

  // A hidden tab pauses the round and goes silent; the round is saved so a closed tab keeps it.
  function setHidden(now) {
    hidden = now;
    sounds.setHidden(now);
    if (now) game.pause();
    last = null;
  }
  document.addEventListener("visibilitychange", function () { setHidden(document.hidden); });
  window.addEventListener("pagehide", function () { game.keep(); });

  if (!test) return;

  // Only with #test in the address: a fixed clock, readouts and staged scenes for the checks, the covers and the film.
  function flush(count, w, d, clean, x, z) {
    var out = [];
    for (var i = 0; i < count; i++) out.push(new M.Floor(x || 0, z || 0, w, d, clean !== false));
    return out;
  }
  // A tower that narrows unevenly from the base, in the same 32-bit arithmetic as App.kt.
  function narrowing(count, w, d) {
    var F = Math.fround;
    var f = M.BaseFloor;
    var out = [];
    for (var i = 0; i < count; i++) {
      var t = F(F(i + 1) / count);
      var nw = F(100 + F(F(w - 100) * F(Math.trunc(F(t * 6)) / 6)));
      var nd = F(100 + F(F(d - 100) * F(Math.trunc(F(t * 5)) / 5)));
      var clean = nw === f.w && nd === f.d;
      var x = F(f.x + F(F(F(f.w - nw) / 2) * (i % 3 === 0 ? 1 : -1)));
      var z = F(f.z + F(F(F(f.d - nd) / 2) * (i % 4 < 2 ? -1 : 1)));
      f = new M.Floor(x, z, nw, nd, clean);
      out.push(f);
    }
    return out;
  }
  function set(floors, town, run, at, done) {
    game.rules.start(1, 7);
    game.rules.arrange(floors, town, run, at, !!done);
    game.paused = false;
    game.rest = 0;
    game.changed();
    fx.round = -1;
    fx.sync(game.rules, book.best);
  }

  window.__matto = {
    app: app,
    game: game,
    book: book,
    fx: fx,
    sounds: sounds,
    store: store,
    view: view,
    ui: ui,
    manual: function (on) {
      manual = !!on;
      last = null;
      this.clock = 0;
      if (manual) frame(0);
      return manual;
    },
    clock: 0,
    // Runs n frames of ms milliseconds each through the same frame function the browser calls.
    frames: function (n, ms) {
      for (var i = 0; i < n; i++) {
        this.clock += ms;
        frame(this.clock);
      }
      return this.state();
    },
    // Steps at 60 Hz until the moving floor is within tolerance of the given distance from the top.
    seek: function (target, tolerance) {
      tolerance = tolerance === undefined ? 1 : tolerance;
      for (var i = 0; i < 2000; i++) {
        if (game.phase !== "Playing") break;
        if (game.rules.cooldown <= 0 && Math.abs(game.rules.offset - target) <= tolerance) break;
        this.frames(1, 1000 / 60);
      }
      return this.state();
    },
    state: function () {
      var r = game.rules;
      return {
        screen: app.shownScreen(), phase: game.phase, paused: game.paused, score: r.score, run: r.run,
        placed: r.placed, cleans: r.cleans, cuts: r.cuts, grows: r.grows, bullseyes: r.bullseyes,
        offset: r.offset, travel: r.travel, top: r.phase === "Ready" ? null : { x: r.top.x, z: r.top.z, w: r.top.w, d: r.top.d },
        best: book.best, stamps: book.stamps, storage: store.works, note: fx.noteAge < 1 ? fx.note : "",
        endAge: fx.endAge, camera: fx.camera, finished: fx.finished.slice(), town: r.town,
      };
    },
    seedNext: function (seed) {
      app.seed = seed;
      seedCount = 0;
    },
    hideUI: function (hide) {
      ui.hidden = !!hide;
      ui.frame();
    },
    // Plays itself with the same aim as the Android pilot. With [sloppy] above 0 it is late now and then,
    // by a few frames, so that cuts are seen too.
    autoplay: null,
    hold: 0,
    pilot: function (on, sloppy) {
      var self = this;
      if (!on) {
        this.autoplay = null;
        return;
      }
      var miss = sloppy || 0;
      var chance = M.KRandom.fromInt(11);
      this.hold = 0;
      this.autoplay = function () {
        if (game.phase !== "Playing" || game.paused) return;
        if (self.hold > 0) {
          self.hold -= 1;
          if (self.hold === 0) game.play({ type: "tap", x: 0.5, y: 0.5 });
          return;
        }
        var move = game.rules.best();
        if (!move) return;
        if (miss > 0 && chance.nextFloat() < miss) {
          self.hold = 1 + Math.floor(chance.nextFloat() * 3);
          return;
        }
        game.play(move);
      };
    },
    stage: function (name) {
      app.screen = "tower";
      if (name === "tower_climb") {
        book.best = Math.max(book.best, 52);
        book.material = 0;
        var below = narrowing(42, 66, 72);
        var t = below[below.length - 1];
        set(below.concat(flush(5, t.w, t.d, true, t.x, t.z)), false, 5, -t.w / 3);
      } else if (name === "clean_run") {
        book.best = 44;
        book.material = 3;
        var b2 = narrowing(23, 68, 84);
        var t2 = b2[b2.length - 1];
        set(b2.concat(flush(7, t2.w, t2.d, true, t2.x, t2.z), [new M.Floor(t2.x, t2.z, 76, 84, true)]), false, 8, -86);
        fx.flash = 0.16;
      } else if (name === "roof_on") {
        book.buildMaterial = 1;
        var all = flush(8, 100, 94, false).concat(flush(10, 90, 84, false, -3, 3), flush(12, 80, 75, false, -5, 5));
        var floors = all.map(function (f, i) { return f.copy({ clean: i % 7 < 4 && i !== 29 }); });
        set(floors, true, 4, 0, true);
        fx.pull = 1;
        fx.endAge = 10;
        fx.over = true;
      } else if (name === "my_town") {
        var made = function (material, count, w, d, cleans) {
          var list = [];
          for (var i = 0; i < count; i++) list.push(new M.Floor(0, 0, w, d, i < cleans));
          return new M.Building(material, list);
        };
        Object.keys(book.town).forEach(function (k) { delete book.town[k]; });
        for (var at = 0; at < 8; at++) book.put(at, made(at % 6, 20, 90, 90, at * 2));
        book.put(8, new M.Building(1, flush(25, 100, 100).concat([new M.Floor(0, 0, 84, 84, false)])));
        [[9, 0, 30, 100, 90, 19], [10, 3, 26, 70, 70, 14], [11, 0, 21, 90, 70, 2], [12, 1, 22, 80, 80, 8],
          [13, 5, 13, 60, 80, 6], [15, 4, 17, 90, 90, 7], [17, 2, 9, 100, 100, 3]].forEach(function (b) {
          book.put(b[0], made(b[1], b[2], b[3], b[4], b[5]));
        });
        game.leave();
        app.go("town");
        app.district = 1;
      }
      return this.state();
    },
  };

  // The pilot plays from inside the frame, before each step, as the Android pilot does.
  var stepBefore = G.step;
  G.step = function (seconds) {
    if (window.__matto.autoplay) window.__matto.autoplay();
    stepBefore.call(this, seconds);
  };
})();

})();
