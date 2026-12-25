(function () {
"use strict";
// config.js
// Flaminook Daily for the web. All files share the object M.
var M = {};

M.config = {
  // Where the page lives; the text that is shared ends with it.
  link: "https://ocean-games.github.io/flaminook/daily/",
  // The Android game, through our own site's forwarder, so no store address is written into this page.
  android: "https://ocean-games.github.io/flaminook/?daily",
  guide: "https://ocean-games.github.io/how-to-solve-star-battle/",
  // The service worker sw.js keeps the page's own files so that it opens offline. false takes it away again.
  worker: true,
  // Only tools/build.mjs --test sets this; it lets the browser checks move the clock and step frames by hand.
  test: false,
};

// js/random.js
// Kotlin's kotlin.random.Random (XorWow), bit for bit, so the boards and the noise in the sounds match the Android game.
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
    // XorWowRandom draws a number even for no bits at all, so nextInt(1) moves the generator on as in Kotlin.
    var v = this.nextInt();
    return bitCount === 0 ? 0 : v >>> (32 - bitCount);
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

// js/logic.js
// The boards of Flaminook: Stage, stageOf, Logic and Maker from GameRules.kt, line for line, so that the same seed
// gives the same board as the Android game. tools/check-rules.mjs compares them with the compiled Kotlin.
(function () {
  function bitCount(v) {
    v = v - ((v >>> 1) & 0x55555555);
    v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
    return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
  }

  function ctz(v) {
    return v === 0 ? 32 : 31 - Math.clz32(v & -v);
  }

  function Stage(o) {
    this.size = o.size;
    this.standing = o.standing;
    this.hard = o.hard;
    this.kinds = o.kinds === undefined ? 1 : o.kinds;
    this.needs = o.needs || 0;
    this.lilies = o.lilies || 0;
    this.giant = !!o.giant;
    this.river = !!o.river;
    this.look = !!o.look;
    this.tiny = !!o.tiny;
  }

  Stage.prototype.copy = function (o) {
    var s = new Stage(this);
    for (var k in o) s[k] = o[k];
    return s;
  };

  function stageOf(level) {
    switch (level) {
      case 0: return new Stage({ size: 8, standing: 2, hard: 3, kinds: 2 });
      case 1: return new Stage({ size: 4, standing: 2, hard: 0, tiny: true });
      case 2: return new Stage({ size: 5, standing: 2, hard: 0 });
      case 3: return new Stage({ size: 5, standing: 2, hard: 0, look: true });
      case 4: return new Stage({ size: 6, standing: 2, hard: 0 });
      case 5: return new Stage({ size: 7, standing: 2, hard: 0 });
    }
    var wave = Math.trunc((level - 6) / 5);
    var step = (level - 6) % 5;
    var row = Math.min(wave, 6);
    var stage = new Stage({
      size: [7, 8, 8, 8, 9, 9, 9][row] - (step === 0 ? 1 : 0),
      standing: step < 3 ? 3 : 2,
      hard: [3, 3, 4, 4, 4, 5, 5][row] - 2 + (step >= 2 ? 1 : 0) + (step >= 4 ? 1 : 0),
    });
    switch (wave) {
      case 0: return stage;
      case 1: return stage.copy({ lilies: 2 });
      case 2: return stage.copy({ kinds: 2, needs: 2 });
      case 3: return stage.copy({ kinds: 2, giant: true });
      case 4: return stage.copy({ kinds: 2, lilies: step % 2 === 1 ? 2 : 0 });
      case 5: return stage.copy({ kinds: 3, needs: 3 });
      case 6: return stage.copy({ kinds: 3, river: true });
      default:
        return stage.copy({ kinds: 3, needs: 1 + (level % 3), lilies: level % 2 === 0 ? 2 : 0, giant: level % 3 === 1, river: level % 3 === 2 });
    }
  }

  /** A finished board. A lagoon has the number of its bird's row, -1 is a water lily. */
  function Lagoons(n, lagoon, birds, given) {
    this.n = n;
    this.lagoon = lagoon;
    this.birds = birds;
    this.given = given;
  }

  /** What can be concluded from the standing birds. Every row is a mask of its columns. */
  function Logic(n) {
    this.n = n;
    this.all = (1 << n) - 1;
    this.cells = new Int32Array(n * n);
    this.open = new Int32Array(n);
    this.doneLagoons = 0;
    this.doneRows = 0;
    this.doneCols = 0;
    this.span = new Int32Array(n);
    this.who = new Int32Array(n);
    this.found = -1;
    this.byRow = false;
    this.claimers = 0;
    this.struck = new Int32Array(n);
    this.used = 0;
    this.lastSeen = -1;
  }

  var L = Logic.prototype;

  L.load = function (lagoon) {
    var n = this.n;
    this.cells.fill(0);
    for (var at = 0; at < lagoon.length; at++) if (lagoon[at] >= 0) this.cells[lagoon[at] * n + ((at / n) | 0)] |= 1 << at % n;
  };

  L.move = function (at, from, to) {
    var n = this.n;
    this.cells[from * n + ((at / n) | 0)] ^= 1 << at % n;
    this.cells[to * n + ((at / n) | 0)] ^= 1 << at % n;
  };

  L.size = function (lagoon) {
    var sum = 0;
    for (var r = 0; r < this.n; r++) sum += bitCount(this.cells[lagoon * this.n + r]);
    return sum;
  };

  /** Whether a lagoon still hangs together without one of its squares. */
  L.holdsWithout = function (at, lagoon, from) {
    var n = this.n, cells = this.cells, span = this.span;
    var row = (at / n) | 0;
    cells[lagoon * n + row] ^= 1 << at % n;
    span.fill(0);
    span[(from / n) | 0] = 1 << from % n;
    var grows = true;
    while (grows) {
      grows = false;
      for (var r = 0; r < n; r++) {
        var here = span[r];
        var wide = (here | (here << 1) | (here >> 1) | (r > 0 ? span[r - 1] : 0) | (r < n - 1 ? span[r + 1] : 0)) & cells[lagoon * n + r];
        if (wide !== here) { span[r] = wide; grows = true; }
      }
    }
    var holds = true;
    for (r = 0; r < n; r++) if (span[r] !== cells[lagoon * n + r]) holds = false;
    cells[lagoon * n + row] ^= 1 << at % n;
    return holds;
  };

  /** Opens every square the standing birds don't rule out. */
  L.stand = function (birds, standing, look) {
    if (look === undefined) look = true;
    var n = this.n;
    this.doneLagoons = standing;
    this.doneRows = standing;
    this.doneCols = 0;
    this.used = 0;
    for (var r = 0; r < n; r++) if (((standing >> r) & 1) === 1) this.doneCols |= 1 << birds[r];
    for (r = 0; r < n; r++) {
      if (((standing >> r) & 1) === 1) { this.open[r] = 0; continue; }
      var free = 0;
      for (var l = 0; l < n; l++) if (((standing >> l) & 1) === 0) free |= this.cells[l * n + r];
      this.open[r] = free & ~this.shadow(birds, standing, r, look);
    }
  };

  /** The squares of row r ruled out by birds of other rows. */
  L.shadow = function (birds, standing, r, look) {
    if (look === undefined) look = true;
    var n = this.n, all = this.all;
    var out = 0;
    for (var o = 0; o < n; o++) if (((standing >> o) & 1) === 1) out |= 1 << birds[o];
    if (r < n - 1 && ((standing >> (r + 1)) & 1) === 1) out |= this.around(birds[r + 1]);
    if (r > 0 && ((standing >> (r - 1)) & 1) === 1) {
      var c = birds[r - 1];
      out |= this.around(c);
      if (look) out |= birds[r] > c ? (2 << c) - 1 : all ^ ((1 << c) - 1);
    }
    return out & all;
  };

  L.around = function (c) {
    return ((7 << c) >> 1) & this.all;
  };

  /** Supposes a bird on a square, right or wrong. */
  L.suppose = function (at, lagoon) {
    var n = this.n;
    var r = (at / n) | 0;
    var c = at % n;
    this.doneRows |= 1 << r;
    this.doneCols |= 1 << c;
    this.doneLagoons |= 1 << lagoon;
    this.open[r] = 0;
    for (var o = 0; o < n; o++) this.open[o] = this.open[o] & ~(1 << c) & ~this.cells[lagoon * n + o];
    if (r > 0) this.open[r - 1] &= ~this.around(c);
    if (r < n - 1) this.open[r + 1] &= ~this.around(c);
  };

  L.close = function (at) {
    this.open[(at / this.n) | 0] &= ~(1 << at % this.n);
  };

  L.count = function (lagoon) {
    var n = this.n;
    var sum = 0;
    for (var r = 0; r < n; r++) {
      var here = this.open[r] & this.cells[lagoon * n + r];
      if (here !== 0) { sum += bitCount(here); this.lastSeen = r * n + ctz(here); }
    }
    return sum;
  };

  /** How many lagoons have just one open square. The first of them is found. */
  L.singles = function () {
    var sum = 0;
    for (var l = 0; l < this.n; l++) if (((this.doneLagoons >> l) & 1) === 0 && this.count(l) === 1) if (sum++ === 0) this.found = this.lastSeen;
    return sum;
  };

  /** A row or column with just one open square. */
  L.line = function () {
    var n = this.n;
    for (var r = 0; r < n; r++) if (((this.doneRows >> r) & 1) === 0 && bitCount(this.open[r]) === 1) {
      this.found = r * n + ctz(this.open[r]);
      this.byRow = true;
      return true;
    }
    var once = 0;
    var twice = 0;
    for (r = 0; r < n; r++) { twice |= once & this.open[r]; once |= this.open[r]; }
    var alone = once & ~twice & ~this.doneCols;
    if (alone === 0) return false;
    var c = ctz(alone);
    for (r = 0; r < n; r++) if (((this.open[r] >> c) & 1) === 1) this.found = r * n + c;
    this.byRow = false;
    return true;
  };

  /** As many lagoons as lines need all of those lines, so every other open square there goes. */
  L.claim = function (kinds) {
    var span = this.span, who = this.who;
    for (var size = 1; size <= kinds; size++) for (var way = 0; way <= 1; way++) {
      var rows = way === 0;
      var count = this.gather(rows);
      for (var i = 0; i < count; i++) {
        var a = span[i];
        if (size === 1) { if (bitCount(a) === 1 && this.strike(rows, a, 1 << who[i], 1)) return true; continue; }
        for (var j = i + 1; j < count; j++) {
          var b = a | span[j];
          if (bitCount(b) > size) continue;
          if (size === 2) { if (this.strike(rows, b, (1 << who[i]) | (1 << who[j]), 2)) return true; continue; }
          for (var k = j + 1; k < count; k++) {
            var c = b | span[k];
            if (bitCount(c) <= 3 && this.strike(rows, c, (1 << who[i]) | (1 << who[j]) | (1 << who[k]), 3)) return true;
          }
        }
      }
    }
    return false;
  };

  L.gather = function (rows) {
    var n = this.n;
    var count = 0;
    for (var l = 0; l < n; l++) if (((this.doneLagoons >> l) & 1) === 0) {
      var lines = 0;
      for (var r = 0; r < n; r++) {
        var here = this.open[r] & this.cells[l * n + r];
        if (here !== 0) lines |= rows ? 1 << r : here;
      }
      this.span[count] = lines;
      this.who[count++] = l;
    }
    return count;
  };

  L.strike = function (rows, lines, lagoons, size) {
    var n = this.n, all = this.all;
    var any = 0;
    for (var r = 0; r < n; r++) {
      var own = 0;
      for (var l = 0; l < n; l++) if (((lagoons >> l) & 1) === 1) own |= this.cells[l * n + r];
      this.struck[r] = this.open[r] & ~own & (rows ? (((lines >> r) & 1) === 1 ? all : 0) : lines);
      any |= this.struck[r];
    }
    if (any === 0) return false;
    for (r = 0; r < n; r++) this.open[r] &= ~this.struck[r];
    this.byRow = rows;
    this.claimers = lagoons;
    this.used |= 1 << size;
    return true;
  };

  /** The next bird, after as many claims as it takes, or -1. */
  L.next = function (kinds) {
    while (true) {
      if (this.singles() > 0 || this.line()) return this.found;
      if (!this.claim(kinds)) return -1;
    }
  };

  /** What went wrong once a bird is supposed: squares of a lagoon or line with nowhere left to stand, or of two lagoons that need one line. */
  L.conflict = function () {
    var n = this.n, all = this.all, self = this;
    for (var l = 0; l < n; l++) if (((this.doneLagoons >> l) & 1) === 0 && this.count(l) === 0) {
      var lag = l;
      return this.squares(function (r) { return self.cells[lag * n + r]; });
    }
    for (var r = 0; r < n; r++) if (((this.doneRows >> r) & 1) === 0 && this.open[r] === 0) {
      var row = r;
      return this.squares(function (it) { return it === row ? all : 0; });
    }
    var seen = this.doneCols;
    for (r = 0; r < n; r++) seen |= this.open[r];
    if (seen !== all) {
      var c = ctz(all & ~seen);
      return this.squares(function () { return 1 << c; });
    }
    for (var way = 0; way <= 1; way++) {
      var count = this.gather(way === 0);
      for (var i = 0; i < count; i++) for (var j = i + 1; j < count; j++) if (this.span[i] === this.span[j] && bitCount(this.span[i]) === 1) {
        var a = this.who[i], b = this.who[j];
        return this.squares(function (r) { return self.open[r] & (self.cells[a * n + r] | self.cells[b * n + r]); });
      }
    }
    return null;
  };

  L.squares = function (row) {
    var n = this.n;
    var out = [];
    for (var it = 0; it < n * n; it++) if (((row((it / n) | 0) >> (it % n)) & 1) === 1) out.push(it);
    return out;
  };

  var OFF = -3, NONE = -2, LILY = -1;

  function randomOrNull(list, random) {
    return list.length === 0 ? null : list[random.nextIntRange(0, list.length)];
  }

  function shuffledRange(from, until, random) {
    var list = [];
    for (var i = from; i < until; i++) list.push(i);
    return random.shuffle(list);
  }

  function countOf(array, value) {
    var sum = 0;
    for (var i = 0; i < array.length; i++) if (array[i] === value) sum++;
    return sum;
  }

  /** Builds a board from its solution, then trades squares between lagoons until it is as hard as its stage says. */
  function Maker(stage, random) {
    this.stage = stage;
    this.random = random;
    this.n = stage.size;
    this.full = (1 << this.n) - 1;
    this.logic = new Logic(this.n);
    this.lagoon = new Int32Array(this.n * this.n);
    this.birds = new Int32Array(this.n);
    this.given = 0;
    this.first = 0;
    this.hard = 0;
    this.worth = 0;
    this.good = false;
  }

  var K = Maker.prototype;

  K.make = function () {
    var n = this.n, stage = this.stage, random = this.random, logic = this.logic, lagoon = this.lagoon, birds = this.birds;
    var kept = null;
    var most = -2147483648;
    var left = 3000;
    while (left-- > 0) {
      if (!this.lay()) continue;
      logic.load(lagoon);
      if (!this.judge()) continue;
      var calm = 0;
      var now = this.worth;
      while (true) {
        if (now > most || this.good) { most = now; kept = new Lagoons(n, Array.from(lagoon), Array.from(birds), this.given); }
        if (this.good) return kept;
        if (stage.hard === 0 || left <= 0 || calm++ > 900) break;
        var at = random.nextIntRange(0, n * n);
        var from = lagoon[at];
        if (from < 0 || (birds[from] === at % n && from === ((at / n) | 0))) continue;
        var to = this.beside(at, random.nextIntRange(0, 4));
        if (to < 0 || to === from || this.fixed(from, -1) || this.fixed(to, 1)) continue;
        if (!logic.holdsWithout(at, from, from * n + birds[from])) continue;
        logic.move(at, from, to);
        left--;
        if (this.judge() && this.worth >= now) {
          lagoon[at] = to;
          if (this.worth > now) calm = 0;
          now = this.worth;
        } else {
          this.good = false;
          logic.move(at, from, to);
        }
      }
    }
    return kept || new Maker(stage.copy({ river: false, giant: false, lilies: 0, look: false }), random).make();
  };

  K.fixed = function (l, by) {
    var stage = this.stage, n = this.n;
    return l === this.first && (stage.river || (stage.giant && by < 0 && this.logic.size(l) <= Math.trunc((n * n) / 3)));
  };

  /** The lagoon of the square next to at, or OFF past the edge of the board. */
  K.beside = function (at, way) {
    var n = this.n, lagoon = this.lagoon;
    switch (way) {
      case 0: return at % n > 0 ? lagoon[at - 1] : OFF;
      case 1: return at % n < n - 1 ? lagoon[at + 1] : OFF;
      case 2: return at >= n ? lagoon[at - n] : OFF;
      default: return at < n * n - n ? lagoon[at + n] : OFF;
    }
  };

  /** Solves the board as a person would and says how close it is to what the stage asks for. */
  K.judge = function () {
    var n = this.n, stage = this.stage, logic = this.logic;
    this.hard = 0;
    var easy = 0;
    var plain = 0;
    var used = 0;
    var standing = this.given;
    while (standing !== this.full) {
      logic.stand(this.birds, standing);
      var singles = logic.singles();
      if (singles > 0) easy += singles;
      else {
        this.hard++;
        if (logic.next(stage.kinds) < 0) return false;
        used |= logic.used;
        if (logic.used === 0) plain++;
      }
      standing |= 1 << ((logic.found / n) | 0);
    }
    var needed = stage.needs === 0 || ((used >> stage.needs) & 1) === 1;
    this.good = this.hard === stage.hard && needed && (!stage.look || !this.solvesBlind());
    var small = 0;
    if (stage.hard > 0) for (var l = 0; l < n; l++) if (logic.size(l) < 3) small++;
    this.worth = -100 * Math.abs(this.hard - stage.hard) - (needed ? 0 : 60) - (this.hard < stage.hard ? easy * 4 : 0) - plain * 8 - small * 2;
    return true;
  };

  /** Whether it can also be solved by someone who never noticed where the birds look. */
  K.solvesBlind = function () {
    var standing = this.given;
    while (standing !== this.full) {
      this.logic.stand(this.birds, standing, false);
      if (this.logic.singles() === 0) return false;
      standing |= 1 << ((this.logic.found / this.n) | 0);
    }
    return true;
  };

  K.lay = function () {
    var self = this, n = this.n, stage = this.stage, random = this.random, lagoon = this.lagoon, birds = this.birds, logic = this.logic;
    lagoon.fill(NONE);
    birds.fill(-1);
    if (!this.seat(0, 0)) return false;
    for (var r = 0; r < n; r++) lagoon[r * n + birds[r]] = r;
    var standing = shuffledRange(0, n - 1, random).slice(0, stage.standing);
    this.given = standing.reduce(function (sum, r) { return sum | (1 << r); }, 0);
    this.first = standing[0];
    if (stage.river && !this.river()) return false;
    var lilies = stage.lilies;
    while (lilies > 0) {
      var at = random.nextIntRange(0, n * n);
      if (lagoon[at] === NONE) { lagoon[at] = LILY; lilies--; }
    }
    var rest0 = [];
    for (r = 0; r < n; r++) if (standing.indexOf(r) < 0) rest0.push(r);
    var turns = random.shuffle(rest0);
    var before = new Int32Array(n);
    function isOut(at, stand) {
      return ((stand >> ((at / n) | 0)) & 1) === 1 || ((logic.shadow(birds, stand, (at / n) | 0) >> (at % n)) & 1) === 1;
    }
    var stand = this.given;
    turns.forEach(function (r, index) {
      before[r] = stand;
      var size = stage.tiny && index === 0 ? 1 : 2 + random.nextIntRange(0, n);
      self.grow(r, size, false, function (at) { return isOut(at, before[r]); });
      stand |= 1 << r;
    });
    if (stage.giant) this.grow(this.first, Math.trunc((n * n) / 3) + 1, false, function () { return true; });
    var fillers = standing.filter(function (it) { return !stage.river || it !== self.first; });
    while (true) {
      var grew = 0;
      for (var f = 0; f < fillers.length; f++) if (this.grow(fillers[f], 2, true, function () { return true; })) grew++;
      if (grew === 0) break;
    }
    // A river cuts the board in two. Where no given bird can fill a part, the lagoons solved last can: most of it is ruled out by then.
    if (stage.river) for (var t = turns.length - 1; t >= 0; t--) {
      var tr = turns[t];
      this.grow(tr, n * n, false, function (at) { return isOut(at, before[tr]); });
    }
    var rest = true;
    while (rest) {
      rest = false;
      for (at = 0; at < lagoon.length; at++) if (lagoon[at] === NONE) {
        var ways = [];
        for (var w = 0; w <= 3; w++) {
          var b = this.beside(at, w);
          if (b >= 0 && !(stage.river && b === this.first)) ways.push(b);
        }
        var to = randomOrNull(ways, random);
        if (to === null) continue;
        if (stage.tiny && stage.hard === 0 && countOf(lagoon, to) === 1) continue;
        lagoon[at] = to;
        rest = true;
      }
    }
    if (lagoon.indexOf(NONE) >= 0) return false;
    if (stage.giant && countOf(lagoon, this.first) < Math.trunc((n * n) / 3)) return false;
    if (stage.tiny) {
      var any = false;
      for (var l = 0; l < n; l++) if (((this.given >> l) & 1) === 0 && countOf(lagoon, l) === 1) any = true;
      if (!any) return false;
    }
    return true;
  };

  /** One bird in each row and column, none touching the one above. */
  K.seat = function (r, taken) {
    var n = this.n, birds = this.birds;
    if (r === n) return true;
    var order = shuffledRange(0, n, this.random);
    for (var i = 0; i < order.length; i++) {
      var c = order[i];
      if (((taken >> c) & 1) === 0 && (r === 0 || Math.abs(c - birds[r - 1]) > 1)) {
        birds[r] = c;
        if (this.seat(r + 1, taken | (1 << c))) return true;
      }
    }
    return false;
  };

  K.grow = function (l, size, more, allows) {
    var n = this.n, lagoon = this.lagoon;
    var left = more ? size : size - countOf(lagoon, l);
    var grew = false;
    while (left > 0) {
      var options = [];
      for (var at = 0; at < lagoon.length; at++) {
        if (lagoon[at] !== NONE || !allows(at)) continue;
        if (this.beside(at, 0) === l || this.beside(at, 1) === l || this.beside(at, 2) === l || this.beside(at, 3) === l) options.push(at);
      }
      var pick = randomOrNull(options, this.random);
      if (pick === null) break;
      lagoon[pick] = l;
      grew = true;
      left--;
    }
    return grew;
  };

  /** One square wide, from the bird both ways to two edges. */
  K.river = function () {
    var self = this, n = this.n, lagoon = this.lagoon, first = this.first;
    var start = first * n + this.birds[first];
    function edges(at) {
      return (at < n ? 1 : 0) | (at >= n * n - n ? 2 : 0) | (at % n === 0 ? 4 : 0) | (at % n === n - 1 ? 8 : 0);
    }
    var length = 1;
    var reached = 0;
    for (var rep = 0; rep < 2; rep++) {
      var at = start;
      while ((edges(at) & ~reached) === 0 || ((edges(at) & ~reached) !== 0 && reached === 0 && length < Math.trunc(n / 2))) {
        var candidates = [at - 1, at + 1, at - n, at + n];
        var options = [];
        for (var way = 0; way < 4; way++) {
          if (self.beside(at, way) !== NONE) continue;
          var to = candidates[way];
          var touching = 0;
          for (var w = 0; w <= 3; w++) if (self.beside(to, w) === first) touching++;
          if (touching === 1) options.push(to);
        }
        var next = randomOrNull(options, this.random);
        if (next === null) return false;
        lagoon[next] = first;
        at = next;
        length++;
      }
      reached |= edges(at);
    }
    return length >= n;
  };

  /** The board of a level of the Android game, or of its own daily lagoon when the level is 0. */
  function lagoonsOf(level, variant) {
    var seed = level === 0 ? 7000003 + variant * 131 : level * 9176 + 5 + variant * 1000003;
    return new Maker(stageOf(level), M.KRandom.fromLong(seed)).make();
  }

  function makeWith(stage, seed) {
    return new Maker(stage, M.KRandom.fromLong(seed)).make();
  }

  M.bitCount = bitCount;
  M.ctz = ctz;
  M.Stage = Stage;
  M.stageOf = stageOf;
  M.Lagoons = Lagoons;
  M.Logic = Logic;
  M.lagoonsOf = lagoonsOf;
  M.makeWith = makeWith;
})();

// js/rules.js
// The rules of a round of Flaminook, from GameRules.kt: crosses, double-tap or hold to place, hops, slips and hearts,
// hints, the call, clearing with undo, the clock and the pilot that plays like a person. Times are 32-bit floats as in Kotlin,
// so tools/check-rules.mjs can compare every step with the compiled original.
(function () {
  var f = Math.fround;
  var DOUBLE = f(0.3);
  var CROSS = 1;
  var CLEAR = 2;
  var MAX_FLOAT = f(3.4028234663852886e38);

  function Rules() {
    this.phase = "Ready";
    this.level = 1;
    this.points = 0;
    this.day = 0;
    this.hold = false;
    this.shows = false;
    this.lookAt = 0; this.downAt = 0; this.hintAt = 0; this.aim = 0; this.thinks = 0;
    this.logic = new M.Logic(1);
    this.fresh(M.lagoonsOf(1, 0));
    this.phase = "Ready";
  }

  var R = Rules.prototype;

  Object.defineProperty(R, "n", { get: function () { return this.board.n; } });
  Object.defineProperty(R, "daily", { get: function () { return this.level === 0; } });
  Object.defineProperty(R, "score", { get: function () { return this.daily ? 0 : this.points; } });
  Object.defineProperty(R, "looking", { get: function () { return this.lookRow >= 0 && f(this.now - this.lookAt) < 2; } });

  R.fresh = function (next) {
    this.board = next;
    var n = next.n;
    if (this.logic.n !== n) this.logic = new M.Logic(n);
    this.logic.load(next.lagoon);
    this.given = next.given;
    this.standing = this.given;
    this.crosses = new Array(n * n).fill(false);
    this.noted = new Array(n * n).fill(false);
    this.wiped = new Array(n * n).fill(false);
    this.crossAt = new Array(n * n).fill(-9);
    this.landAt = new Array(n).fill(-9);
    this.hearts = 3; this.hints = 3; this.calls = 1; this.undoLeft = 0; this.hint = null;
    this.points = 0; this.chain = 0; this.clock = 0; this.touched = false;
    this.now = 0; this.lookRow = -1; this.hopCell = -1; this.hopAt = -9; this.blame = -1; this.slipCell = -1; this.slipAt = -9; this.reason = [];
    this.endedAt = 0; this.lastRow = -1; this.lastGain = 0;
    this.moves = 0; this.crossed = 0; this.cleared = 0; this.finds = 0; this.looks = 0; this.hops = 0; this.slips = 0; this.row = 0;
    this.down = false; this.mode = 0; this.downCell = -1; this.atCell = -1; this.tapCell = -1; this.tapAt = -9; this.lastMove = 0; this.sweptAt = -9;
    this.aimFor = -1;
    this.phase = "Playing";
  };

  R.start = function (level, seed) {
    this.level = Math.max(0, level);
    this.day = this.daily ? seed : 0;
    this.fresh(M.lagoonsOf(this.level, this.day));
  };

  /** A board made elsewhere, played as a daily: the clock instead of points. */
  R.startBoard = function (board, day) {
    this.level = 0;
    this.day = day;
    this.fresh(board);
  };

  R.stands = function (r) { return ((this.standing >> r) & 1) === 1; };
  R.birdOn = function (at) { var n = this.n; return at >= 0 && this.stands((at / n) | 0) && this.board.birds[(at / n) | 0] === at % n; };

  /** Which side the bird of a row looks to: -1 left, 1 right, 0 towards the player. */
  R.side = function (r) { return r === this.n - 1 ? 0 : Math.sign(this.board.birds[r + 1] - this.board.birds[r]); };

  /** Whether the bird of row r leaves no room on a square. */
  R.rulesOut = function (r, at) {
    var n = this.n;
    var y = (at / n) | 0;
    var x = (at % n) - this.board.birds[r];
    return this.board.lagoon[at] === r || y === r || x === 0 || (Math.abs(y - r) <= 1 && Math.abs(x) <= 1) || (y === r + 1 && x * this.side(r) < 0);
  };

  R.ruledOut = function (at) {
    if (this.board.lagoon[at] < 0) return true;
    for (var r = 0; r < this.n; r++) if (this.stands(r) && this.rulesOut(r, at)) return true;
    return false;
  };

  /** The squares a bird looks towards where the next one may stand. */
  R.glow = function (r) {
    var n = this.n;
    if (r >= n - 1) return [];
    var out = [];
    for (var c = 0; c < n; c++) {
      var at = (r + 1) * n + c;
      if ((c - this.board.birds[r]) * this.side(r) > 0 && (this.birdOn(at) || !this.ruledOut(at))) out.push(at);
    }
    return out;
  };

  R.step = function (seconds) {
    seconds = f(seconds);
    this.now = f(this.now + seconds);
    if (this.phase !== "Playing") return;
    if (this.touched) this.clock = f(this.clock + seconds);
    this.undoLeft = Math.max(0, f(this.undoLeft - seconds));
    if (this.hold && this.down && this.mode !== 0 && f(this.now - this.downAt) >= f(0.4)) { this.mode = 0; this.place(this.downCell); }
  };

  /** A move as in kit/Rules.kt: { tap: [x, y] }, { drag: [x, y] }, { lift: true } or { press: "Hint" }, with places as fractions of the board. */
  R.play = function (move) {
    if (this.phase !== "Playing") return;
    if (move.tap) { this.touch(this.cell(move.tap[0], move.tap[1])); this.lift(); }
    else if (move.drag) { if (this.down) this.drag(this.cell(move.drag[0], move.drag[1])); else this.touch(this.cell(move.drag[0], move.drag[1])); }
    else if (move.lift) this.lift();
    // Only in the browser: Enter places a flamingo on the square of the keyboard's cursor, as a double tap does.
    else if (move.place) { this.lift(); this.place(this.cell(move.place[0], move.place[1])); }
    else if (move.press) { if (!this.press(move.press)) return; }
    else return;
    this.touched = true;
    this.lastMove = this.now;
    this.moves++;
  };

  R.cell = function (x, y) {
    var n = this.n;
    var row = Math.min(n - 1, Math.max(0, Math.trunc(f(f(y) * n))));
    var col = Math.min(n - 1, Math.max(0, Math.trunc(f(f(x) * n))));
    return row * n + col;
  };

  R.lift = function () { this.down = false; this.mode = 0; };

  R.touch = function (at) {
    var n = this.n;
    this.down = true;
    this.downAt = this.now;
    this.downCell = at;
    this.atCell = at;
    this.mode = 0;
    if (this.hint && this.hint.lit.indexOf(at) < 0) this.hint = null;
    if (this.birdOn(at)) {
      this.tapCell = -1;
      if (f(this.now - this.landAt[(at / n) | 0]) > DOUBLE) { this.lookRow = (at / n) | 0; this.lookAt = this.now; this.looks++; }
      return;
    }
    if (!this.hold && this.tapCell === at && f(this.now - this.tapAt) <= DOUBLE) return this.place(at);
    this.tapCell = at;
    this.tapAt = this.now;
    if (this.board.lagoon[at] < 0) return;
    this.mode = this.crosses[at] ? CLEAR : CROSS;
    this.mark(at);
  };

  R.drag = function (at) {
    var n = this.n;
    if (this.mode === 0 || at === this.atCell) return;
    var dy = ((at / n) | 0) - ((this.atCell / n) | 0);
    var dx = (at % n) - (this.atCell % n);
    var steps = Math.max(Math.abs(dy), Math.abs(dx));
    for (var i = 1; i <= steps; i++) {
      var y = ((this.atCell / n) | 0) + roundToInt(f(f(dy * i) / f(steps)));
      var x = (this.atCell % n) + roundToInt(f(f(dx * i) / f(steps)));
      var to = y * n + x;
      if (this.board.lagoon[to] >= 0 && !this.birdOn(to) && this.crosses[to] === (this.mode === CLEAR)) this.mark(to);
    }
    this.atCell = at;
    this.tapCell = -1;
    this.downAt = MAX_FLOAT;
    this.sweptAt = this.now;
  };

  // Kotlin's Float.roundToInt rounds halves up, towards positive infinity, as Math.round does.
  function roundToInt(v) { return Math.round(v); }

  R.mark = function (at) {
    this.crosses[at] = !this.crosses[at];
    this.crossAt[at] = this.now;
    if (this.crosses[at]) this.crossed++;
    else this.cleared++;
  };

  R.place = function (at) {
    var n = this.n;
    this.tapCell = -1;
    if (this.birdOn(at)) return;
    if (this.ruledOut(at)) {
      if (this.board.lagoon[at] >= 0) this.crosses[at] = true;
      this.hopCell = at;
      this.hopAt = this.now;
      this.blame = -1;
      for (var r = 0; r < n; r++) if (this.stands(r) && this.rulesOut(r, at)) { this.blame = r; break; }
      this.hops++;
    } else if (this.board.birds[(at / n) | 0] === at % n) {
      this.lastGain = 100 + 20 * this.chain++;
      this.points += this.lastGain;
      this.row = this.chain;
      this.land((at / n) | 0);
    } else {
      this.crosses[at] = true;
      this.slipCell = at;
      this.slipAt = this.now;
      this.reason = this.why(at);
      this.hint = null;
      this.chain = 0;
      this.hearts--;
      this.slips++;
      if (this.hearts === 0) this.end("Lost");
    }
  };

  R.land = function (r) {
    var n = this.n;
    var at = r * n + this.board.birds[r];
    this.standing |= 1 << r;
    this.crosses[at] = false;
    this.landAt[r] = this.now;
    this.lastRow = r;
    this.lookRow = -1;
    this.slipCell = -1;
    this.hint = null;
    this.finds++;
    if (this.standing === (1 << n) - 1) {
      this.points += 150 * this.hearts;
      this.end("Won");
    }
  };

  R.end = function (how) {
    this.phase = how;
    this.endedAt = this.now;
    this.undoLeft = 0;
    this.lookRow = -1;
    this.lift();
  };

  /** The squares that show why no bird can stand there: a lagoon or line left without room, or two lagoons that need the same line. */
  R.why = function (at) {
    var n = this.n, logic = this.logic, lagoon = this.board.lagoon;
    logic.stand(this.board.birds, this.standing);
    logic.suppose(at, lagoon[at]);
    for (var i = 0; i < n * n; i++) {
      var conflict = logic.conflict();
      if (conflict) return conflict;
      if (logic.singles() > 0 || logic.line()) logic.suppose(logic.found, lagoon[logic.found]);
      else if (!logic.claim(3)) {
        var out = [];
        for (var it = 0; it < lagoon.length; it++) if (lagoon[it] === lagoon[at]) out.push(it);
        return out;
      }
    }
    return [at];
  };

  R.press = function (label) {
    var n = this.n;
    switch (label) {
      case "Clear":
        if (this.crosses.indexOf(true) < 0) return false;
        this.wiped = this.crosses.slice();
        this.crosses.fill(false);
        this.cleared++;
        this.undoLeft = 4;
        break;
      case "Undo":
        if (this.undoLeft <= 0) return false;
        for (var at = 0; at < this.wiped.length; at++) if (this.wiped[at] && !this.birdOn(at)) { this.crosses[at] = true; this.crossAt[at] = this.now; }
        this.crossed++;
        this.undoLeft = 0;
        break;
      case "Call":
        if (this.calls === 0) return false;
        this.calls--;
        this.chain = 0;
        this.row = 0;
        this.lastGain = 0;
        this.land((this.goal() / n) | 0);
        break;
      case "Hint":
        if (this.hints === 0 || (this.hint !== null && f(this.now - this.hintAt) < 2)) return false;
        this.hintAt = this.now;
        this.hints--;
        this.chain = 0;
        this.lookRow = -1;
        this.hint = this.explain();
        break;
      default:
        return false;
    }
    this.tapCell = -1;
    return true;
  };

  R.explain = function () {
    var n = this.n, logic = this.logic, board = this.board;
    var hidden = -1;
    for (var r = 0; r < n; r++) if (this.crosses[r * n + board.birds[r]]) { hidden = r; break; }
    if (hidden >= 0) {
      var spot = hidden * n + board.birds[hidden];
      this.crosses[spot] = false;
      return { text: "This cross hid a flamingo, so it\u2019s gone.", lit: [spot] };
    }
    logic.stand(board.birds, this.standing);
    for (var at = 0; at < this.crosses.length; at++) if (this.crosses[at] || this.noted[at]) logic.close(at);
    if (logic.singles() > 0) {
      var lagoon = board.lagoon[logic.found];
      var lit = [];
      for (at = 0; at < board.lagoon.length; at++) if (board.lagoon[at] === lagoon && (at === logic.found || this.crosses[at])) lit.push(at);
      return { text: "Only one square is left in this lagoon. A flamingo belongs there.", lit: lit };
    }
    if (logic.line()) return { text: "Only one square is left in this " + (logic.byRow ? "row" : "column") + ". A flamingo belongs there.", lit: [logic.found] };
    var before = Array.from(logic.open);
    if (!logic.claim(3)) return { text: "A flamingo belongs here.", lit: [this.goal()] };
    var out = logic.squares(function (it) { return logic.struck[it]; });
    var self = this;
    out.forEach(function (it) { self.noted[it] = true; });
    var line = logic.byRow ? "row" : "column";
    var text;
    switch (M.bitCount(logic.claimers)) {
      case 1: text = "This lagoon needs the whole " + line + ". No other bird fits there."; break;
      case 2: text = "These two lagoons need both " + line + "s. No other bird fits there."; break;
      default: text = "These three lagoons need all three " + line + "s. No other bird fits there.";
    }
    var also = logic.squares(function (it) { return before[it]; }).filter(function (it) { return ((logic.claimers >> board.lagoon[it]) & 1) === 1; });
    return { text: text, lit: out.concat(also) };
  };

  /** The next bird someone would find by thinking. */
  R.goal = function () {
    var n = this.n;
    if (this.aimFor !== this.standing) {
      this.logic.stand(this.board.birds, this.standing);
      var easy = this.logic.singles() > 0;
      var found = this.logic.next(3);
      if (found >= 0) this.aim = found;
      else {
        var r = 0;
        while (this.stands(r)) r++;
        this.aim = r * n + this.board.birds[r];
      }
      this.thinks = easy ? f(0.55) : f(1.2);
      this.aimFor = this.standing;
    }
    return this.aim;
  };

  /** What a good player would do this moment, or null to wait. Used by the checks to play whole rounds. */
  R.best = function () {
    var n = this.n;
    if (this.phase !== "Playing") return null;
    if (this.shows && this.down && this.mode === CROSS) {
      if (f(this.now - this.lastMove) < f(0.05)) return null;
      return this.atCell % n < n - 1 && this.free(this.atCell + 1)
        ? { drag: [f(f((this.atCell % n) + 1.5) / n), f(f(((this.atCell / n) | 0) + 0.5) / n)] }
        : { lift: true };
    }
    if (this.down) return this.hold && this.mode !== 0 && f(this.now - this.downAt) < f(0.45) ? null : { lift: true };
    if (this.shows) { var s = this.sweep(); if (s) return s; }
    var to = this.shows && this.looking && this.lookRow < n - 1 && !this.stands(this.lookRow + 1)
      ? (this.lookRow + 1) * n + this.board.birds[this.lookRow + 1]
      : this.goal();
    if (this.tapCell !== to || f(this.now - this.tapAt) > DOUBLE) if (f(this.now - this.lastMove) < (this.shows ? f(0.45) : this.thinks)) return null;
    var place = [f(f((to % n) + 0.5) / n), f(f(((to / n) | 0) + 0.5) / n)];
    if (this.hold) return { drag: place };
    return { tap: place };
  };

  R.free = function (at) {
    return this.board.lagoon[at] >= 0 && !this.birdOn(at) && !this.crosses[at] && this.ruledOut(at);
  };

  R.sweep = function () {
    var n = this.n;
    var latest = -Infinity;
    for (var i = 0; i < this.landAt.length; i++) latest = Math.max(latest, this.landAt[i]);
    if (this.looking || this.sweptAt > latest || f(this.now - this.lastMove) < f(0.25)) return null;
    var from = -1, most = -1;
    for (var at = 0; at < n * n; at++) {
      if (!(at % n < n - 2 && this.free(at) && this.free(at + 1) && this.free(at + 2))) continue;
      var run = 0;
      for (var c = at % n; c < n && this.free(((at / n) | 0) * n + c); c++) run++;
      if (run > most) { most = run; from = at; }
    }
    if (from < 0) return null;
    return { drag: [f(f((from % n) + 0.5) / n), f(f(((from / n) | 0) + 0.5) / n)] };
  };

  /** The round as plain data, to go on with it after the page was closed. Null once it's over. */
  R.save = function () {
    if (this.phase !== "Playing") return null;
    var b = this.board;
    return {
      level: this.level, day: this.day, n: b.n, lagoon: b.lagoon.slice(), birds: b.birds.slice(), boardGiven: b.given,
      given: this.given, standing: this.standing,
      crosses: this.crosses.map(function (c) { return c ? 1 : 0; }).join(""), noted: this.noted.map(function (c) { return c ? 1 : 0; }).join(""),
      hearts: this.hearts, hints: this.hints, calls: this.calls, chain: this.chain, points: this.points, clock: this.clock, touched: this.touched,
    };
  };

  R.load = function (s) {
    var next = new M.Lagoons(s.n, s.lagoon.slice(), s.birds.slice(), s.boardGiven);
    this.level = s.level;
    this.day = s.day;
    this.fresh(next);
    this.given = s.given;
    this.standing = s.standing;
    for (var at = 0; at < this.crosses.length; at++) { this.crosses[at] = s.crosses[at] === "1"; this.noted[at] = s.noted[at] === "1"; }
    this.hearts = s.hearts; this.hints = s.hints; this.calls = s.calls; this.chain = s.chain; this.points = s.points;
    this.clock = f(s.clock);
    this.touched = !!s.touched;
  };

  M.Rules = Rules;
})();

// js/daily.js
// The daily puzzle: which board belongs to a date, the streak and the text to share. Everything is worked out in the page
// from the local calendar date, so everybody gets the same board on the same day without a server.
(function () {
  var FIRST = Date.UTC(2026, 11, 26);
  var DAY = 86400000;
  var Stage = M.Stage;

  // From Monday to Sunday the boards grow and ask for more. Saturday's is the Android game's own daily lagoon.
  var tiers = [
    new Stage({ size: 6, standing: 2, hard: 1 }),
    new Stage({ size: 7, standing: 2, hard: 1 }),
    new Stage({ size: 7, standing: 2, hard: 2 }),
    new Stage({ size: 8, standing: 2, hard: 2 }),
    new Stage({ size: 8, standing: 2, hard: 3 }),
    new Stage({ size: 8, standing: 2, hard: 3, kinds: 2 }),
    new Stage({ size: 9, standing: 2, hard: 4, kinds: 2 }),
  ];
  var names = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

  /** The number of the puzzle of a local date: 26 December 2026 is number 1. */
  function dayOf(date) {
    return Math.round((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - FIRST) / DAY) + 1;
  }

  /** Monday is 0 and Sunday 6, counted on the calendar date of the puzzle, not the clock of the device. */
  function weekdayOf(day) {
    return (new Date(FIRST + (day - 1) * DAY).getUTCDay() + 6) % 7;
  }

  // The first week climbs from the easiest board one step a day, so that nobody's first puzzle is a Sunday one.
  function tierOf(day) {
    return Math.max(0, Math.min(weekdayOf(day), day - 1));
  }

  function seedOf(day, variant) {
    return 9000011 + day * 131 + variant * 1000003;
  }

  /** How a person would solve it, as the Maker judges it: the steps without a lagoon down to one square, and the claims used. */
  function measure(board, kinds) {
    var n = board.n;
    var full = (1 << n) - 1;
    var logic = new M.Logic(n);
    logic.load(board.lagoon);
    var hard = 0;
    var used = 0;
    var standing = board.given;
    while (standing !== full) {
      logic.stand(board.birds, standing);
      if (logic.singles() === 0) {
        hard++;
        if (logic.next(kinds) < 0) return null;
        used |= logic.used;
      }
      standing |= 1 << ((logic.found / n) | 0);
    }
    return { hard: hard, used: used };
  }

  /**
   * How many ways there are to stand one flamingo in every row, column and lagoon, none on a lily and none touching,
   * with the birds that stand at the start where they are and the next bird on the side they look to. Stops at [limit].
   */
  function solutions(board, limit) {
    var n = board.n;
    var given = board.given;
    var birds = board.birds;
    var cols = new Int32Array(n);
    var count = 0;
    function side(r) {
      return Math.sign(birds[r + 1] - birds[r]);
    }
    function seat(r, usedCols, usedLagoons) {
      if (count >= limit) return;
      if (r === n) { count++; return; }
      for (var c = 0; c < n; c++) {
        if ((usedCols >> c) & 1) continue;
        if ((given >> r) & 1 && c !== birds[r]) continue;
        var l = board.lagoon[r * n + c];
        if (l < 0 || (usedLagoons >> l) & 1) continue;
        if (r > 0 && Math.abs(c - cols[r - 1]) <= 1) continue;
        if (r > 0 && (given >> (r - 1)) & 1 && Math.sign(c - cols[r - 1]) !== side(r - 1)) continue;
        cols[r] = c;
        seat(r + 1, usedCols | (1 << c), usedLagoons | (1 << l));
      }
    }
    seat(0, 0, 0);
    return count;
  }

  function accepts(board, stage) {
    var m = measure(board, stage.kinds);
    if (!m || m.hard !== stage.hard) return false;
    if (stage.needs > 0 && ((m.used >> stage.needs) & 1) === 0) return false;
    return solutions(board, 2) === 1;
  }

  var made = {};

  /** The board of a day: the first variant that is as hard as its weekday asks and has exactly one solution. */
  function boardOf(day) {
    day = Math.max(1, day);
    if (made[day]) return made[day];
    var stage = tiers[tierOf(day)];
    var board = null;
    var variant = 0;
    for (; variant < 40; variant++) {
      board = M.makeWith(stage, seedOf(day, variant));
      if (accepts(board, stage)) break;
    }
    made[day] = { day: day, board: board, variant: variant, tier: tierOf(day) };
    return made[day];
  }

  /** The board to try before puzzle 1 opens: as easy as day 1's, from a seed no numbered day uses, so it gives none away. */
  function practice() {
    if (made.practice) return made.practice;
    var stage = tiers[0];
    var board = null;
    var variant = 0;
    for (; variant < 40; variant++) {
      board = M.makeWith(stage, seedOf(0, variant));
      if (accepts(board, stage)) break;
    }
    made.practice = { day: 0, board: board, variant: variant, tier: 0 };
    return made.practice;
  }

  /** Days in a row solved, ending today, or yesterday while today's is still open. */
  function streakOf(solved, today) {
    var day = solved[today] ? today : today - 1;
    var streak = 0;
    while (solved[day]) { streak++; day--; }
    return streak;
  }

  function clockText(seconds) {
    var s = Math.max(0, Math.floor(seconds));
    var h = Math.floor(s / 3600);
    var m = Math.floor((s % 3600) / 60);
    var rest = s % 60;
    return (h > 0 ? h + ":" + (m < 10 ? "0" : "") : "") + m + ":" + (rest < 10 ? "0" : "") + rest;
  }

  /** The width of a day's board: its weekday's, and smaller in the first week. */
  function sizeOf(day) {
    return tiers[tierOf(Math.max(1, day))].size;
  }

  /** A day's weekday and board size, as "Monday 6×6". */
  function labelOf(day) {
    var n = sizeOf(day);
    return names[weekdayOf(day)] + " " + n + "\u00D7" + n;
  }

  /**
   * The result as words and emoji, with nothing in it that gives the board away. A puzzle played after its day says so,
   * and has no streak, because only puzzles solved on their day count for one.
   */
  function shareText(result, link) {
    var lost = 3 - result.hearts;
    var mistakes = lost === 0 ? "no mistakes" : lost === 1 ? "1 mistake" : lost + " mistakes";
    // After a lost try the hearts tell only of the last one, so "no mistakes" would not be true.
    var line = clockText(result.seconds) + ", " + (result.tries > 1 ? "solved on try " + result.tries : mistakes);
    if (result.streak > 1 && !result.later) line += ", streak " + result.streak;
    var marks = "";
    for (var i = 0; i < 3; i++) marks += i < result.hearts ? "\u2764\uFE0F" : "\uD83E\uDD0D";
    for (i = 0; i < result.hints; i++) marks += (i === 0 ? " " : "") + "\uD83D\uDCA1";
    if (result.calls > 0) marks += " \uD83D\uDCE3";
    var head = "Flaminook Daily #" + result.day + " \uD83E\uDDA9 " + labelOf(result.day) + (result.later ? ", played later" : "");
    return head + "\n" + line + "\n" + marks + "\n" + link;
  }

  /** The local midnight after a moment, when the next puzzle starts. */
  function nextMidnight(now) {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  }

  M.Daily = {
    tiers: tiers,
    names: names,
    dayOf: dayOf,
    weekdayOf: weekdayOf,
    tierOf: tierOf,
    sizeOf: sizeOf,
    labelOf: labelOf,
    seedOf: seedOf,
    measure: measure,
    solutions: solutions,
    accepts: accepts,
    boardOf: boardOf,
    practice: practice,
    streakOf: streakOf,
    clockText: clockText,
    shareText: shareText,
    nextMidnight: nextMidnight,
  };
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
    background: argb(0xffddf3ff),
    surface: argb(0xffffffff),
    ink: argb(0xff16306b),
    muted: argb(0xff46608f),
    accent: argb(0xffd81b66),
    accent2: argb(0xff1464e0),
    onAccent: argb(0xffffffff),
  };
})();

// js/pen.js
// The flamingo, its head and the foam it lands in, from Flamingo.kt. Everything is drawn in a square one unit wide,
// so the same strokes serve a bird on the board, a head in the counter and the pictures on the rule cards.
(function () {
  var argb = M.color.argb;
  var K = {
    Hot: argb(0xffff4c97),
    HotDark: argb(0xffd81b66),
    HotDeep: argb(0xff9e0f49),
    HotLight: argb(0xffff93c4),
    Navy: argb(0xff16306b),
    Royal: argb(0xff1f45c4),
    White: argb(0xffffffff),
    Bill: argb(0xffffe9d6),
  };
  var TAU = Math.PI * 2;

  /** A colour as CSS, with its alpha multiplied by [a]. */
  function rgba(c, a) {
    var alpha = c[3] * (a === undefined ? 1 : a);
    return "rgba(" + Math.round(c[0]) + "," + Math.round(c[1]) + "," + Math.round(c[2]) + "," + Math.max(0, Math.min(1, alpha)).toFixed(3) + ")";
  }

  function oval(g, x, y, w, h, color) {
    g.fillStyle = color;
    g.beginPath();
    g.ellipse(x + w / 2, y + h / 2, Math.abs(w / 2), Math.abs(h / 2), 0, 0, TAU);
    g.fill();
  }

  function circle(g, r, x, y, color) {
    g.fillStyle = color;
    g.beginPath();
    g.arc(x, y, Math.max(0, r), 0, TAU);
    g.fill();
  }

  function line(g, x1, y1, x2, y2, width, color) {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(x1, y1);
    g.lineTo(x2, y2);
    g.stroke();
  }

  function stroke(g, path, color, width) {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.lineCap = "round";
    g.lineJoin = "round";
    g.stroke(path);
  }

  var DEEP = rgba(K.HotDeep), DARK = rgba(K.HotDark), HOT = rgba(K.Hot), LIGHT = rgba(K.HotLight), NAVY = rgba(K.Navy), BILL = rgba(K.Bill);

  /**
   * A flamingo whose square has its corner at x, y and is [size] wide. [turn] goes from -1, looking left, over 0,
   * towards the player, to 1. The options are wings, lift, sad, open, squash, foam, tilt (degrees), alpha and up.
   */
  function flamingo(g, x, y, size, turn, o) {
    o = o || {};
    var alpha = o.alpha === undefined ? 1 : o.alpha;
    if (alpha <= 0) return;
    g.save();
    g.translate(x, y);
    g.scale(size, size);
    g.globalAlpha *= Math.min(1, alpha);
    if (o.foam !== false) {
      oval(g, 0.2, 0.86, 0.6, 0.13, rgba(K.Navy, 0.16));
      oval(g, 0.22, 0.84, 0.56, 0.12, "rgba(255,255,255,0.95)");
      oval(g, 0.3, 0.865, 0.4, 0.07, "#BDE9FF");
    }
    var squash = o.squash || 0;
    g.translate(0, -(o.up || 0));
    if (o.tilt) {
      g.translate(0.5, 0.9);
      g.rotate((o.tilt * Math.PI) / 180);
      g.translate(-0.5, -0.9);
    }
    if (squash) {
      g.translate(0.5, 0.92);
      g.scale(1 + squash * 0.5, 1 - squash);
      g.translate(-0.5, -0.92);
    }
    body(g, turn, o.wings || 0, o.lift || 0, o.sad || 0, o.open === undefined ? 1 : o.open);
    g.restore();
  }

  function body(g, turn, wings, lift, sad, open) {
    var side = turn < 0 ? -1 : 1;
    var away = Math.abs(turn);
    var bx = 0.5 - 0.07 * turn;
    var hx = 0.5 + 0.1 * turn;
    var hy = 0.27 + 0.16 * sad;
    var leg = new Path2D();
    leg.moveTo(0.48, 0.76);
    leg.lineTo(0.48, 0.9);
    leg.moveTo(0.56, 0.76);
    leg.lineTo(0.6 + side * (0.02 + 0.13 * lift), 0.83 - 0.06 * lift);
    leg.lineTo(0.55 + side * 0.2 * lift, 0.86 - 0.02 * lift);
    stroke(g, leg, DEEP, 0.095);
    stroke(g, leg, LIGHT, 0.06);
    if (wings > 0.02) for (var way = -1; way <= 1; way += 2) wing(g, bx, way, wings);
    // The body: a dark rim, a darker foot, the plump middle, and light from above.
    oval(g, bx - 0.275, 0.445, 0.55, 0.385, DEEP);
    oval(g, bx - 0.255, 0.465, 0.51, 0.345, DARK);
    oval(g, bx - 0.25, 0.46, 0.5, 0.305, HOT);
    if (away > 0.3 && wings <= 0.02) {
      var folded = new Path2D();
      folded.moveTo(bx + side * 0.09, 0.55);
      folded.bezierCurveTo(bx - side * 0.02, 0.47, bx - side * 0.2, 0.49, bx - side * 0.29, 0.56);
      folded.bezierCurveTo(bx - side * 0.2, 0.72, bx + side * 0.04, 0.75, bx + side * 0.09, 0.55);
      g.fillStyle = DARK;
      g.fill(folded);
      stroke(g, folded, LIGHT, 0.03);
    }
    oval(g, bx - 0.13, 0.475, 0.26, 0.06, "rgba(255,255,255,0.35)");
    var neck = new Path2D();
    neck.moveTo(0.5 + 0.1 * turn, 0.63);
    neck.bezierCurveTo(0.5 + 0.27 * turn, 0.55, 0.5 - 0.13 * turn, 0.45, hx - 0.02 * turn, hy + 0.03);
    stroke(g, neck, DEEP, 0.225);
    circle(g, 0.188, hx, hy, DEEP);
    stroke(g, neck, HOT, 0.18);
    stroke(g, neck, LIGHT, 0.045);
    // The bill of the far side goes behind the head, so it's drawn before it only when it points away from the middle.
    var bill = new Path2D();
    bill.moveTo(hx + 0.12 * turn, hy + 0.055);
    bill.lineTo(hx + 0.245 * turn, hy + 0.075);
    bill.lineTo(hx + 0.275 * turn, hy + 0.165);
    if (away > 0.5) drawBill(g, bill, hx, hy, turn);
    circle(g, 0.17, hx, hy + 0.004, DARK);
    circle(g, 0.162, hx, hy - 0.006, HOT);
    oval(g, hx - 0.09, hy - 0.15, 0.18, 0.065, "rgba(255,255,255,0.45)");
    var apart = 0.078 * (1 - away);
    var big = 0.078 + 0.022 * away;
    for (var w = -1; w <= 1; w += 2) {
      if (away > 0.97 && w === -1) continue;
      var ex = hx + w * apart + 0.045 * turn;
      var ey = hy - 0.022;
      if (open < 0.2) {
        line(g, ex - big * 0.8, ey, ex + big * 0.8, ey, 0.03, DEEP);
        continue;
      }
      var rim = big + 0.012;
      oval(g, ex - rim, ey - rim * open, rim * 2, rim * 2 * open, DEEP);
      oval(g, ex - big, ey - big * open, big * 2, big * 2 * open, "#FFFFFF");
      var px = ex + 0.032 * turn;
      var py = ey + 0.014 * sad + 0.004;
      circle(g, 0.052 * open, px, py, NAVY);
      circle(g, 0.018 * open, px - 0.016, py - 0.02, "#FFFFFF");
    }
    if (away <= 0.5) drawBill(g, bill, hx, hy, turn);
  }

  function drawBill(g, bill, hx, hy, turn) {
    var bendX = hx + 0.245 * turn, bendY = hy + 0.085;
    var tipX = hx + 0.27 * turn, tipY = hy + 0.165;
    stroke(g, bill, DEEP, 0.155);
    stroke(g, bill, BILL, 0.115);
    line(g, bendX + (tipX - bendX) * 0.45, bendY + (tipY - bendY) * 0.45, tipX, tipY, 0.12, NAVY);
    line(g, hx + 0.17 * turn, hy + 0.035, hx + 0.225 * turn, hy + 0.045, 0.022, "rgba(255,255,255,0.6)");
  }

  function wing(g, bx, way, wings) {
    g.save();
    var px = bx + way * 0.16, py = 0.58;
    g.translate(px, py);
    g.rotate((way * (38 - 62 * wings) * Math.PI) / 180);
    g.translate(-px, -py);
    var p = new Path2D();
    p.moveTo(bx + way * 0.1, 0.52);
    p.bezierCurveTo(bx + way * 0.26, 0.42, bx + way * 0.42, 0.47, bx + way * 0.47, 0.56);
    p.bezierCurveTo(bx + way * 0.44, 0.6, bx + way * 0.4, 0.6, bx + way * 0.39, 0.62);
    p.bezierCurveTo(bx + way * 0.36, 0.66, bx + way * 0.31, 0.65, bx + way * 0.29, 0.67);
    p.bezierCurveTo(bx + way * 0.22, 0.71, bx + way * 0.12, 0.68, bx + way * 0.1, 0.52);
    g.fillStyle = DARK;
    g.fill(p);
    stroke(g, p, LIGHT, 0.03);
    line(g, bx + way * 0.24, 0.57, bx + way * 0.36, 0.57, 0.018, DEEP);
    g.restore();
  }

  /** Only the head, for the counter of birds found and the rule cards. A head that is [on] is pink, one still to find pale blue. */
  function head(g, x, y, size, turn, on) {
    var rim = on ? DEEP : "#8DB4DE";
    var fill = on ? HOT : "#CFE4F8";
    g.save();
    g.translate(x, y);
    g.scale(size, size);
    if (turn < 0) {
      g.translate(0.46, 0.36);
      g.scale(-1, 1);
      g.translate(-0.46, -0.36);
    }
    var neck = new Path2D();
    neck.moveTo(0.42, 0.92);
    neck.bezierCurveTo(0.24, 0.8, 0.3, 0.62, 0.44, 0.42);
    stroke(g, neck, rim, 0.36);
    circle(g, 0.33, 0.46, 0.36, rim);
    var bill = new Path2D();
    bill.moveTo(0.66, 0.42);
    bill.lineTo(0.84, 0.45);
    bill.lineTo(0.86, 0.58);
    stroke(g, bill, rim, 0.26);
    stroke(g, bill, on ? BILL : "#FFFFFF", 0.17);
    line(g, 0.85, 0.5, 0.86, 0.58, 0.18, on ? NAVY : rim);
    stroke(g, neck, fill, 0.26);
    circle(g, 0.28, 0.46, 0.36, fill);
    oval(g, 0.3, 0.1, 0.3, 0.1, "rgba(255,255,255,0.5)");
    circle(g, 0.15, 0.54, 0.34, "#FFFFFF");
    if (on) {
      circle(g, 0.085, 0.59, 0.35, NAVY);
      circle(g, 0.03, 0.565, 0.315, "#FFFFFF");
    } else line(g, 0.45, 0.35, 0.63, 0.35, 0.05, rim);
    g.restore();
  }

  /** A foam ring that runs outwards, [t] from 0 to 1. */
  function foamRing(g, x, y, size, t) {
    var wide = size * (0.6 + 0.55 * t);
    g.strokeStyle = "rgba(255,255,255," + ((1 - t) * 0.9).toFixed(3) + ")";
    g.lineWidth = size * 0.07 * (1.2 - t);
    g.beginPath();
    g.ellipse(x + size / 2, y + size * 0.9 - wide * 0.16 + wide * 0.16, wide / 2, wide * 0.16, 0, 0, TAU);
    g.stroke();
  }

  M.K = K;
  M.rgba = rgba;
  M.draw = { oval: oval, circle: circle, line: line, stroke: stroke };
  M.pen = { flamingo: flamingo, head: head, foamRing: foamRing };
})();

// js/board.js
// The board, from BoardView.kt: the water of the lagoons, which never moves and is drawn once per board and size, and
// the life on it in every frame: lights, crosses, flamingos landing, hopping off and slipping into the water.
(function () {
  var argb = M.color.argb, lerp = M.color.lerp, css = M.color.css, rgba = M.rgba, K = M.K;
  var D = M.draw, pen = M.pen;
  var WHITE = K.White, BLACK = argb(0xff000000);
  var Waters = [argb(0xff4cc9ff), argb(0xffff9ecb), argb(0xffffffff), argb(0xff1c8df0)];
  var Shade = [argb(0xff2aa9e6), argb(0xfff07cb2), argb(0xffbcd8f2), argb(0xff0e6fcb)];
  var Pale = argb(0xffc4e0f8);
  var Veil = argb(0xff27409a);
  var Lily = argb(0xff7fd8d0);
  // Shadows and lower edges take on the darkest colour of the app, as in kit/Feel.kt. In plain black they'd look dirty.
  var SHADOW = lerp(K.Navy, BLACK, 0.3);

  function lighter(c, by) { return lerp(c, [255, 255, 255, c[3]], by === undefined ? 0.2 : by); }
  function darker(c, by) { return lerp(c, [0, 0, 0, c[3]], by === undefined ? 0.25 : by); }

  /** A rounded rectangle as a path; corners larger than half a side shrink to fit, as on Android. */
  function rr(g, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  function fillRR(g, x, y, w, h, r, style) {
    rr(g, x, y, w, h, r);
    g.fillStyle = style;
    g.fill();
  }

  function strokeRR(g, x, y, w, h, r, style, width) {
    rr(g, x, y, w, h, r);
    g.strokeStyle = style;
    g.lineWidth = width;
    g.stroke();
  }

  /**
   * A solid body with rounded corners, lit from above, as kit/Feel.kt's block: a soft shadow, a darker edge [depth] high
   * at its foot, the face and a shine on its upper left. [dp] is the size of one Android dp in pixels.
   */
  function block(g, color, x, y, w, h, corner, depth, dp, shine) {
    shine = shine === undefined ? 1 : shine;
    var unit = Math.min(Math.min(w, h), 84 * dp);
    var low = unit * 0.05;
    for (var ring = 0; ring <= 3; ring++) {
      var wide = unit * (0.006 + 0.026 * ring);
      fillRR(g, x - wide, y + low - wide * 0.4, w + wide * 2, h + wide * 1.4, corner + wide, rgba(SHADOW, 0.075 * color[3]));
    }
    fillRR(g, x, y, w, h, corner, css(lerp(color, [SHADOW[0], SHADOW[1], SHADOW[2], color[3]], 0.36)));
    var top = h - depth;
    fillRR(g, x, y, w, top, corner, css(lighter(color, 0.38)));
    var rim = unit * 0.03;
    var face = g.createLinearGradient(0, y + rim, 0, y + top);
    face.addColorStop(0, css(lighter(color, 0.16)));
    face.addColorStop(0.5, css(color));
    face.addColorStop(1, css(darker(color, 0.07)));
    fillRR(g, x, y + rim, w, top - rim, corner, face);
    if (shine > 0) {
      var white = "rgba(255,255,255," + (0.5 * shine * color[3]).toFixed(3) + ")";
      var thick = unit * 0.075;
      var fx = x + Math.max(unit * 0.15, corner * 0.6);
      var fy = y + unit * 0.13;
      var long = unit * 0.24;
      fillRR(g, fx, fy, long, thick, thick, white);
      D.circle(g, thick / 2, fx + long + thick * 1.1, fy + thick / 2, white);
    }
  }

  /** Four colours, so that no two neighbouring lagoons share one. */
  function coloursOf(board) {
    var n = board.n;
    var beside = [];
    for (var i = 0; i < n; i++) beside.push(new Array(n).fill(false));
    for (var at = 0; at < board.lagoon.length; at++) {
      var tos = [at % n < n - 1 ? at + 1 : at, at < n * n - n ? at + n : at];
      for (var k = 0; k < 2; k++) {
        var a = board.lagoon[at], b = board.lagoon[tos[k]];
        if (a >= 0 && b >= 0 && a !== b) { beside[a][b] = true; beside[b][a] = true; }
      }
    }
    var colours = new Array(n).fill(-1);
    function paint(l) {
      if (l === n) return true;
      for (var i = 0; i <= 3; i++) {
        var colour = (i + l) % 4;
        var free = true;
        for (var j = 0; j < l; j++) if (beside[l][j] && colours[j] === colour) { free = false; break; }
        if (free) {
          colours[l] = colour;
          if (paint(l + 1)) return true;
        }
      }
      colours[l] = -1;
      return false;
    }
    paint(0);
    return colours.map(function (c) { return Math.max(0, c); });
  }

  /** How far the frame of the water reaches past the squares, for a board [side] pixels wide. */
  function marginOf(side, n, dp) {
    var s = side / n;
    var edge = s * 0.075 + 2 * dp;
    return Math.ceil(edge * 2.4 + 2);
  }

  /** The water of a board, drawn with its top left square at x, y. */
  function water(g, board, x, y, side, dp) {
    var colours = coloursOf(board);
    var n = board.n;
    var s = side / n;
    var edge = s * 0.075 + 2 * dp;
    var corner = s * 0.3 + edge;
    g.save();
    g.translate(x, y);
    fillRR(g, -edge * 1.6, edge * 1.2, side + edge * 3.2, side + edge * 2.2, corner * 1.2, rgba(K.Navy, 0.1));
    fillRR(g, -edge, edge * 0.9, side + edge * 2, side + edge * 1.4, corner, rgba(K.Navy, 0.22));
    fillRR(g, -edge, -edge + edge * 0.7, side + edge * 2, side + edge * 2, corner, css(darker(K.Royal, 0.25)));
    fillRR(g, -edge, -edge, side + edge * 2, side + edge * 2, corner, css(K.Royal));
    strokeRR(g, -edge * 0.8, -edge * 0.8, side + edge * 1.6, side + edge * 1.6, corner, "rgba(255,255,255,0.35)", dp);
    g.save();
    rr(g, 0, 0, side, side, s * 0.28);
    g.clip();
    var gap = s * 0.035;
    var round = s * 0.24;
    var faceW = s - gap * 2, faceH = s * 0.94 - gap * 2;
    for (var at = 0; at < board.lagoon.length; at++) {
      var l = board.lagoon[at];
      var fx = (at % n) * s, fy = Math.floor(at / n) * s;
      g.fillStyle = css(l < 0 ? Lily : Shade[colours[l]]);
      g.fillRect(fx, fy, s + 1, s + 1);
      if (l < 0) continue;
      var w = Waters[colours[l]];
      var tx = fx + gap, ty = fy + gap;
      block(g, w, tx, ty, s - gap * 2, s - gap * 2, s * 0.24, s * 0.06, dp);
      if (colours[l] === 2) {
        // White has no lighter tone for its shine, so blue shade gives it volume.
        var shade = g.createLinearGradient(0, ty + faceH * 0.3, 0, ty + faceH);
        shade.addColorStop(0, rgba(Pale, 0));
        shade.addColorStop(1, rgba(Pale, 1));
        fillRR(g, tx, ty, faceW, faceH, round, shade);
        fillRR(g, tx + s * 0.15, ty + s * 0.12, s * 0.24, s * 0.07, s * 0.07, rgba(Pale, 0.55));
      } else {
        var light = g.createLinearGradient(0, ty, 0, ty + faceH * 0.5);
        light.addColorStop(0, "rgba(255,255,255,0.34)");
        light.addColorStop(1, "rgba(255,255,255,0)");
        fillRR(g, tx, ty, faceW, faceH, round, light);
      }
    }
    g.restore();
    var lines = new Path2D();
    for (at = 0; at < board.lagoon.length; at++) {
      var lx = (at % n) * s, ly = Math.floor(at / n) * s;
      if (at % n < n - 1 && board.lagoon[at] !== board.lagoon[at + 1]) { lines.moveTo(lx + s, ly); lines.lineTo(lx + s, ly + s); }
      if (at < n * n - n && board.lagoon[at] !== board.lagoon[at + n]) { lines.moveTo(lx, ly + s); lines.lineTo(lx + s, ly + s); }
    }
    D.stroke(g, lines, rgba(K.Navy, 0.22), s * 0.155);
    D.stroke(g, lines, css(K.Royal), s * 0.115);
    D.stroke(g, lines, "#6C93FF", s * 0.026);
    for (at = 0; at < board.lagoon.length; at++) if (board.lagoon[at] < 0) lily(g, ((at % n) + 0.5) * s, (Math.floor(at / n) + 0.5) * s, s);
    g.restore();
  }

  function lily(g, x, y, s) {
    var r = s * 0.36;
    function pad(dy, color) {
      g.fillStyle = color;
      g.beginPath();
      g.moveTo(x, y + dy + r);
      g.arc(x, y + dy + r, r, (20 * Math.PI) / 180, (345 * Math.PI) / 180);
      g.closePath();
      g.fill();
    }
    pad(-r * 0.8, rgba(K.Navy, 0.2));
    pad(-r * 0.93, "#1E9E63");
    pad(-r, "#43CF86");
    D.oval(g, x - r * 0.7, y - r * 0.85, r * 1.1, r * 0.4, "rgba(255,255,255,0.3)");
    blossom(g, x - r * 0.05, y - r * 0.1, r * 0.62, WHITE, argb(0xffffc93c));
  }

  function blossom(g, x, y, r, petal, middle) {
    D.circle(g, r * 0.95, x, y + r * 0.2, rgba(K.Navy, 0.14));
    for (var i = 0; i <= 4; i++) {
      var turn = (i * 2 * Math.PI) / 5 - 1.57;
      var tx = x + Math.cos(turn) * r * 0.52, ty = y + Math.sin(turn) * r * 0.52;
      D.circle(g, r * 0.46, tx, ty + r * 0.06, css(darker(petal, 0.14)));
      D.circle(g, r * 0.44, tx, ty, css(petal));
    }
    D.circle(g, r * 0.26, x, y, css(middle));
    D.circle(g, r * 0.09, x - r * 0.08, y - r * 0.1, "rgba(255,255,255,0.6)");
  }

  /** Which squares light up and which go dim: kind 1 while a bird looks, 2 after a slip, 3 for a hint. */
  function lights(rules) {
    var n = rules.n;
    var slipped = rules.slipCell >= 0 && (rules.phase === "Lost" || rules.now - rules.slipAt < 2);
    var kind = rules.looking ? 1 : slipped ? 2 : rules.hint ? 3 : 0;
    var on = kind === 1 ? rules.glow(rules.lookRow) : kind === 2 ? rules.reason.concat([rules.slipCell]) : kind === 3 ? rules.hint.lit : [];
    var lit = new Array(n * n).fill(false);
    var dim = new Array(n * n).fill(false);
    on.forEach(function (at) { lit[at] = true; });
    for (var at = 0; at < n * n; at++) {
      if (kind === 1) dim[at] = !lit[at] && !rules.birdOn(at) && rules.rulesOut(rules.lookRow, at);
      else if (kind !== 0) dim[at] = on.length > 0 && !lit[at] && !rules.birdOn(at);
    }
    var shimmer = rules.lastRow >= 0 && rules.phase === "Playing" ? rules.glow(rules.lastRow) : [];
    return { kind: kind, lit: lit, dim: dim, shimmer: shimmer };
  }

  function cross(g, x, y, arm, width, color) {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(x - arm, y - arm);
    g.lineTo(x + arm, y + arm);
    g.moveTo(x + arm, y - arm);
    g.lineTo(x - arm, y + arm);
    g.stroke();
  }

  function clamp01(v) { return Math.max(0, Math.min(1, v)); }

  /** Everything on the water that moves, for a board [side] pixels wide with its corner at 0, 0. */
  function life(g, rules, side, still) {
    var n = rules.n;
    var s = side / n;
    var now = rules.now;
    var L = lights(rules);
    var inset = s * 0.05;
    var tile = s - inset * 2;
    var round = s * 0.22;
    function cx(at) { return (at % n) * s; }
    function cy(at) { return Math.floor(at / n) * s; }

    var strength = 1;
    if (L.kind === 1) strength = Math.min(1, (now - rules.lookAt) / 0.12) * Math.min(1, (2 - now + rules.lookAt) / 0.25);
    else if (L.kind === 2) strength = rules.phase === "Lost" ? 1 : Math.min(1, (2 - now + rules.slipAt) / 0.25);
    strength = clamp01(strength);
    var pulse = still ? 1 : 0.5 + 0.5 * Math.sin(now * 5);
    var shade = [0, 0.54, 0.32, 0.3, 0.24][L.kind] * strength;
    var glow = L.kind === 2 ? K.HotDark : argb(0xffffd84a);
    for (var at = 0; at < n * n; at++) {
      var x = cx(at), y = cy(at);
      if (L.dim[at]) fillRR(g, x + inset * 0.5, y + inset * 0.5, s - inset, s - inset, round, rgba(Veil, shade));
      if (L.lit[at]) {
        fillRR(g, x + inset, y + inset, tile, tile, round, "rgba(255,255,255," + ((0.35 + 0.2 * pulse) * strength).toFixed(3) + ")");
        strokeRR(g, x + inset * 1.4, y + inset * 1.4, s - inset * 2.8, s - inset * 2.8, round, rgba(glow, strength * 0.4), s * 0.17);
        strokeRR(g, x + inset * 1.6, y + inset * 1.6, s - inset * 3.2, s - inset * 3.2, round, rgba(glow, strength), s * (0.065 + 0.02 * pulse));
      }
      var age = now - rules.crossAt[at];
      if (age < 0.25) fillRR(g, x + inset, y + inset, tile, tile, round, rgba(K.Navy, 0.2 * (1 - age / 0.25)));
      if (rules.crosses[at]) {
        var grown = still ? 1 : Math.min(1, age / 0.08) * (1 + 0.18 * Math.max(0, 1 - Math.abs(age - 0.1) / 0.07));
        var arm = s * 0.19 * grown;
        var mx = x + s / 2, my = y + s / 2;
        cross(g, mx, my + s * 0.025, arm, s * 0.225, rgba(K.Navy, 0.25));
        cross(g, mx, my, arm, s * 0.215, css(K.Royal));
        cross(g, mx, my, arm, s * 0.13, "#FFFFFF");
      }
    }
    var landed = rules.lastRow >= 0 ? now - rules.landAt[rules.lastRow] : 9;
    if (landed >= 0.3 && landed <= 0.95) {
      var white = "rgba(255,255,255," + (0.6 * Math.sin(((landed - 0.3) / 0.65) * Math.PI)).toFixed(3) + ")";
      L.shimmer.forEach(function (at) { fillRR(g, cx(at) + inset, cy(at) + inset, tile, tile, round, white); });
    }

    var ended = now - rules.endedAt;
    var won = rules.phase === "Won";
    for (var r = 0; r < n; r++) {
      if (!rules.stands(r)) continue;
      var spot = r * n + rules.board.birds[r];
      var bx = cx(spot) - s * 0.04, by = cy(spot) - s * 0.07;
      var a = now - rules.landAt[r];
      if (a >= 0.12 && a <= 0.62) pen.foamRing(g, bx, by, s * 1.08, (a - 0.12) / 0.5);
      var fall = Math.max(0, 1 - a / 0.16);
      var press = still ? 0 : 0.012 * Math.sin(now * 1.7 + r);
      if (a >= 0.16 && a <= 0.9) press += 0.26 * Math.exp(-7 * (a - 0.16)) * Math.cos((a - 0.16) * 21);
      var swing = clamp01((a - 0.24) / 0.2);
      var turn = rules.side(r) * swing * swing * (3 - 2 * swing);
      var wings = 0, lift = 0;
      if (r === rules.blame && now - rules.hopAt < 0.6) wings = Math.abs(Math.sin(((now - rules.hopAt) / 0.3) * Math.PI));
      if (won) {
        turn *= clamp01(1 - ended / 0.2);
        var wave = ended - 0.3 - r * 0.09;
        if (wave > 0) {
          if (wave < 0.45) lift = Math.sin((wave / 0.45) * Math.PI);
          wings = Math.min(1, wave / 0.15) * (1 - 0.45 * Math.max(0, 1 - wave / 1.4) * (0.5 - 0.5 * Math.cos(wave * 15)));
        }
      }
      var sad = rules.phase === "Lost" ? Math.min(1, ended / 0.6) : 0;
      var blinks = (a >= 0.18 && a <= 0.27) || (!won && !still && (now + 1 + r * 1.7) % 4.6 < 0.11);
      pen.flamingo(g, bx, by, s * 1.08, turn, { wings: wings, lift: lift, sad: sad, open: blinks ? 0.1 : 1, squash: press, up: 0.5 * fall * fall });
    }
    var hop = (now - rules.hopAt) / 0.42;
    if (rules.hopCell >= 0 && hop < 1) {
      var up = hop < 0.3 ? 0.4 * (1 - hop / 0.3) : (0.9 * (hop - 0.3)) / 0.7;
      pen.flamingo(g, cx(rules.hopCell), cy(rules.hopCell), s, 0, { up: up, foam: false, squash: hop >= 0.2 && hop <= 0.4 ? 0.14 : 0, alpha: clamp01(1.6 - hop * 1.5) });
    }
    var slip = (now - rules.slipAt) / 0.8;
    if (rules.slipCell >= 0 && slip < 1) {
      var away = Math.max(0, (slip - 0.45) / 0.55);
      var way = rules.slipCell % n < n / 2 ? 1 : -1;
      pen.flamingo(g, cx(rules.slipCell) + way * away * s * 1.1, cy(rules.slipCell), s, way, {
        wings: away > 0 ? 0.6 + 0.4 * Math.cos(slip * 60) : 0,
        foam: away === 0,
        tilt: away > 0 ? way * 28 * away : Math.sin(slip * 40) * 12,
        alpha: 1 - away * away,
        up: 0.7 * away,
      });
    }
  }

  var ruleSky = argb(0xff7fd6ff), rulePink = argb(0xffffb9d8), ruleGlow = argb(0xffffd84a), ruleGrey = argb(0xffc3d3e6);

  /** One rule on a board of three by three, [size] pixels wide, as on the cards in Parts.kt. */
  function rule(g, index, size, dp) {
    var s = size / 3;
    for (var at = 0; at <= 8; at++) {
      var x = at % 3, y = Math.floor(at / 3);
      var color;
      if (index === 0) color = [0, 1, 3, 6].indexOf(at) >= 0 ? rulePink : ruleSky;
      else if (index === 1) color = x === 1 || y === 1 ? rulePink : ruleSky;
      else if (index === 2) color = rulePink;
      else color = y === 1 && x === 2 ? ruleGlow : y === 1 ? ruleGrey : ruleSky;
      block(g, color, x * s + s * 0.05, y * s + s * 0.05, s * 0.9, s * 0.9, s * 0.25, s * 0.08, dp);
      var crossed = index === 0 ? false : index === 1 ? (x === 1) !== (y === 1) : index === 2 ? at !== 4 : y === 1 && x < 2;
      if (crossed) {
        var mx = (x + 0.5) * s, my = (y + 0.5) * s, arm = s * 0.17;
        cross(g, mx, my, arm, s * 0.24, css(K.Royal));
        cross(g, mx, my, arm, s * 0.13, "#FFFFFF");
      }
    }
    var big = s * 1.25;
    function head(x, y, turn) { pen.head(g, (x + 0.5) * s - big / 2, (y + 0.5) * s - big / 2, big, turn, true); }
    if (index === 0) { head(0, 1, 1); head(2, 2, -1); }
    else if (index === 1 || index === 2) head(1, 1, 1);
    else { head(1, 0, 1); head(2, 1, -1); }
  }

  M.board = { water: water, marginOf: marginOf, life: life, rule: rule, block: block, coloursOf: coloursOf, lights: lights, rr: rr, fillRR: fillRR, Waters: Waters };
})();

// js/world.js
// The lagoon behind the page, from World.kt with the first light of the game and the backdrop of kit/Backdrop.kt.
// On Android it is a phone held upright; here the sizes follow the smaller of the width and a portrait's width for
// the height, and the clouds repeat, so that a wide window shows more of the same lagoon instead of larger puffs.
(function () {
  var argb = M.color.argb, lerp = M.color.lerp, css = M.color.css, rgba = M.rgba, K = M.K, D = M.draw;
  var WHITE = argb(0xffffffff);
  var mood = {
    sky: [argb(0xff9fdcff), argb(0xffe4f6ff), argb(0xffffffff), argb(0xffffdceb)],
    sun: argb(0xe6fff6d8),
    cloud: argb(0xffffc2dc),
    far: argb(0xffffdcea),
    sand: argb(0xfffffaf2),
    water: argb(0xff7fdcff),
  };
  var petal = argb(0xd9ff8fc0);

  function along(colors, t) {
    var at = t * (colors.length - 1);
    var index = Math.min(colors.length - 2, Math.floor(at));
    return lerp(colors[index], colors[index + 1], at - index);
  }

  // Sixteen petals from Random(11), as Drift.Petals makes them: most of them keep to the sides and leave the middle calm.
  var bits = (function () {
    var random = M.KRandom.fromInt(11);
    function between(low, high) { return low + random.nextFloat() * (high - low); }
    function aside() { var x = random.nextFloat() * 2 - 1; return 0.5 + (Math.sign(x) * Math.pow(Math.abs(x), 0.55)) / 2; }
    var list = [];
    for (var i = 0; i < 16; i++) {
      var x = aside();
      var y = random.nextFloat();
      var size = between(0.01, 0.02);
      var pace = between(0.018, 0.035);
      var sway = 0.06 * between(0.5, 1);
      var turn = between(0, 6.28);
      var strength = between(0.35, 1);
      list.push({ x: x, y: y, size: size, pace: pace, sway: sway, turn: turn, strength: strength });
    }
    return list;
  })();

  var petalShape = (function () {
    var p = new Path2D();
    p.moveTo(0, -1);
    p.bezierCurveTo(0.9, -0.5, 0.7, 0.7, 0, 1);
    p.bezierCurveTo(-0.7, 0.7, -0.9, -0.5, 0, -1);
    p.closePath();
    return p;
  })();

  function mod(a, b) { return ((a % b) + b) % b; }

  /** Everything behind the game for a window [w] by [h], [seconds] after the page opened. */
  function draw(g, w, h, seconds) {
    var k = Math.min(w, h * 0.62);
    var sky = g.createLinearGradient(0, 0, 0, h);
    for (var i = 0; i <= 4; i++) sky.addColorStop(i / 4, css(along(mood.sky, i / 4)));
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    var lx = w * 0.5, ly = h * 0.4, lr = Math.max(w, h) * 0.5;
    var light = g.createRadialGradient(lx, ly, 0, lx, ly, lr);
    light.addColorStop(0, rgba(mood.sun, 1));
    light.addColorStop(0.5, rgba(mood.sun, 0.4));
    light.addColorStop(1, rgba(mood.sun, 0));
    g.fillStyle = light;
    g.fillRect(0, 0, w, h);

    clouds(g, w, h, k, h * 0.35, k * 0.12, 0.4, mood.far, seconds);
    clouds(g, w, h, k, h * 0.45, k * 0.14, 1.9, mood.cloud, seconds);
    clouds(g, w, h, k, h * 0.58, k * 0.13, 3.2, lerp(mood.cloud, WHITE, 0.4), seconds);
    g.fillStyle = css(lerp(mood.water, WHITE, 0.4));
    g.fillRect(0, h * 0.745, w, h * 0.255);
    g.fillStyle = "rgba(255,255,255,0.6)";
    g.fillRect(0, h * 0.745, w, h * 0.003);
    sandbar(g, w * 0.02, h * 0.755, k * 0.3, h * 0.026);
    sandbar(g, w * 0.98, h * 0.775, k * 0.33, h * 0.026);
    bush(g, w * 0.03, h * 0.71, k * 0.1, seconds);
    bush(g, w * 0.985, h * 0.735, k * 0.11, seconds + 2);
    sandbar(g, w * 0.04, h * 0.858, k * 0.44, h * 0.036);
    sandbar(g, w * 0.97, h * 0.876, k * 0.4, h * 0.034);
    bush(g, w * 0.03, h * 0.842, k * 0.085, seconds + 1);
    bush(g, w * 0.98, h * 0.856, k * 0.095, seconds + 3);
    water(g, w, h, mood.water, 0.9, seconds, 0.75);
    water(g, w, h, lerp(mood.water, [0, 0, 0, 1], 0.1), 0.94, seconds * 1.2 + 4, 0.7);
    var lines = Math.max(9, Math.round((9 * w) / k));
    for (i = 0; i < lines; i++) {
      var x = w * (mod(i * 0.37 + seconds * 0.008 * (1 + (i % 2)) * (k / w), 1.2) - 0.1);
      var y = h * (0.9 + 0.011 * (i % 9));
      var wide = k * (0.07 + 0.02 * (i % 3));
      D.line(g, x, y, x + wide, y, k * 0.008, "rgba(255,255,255," + (0.25 + 0.3 * Math.abs(Math.sin(seconds * 0.7 + i))).toFixed(3) + ")");
    }
    for (i = 0; i < bits.length; i++) {
      var b = bits[i];
      var way = seconds * b.pace;
      var py = mod(b.y + 0.1 + way, 1.2) - 0.1;
      var px = b.x + Math.sin(seconds * 0.6 + b.turn) * b.sway;
      var radius = b.size * h;
      g.save();
      g.translate(px * w, py * h);
      g.rotate(((b.turn * 57 + Math.sin(seconds * 0.8 + b.turn) * 50) * Math.PI) / 180);
      g.scale(radius, radius);
      g.fillStyle = rgba(petal, b.strength);
      g.fill(petalShape);
      g.restore();
    }
  }

  /** A bank of round puffs, each lit from the upper left, that reaches down to the water. */
  function clouds(g, w, h, k, base, big, shift, color, seconds) {
    var lit = css(lerp(color, WHITE, 0.42));
    var fill = css(color);
    var top = base + big * 0.4;
    g.fillStyle = fill;
    g.fillRect(0, top, w, h * 0.75 - top);
    var sway = Math.sin(seconds * 0.2 + shift) * big * 0.12;
    var columns = Math.max(7, Math.round((7 * w) / k));
    for (var i = -1; i <= columns + 1; i++) {
      var r = big * (0.75 + 0.45 * Math.abs(Math.sin(i * 2.3 + shift)));
      var mx = (w * (i + (shift % 1))) / columns + sway, my = base + r * 0.35;
      D.circle(g, r, mx, my, fill);
      D.circle(g, r * 0.74, mx - r * 0.1, my - r * 0.18, lit);
    }
  }

  /** A flat, rounded island with a wet edge and foam around it. */
  function sandbar(g, x, y, halfW, halfH) {
    function island(more, down, tint) {
      D.oval(g, x - halfW - more, y - halfH - more * 0.4 + down, (halfW + more) * 2, halfH * 2 + more * 0.8, tint);
    }
    island(halfH * 0.5, halfH * 0.42, "rgba(255,255,255,0.55)");
    island(halfH * 0.1, halfH * 0.3, css(lerp(mood.sand, [0, 0, 0, 1], 0.12)));
    island(0, 0, css(mood.sand));
  }

  function water(g, w, h, color, at, seconds, alpha) {
    var y = h * at;
    var high = h * 0.006;
    var p = new Path2D();
    p.moveTo(-w * 0.25, y);
    var count = Math.max(5, Math.ceil(w / (h * 0.62 * 0.25)));
    var step = (w * 1.25) / count;
    for (var i = 0; i <= count; i++) {
      var x = -w * 0.125 + i * step;
      p.quadraticCurveTo(x, y + high * 2 * Math.sin(seconds * 0.8 + i * 2.1), x + step / 2, y);
    }
    p.lineTo(w * 1.3, h);
    p.lineTo(-w * 0.25, h);
    p.closePath();
    g.fillStyle = rgba(color, alpha);
    g.fill(p);
    g.strokeStyle = "rgba(255,255,255,0.55)";
    g.lineWidth = h * 0.003;
    g.stroke(p);
  }

  var puffAt = [[-0.8, 0.15], [0.8, 0.2], [-0.35, -0.4], [0.4, -0.45], [0, 0.1]];

  function bush(g, x, y, r, seconds) {
    var sway = Math.sin(seconds * 0.7) * r * 0.03;
    D.oval(g, x - r * 1.6, y + r * 0.45, r * 3.2, r * 0.5, rgba(K.Navy, 0.12));
    puffAt.forEach(function (puff, i) {
      var mx = x + puff[0] * r + sway * (1 - puff[1]), my = y + puff[1] * r;
      D.circle(g, r * 0.68, mx, my + r * 0.08, "#E8659F");
      D.circle(g, r * 0.64, mx, my, i % 2 === 0 ? "#FF8FC0" : "#FF9FCA");
      D.circle(g, r * 0.26, mx - r * 0.2, my - r * 0.26, "rgba(255,255,255,0.3)");
      for (var dot = 0; dot <= 2; dot++) D.circle(g, r * 0.075, mx + Math.sin(dot * 2.4 + i) * r * 0.38, my + Math.sin(dot * 1.7 + i * 2) * r * 0.32, "#FFE3F0");
    });
  }

  M.world = { draw: draw };
})();

// js/particles.js
// Small bursts of spray and the confetti of a win, from kit/Particles.kt. Units are CSS pixels and seconds.
(function () {
  var css = M.color.css;
  var alpha = M.color.withAlpha;

  function Particles(limit) {
    this.limit = limit || 240;
    this.bits = [];
    this.chance = Math.random;
  }

  var P = Particles.prototype;

  /** [speed] is the fastest a piece leaves the centre. */
  P.burst = function (x, y, color, count, speed, size, seconds, square) {
    seconds = seconds || 0.6;
    var n = Math.min(count, this.limit - this.bits.length);
    for (var i = 0; i < n; i++) {
      var angle = this.chance() * 2 * Math.PI;
      var pace = speed * (0.35 + 0.65 * this.chance());
      var span = seconds * (0.6 + 0.4 * this.chance());
      this.bits.push({
        x: x, y: y, vx: Math.cos(angle) * pace, vy: Math.sin(angle) * pace,
        life: span, span: span, size: size * (0.5 + 0.5 * this.chance()), color: color,
        turn: this.chance() * 360, spin: this.chance() * 720 - 360, square: !!square, drag: 0, weight: 1,
      });
    }
  };

  /** Confetti for a win: shot up from both lower corners of a box [w] by [h], then fluttering down. */
  P.confetti = function (w, h, colors, count) {
    var n = Math.min(count || 110, this.limit - this.bits.length);
    for (var index = 0; index < n; index++) {
      var left = index % 2 === 0;
      var angle = (left ? -1.25 : Math.PI + 1.25) + (this.chance() - 0.5) * 0.7;
      var pace = h * (1.1 + 1.5 * this.chance());
      var span = 1.6 + 1.2 * this.chance();
      this.bits.push({
        x: left ? -w * 0.02 : w * 1.02, y: h * (0.82 + 0.1 * this.chance()), vx: Math.cos(angle) * pace, vy: Math.sin(angle) * pace,
        life: span, span: span, size: w * (0.022 + 0.02 * this.chance()), color: colors[Math.floor(index / 2) % colors.length],
        turn: this.chance() * 360, spin: this.chance() * 900 - 450, square: true, drag: 1.9, weight: 0.55,
      });
    }
  };

  P.step = function (dt, gravity) {
    var kept = [];
    for (var i = 0; i < this.bits.length; i++) {
      var b = this.bits[i];
      b.life -= dt;
      if (b.life <= 0) continue;
      b.vy += gravity * b.weight * dt;
      if (b.drag > 0) {
        var held = 1 - Math.min(1, b.drag * dt);
        b.vx *= held;
        b.vy *= held;
      }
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
      var s = b.drag > 0 ? b.size : b.size * (0.4 + 0.6 * t);
      g.fillStyle = css(alpha(b.color, b.color[3] * (b.drag > 0 ? Math.min(1, t * 3) : t)));
      if (b.square) {
        // Paper turns over as it falls, so it's seen now from the front and now from the side.
        var high = b.drag > 0 ? s * 0.62 * (0.25 + 0.75 * Math.abs(Math.cos(b.turn * 0.031))) : s;
        g.save();
        g.translate(b.x, b.y);
        g.rotate((b.turn * Math.PI) / 180);
        g.fillRect(-s / 2, -high / 2, s, high);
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
// The game's sounds and its marimba round, synthesised exactly as kit/Sound.kt does, so the page ships no audio files.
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
    cross: [tone(midi(84), 45, Pluck, { gain: 0.16 }), tone(midi(76), 70, Sine, { to: midi(88), gain: 0.1, at: 25 })],
    clear: [tone(midi(79), 55, Pluck, { gain: 0.13 }), tone(midi(76), 60, Sine, { to: midi(69), gain: 0.08, at: 10 })],
    find: [tone(midi(48), 100, Sine, { to: midi(62), gain: 0.3 }), tone(midi(72), 420, Pluck, { gain: 0.3, at: 60 }), tone(midi(84), 380, Bell, { gain: 0.09, at: 60 })],
    chirp: [tone(midi(84), 60, Sine, { to: midi(86), gain: 0.1 }), tone(midi(88), 90, Sine, { to: midi(91), gain: 0.1, at: 85 })],
    honk: [tone(midi(57), 100, Triangle, { to: midi(60), gain: 0.2 }), tone(midi(55), 140, Triangle, { to: midi(52), gain: 0.2, at: 120 })],
    splash: [tone(700, 280, Noise, { to: 240, gain: 0.14 }), tone(midi(43), 320, Sine, { to: midi(34), gain: 0.34 })],
    win: [60, 64, 67, 72, 76, 79].map(function (note, i) { return tone(midi(note + 12), 520, Pluck, { gain: 0.26, at: i * 95 }); })
      .concat([tone(midi(84), 900, Bell, { gain: 0.12, at: 590 }), tone(midi(60), 900, Pluck, { gain: 0.22, at: 590 })]),
    lose: [tone(midi(67), 340, Pluck, { gain: 0.2 }), tone(midi(64), 340, Pluck, { gain: 0.2, at: 240 }), tone(midi(60), 700, Pluck, { gain: 0.22, at: 480 })],
  };

  // A calm marimba round: four bars at 108 beats a minute, as tune() in App.kt.
  var EIGHTH = Math.trunc(Math.trunc(60000 / 108) / 2);
  var LOOP = 32 * EIGHTH;
  function tune() {
    var chords = [[48, 64, 67, 72], [45, 60, 64, 69], [41, 60, 65, 69], [43, 59, 62, 67]];
    var steps = [1, 2, 3, 2, 1, 3, 2, 3];
    var tones = [];
    chords.forEach(function (chord, bar) {
      var from = bar * 8 * EIGHTH;
      tones.push(tone(midi(chord[0]), 1500, Sine, { gain: 0.2, at: from, decay: 3 }), tone(midi(chord[0] + 12), 900, Pluck, { gain: 0.1, at: from + 4 * EIGHTH }));
      steps.forEach(function (voice, i) {
        if ((i + bar) % 4 !== 3) tones.push(tone(midi(chord[voice] + 12), 420, Pluck, { gain: 0.1, at: from + i * EIGHTH, decay: 5 }));
      });
    });
    return tones;
  }

  /** How much higher the sound of a find is, from the first in a row to the sixth, as higher() in kit/Sound.kt. */
  function higher(step) {
    return Math.pow(2, [0, 2, 4, 7, 9, 12][Math.max(0, Math.min(5, step - 1))] / 12);
  }


  function render(tones, length) {
    if (length === undefined) {
      length = 0;
      tones.forEach(function (t) { length = Math.max(length, t.at + t.ms); });
    }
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
    this.music = false;
    this.loop = null;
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
      var round = render(tune(), LOOP);
      this.round = this.ctx.createBuffer(1, round.length, RATE);
      this.round.getChannelData(0).set(round);
      this.setMusic(this.music);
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

  /** The round plays on in a loop while music is on, at the volume MusicLoop gives it. */
  S.setMusic = function (on) {
    this.music = on;
    if (!this.ctx || !this.round) return;
    if (on && !this.loop) {
      try {
        var source = this.ctx.createBufferSource();
        source.buffer = this.round;
        source.loop = true;
        var gain = this.ctx.createGain();
        gain.gain.value = 0.35;
        source.connect(gain);
        gain.connect(this.ctx.destination);
        source.start();
        this.loop = source;
      } catch (e) {
        this.loop = null;
      }
    } else if (!on && this.loop) {
      try { this.loop.stop(); } catch (e) {}
      this.loop = null;
    }
  };

  M.Sounds = Sounds;
  M.higher = higher;
  M.renderSound = function (name) { return render(recipes[name]); };
})();

// js/main.js
// The page around the rules: the layout of GameScreen.kt, the loop, the sounds and effects of App.kt's Echo, input,
// the cards, help and settings, what the browser keeps, sharing, and the turn of the day at midnight.
(function () {
  var cfg = M.config;
  var test = cfg.test;
  var Daily = M.Daily;
  var K = M.K;
  var argb = M.color.argb;
  var F = Math.fround;

  var PETALS = [K.Hot, K.HotLight, argb(0xffffc6df), K.White, argb(0xff4cc9ff)];
  var SPRAY = argb(0xff8fe3ff);
  // kit/Particles.kt pulls with 1800 px/s² on a board about 950 px wide; here it scales with the board.
  var GRAVITY = 1.9;
  var FIRST_DAY = new Date(2026, 11, 26);

  // ---- Icons from kit/Marks.kt, on a 24-unit grid with round ends.
  var MARKS = {
    Info: "M20 12A8 8 0 1 1 4 12A8 8 0 1 1 20 12M12 11.2V16.2M12 7.8V7.81",
    Settings: "M10.3 5.3L10.6 2.7L13.4 2.7L13.7 5.3L15.5 6.1L17.6 4.4L19.6 6.4L17.9 8.5L18.7 10.3L21.3 10.6L21.3 13.4L18.7 13.7L17.9 15.5L19.6 17.6L17.6 19.6L15.5 17.9L13.7 18.7L13.4 21.3L10.6 21.3L10.3 18.7L8.5 17.9L6.4 19.6L4.4 17.6L6.1 15.5L5.3 13.7L2.7 13.4L2.7 10.6L5.3 10.3L6.1 8.5L4.4 6.4L6.4 4.4L8.5 6.1ZM14.8 12A2.8 2.8 0 1 1 9.2 12A2.8 2.8 0 1 1 14.8 12",
    Close: "M6 6L18 18M18 6L6 18",
    Play: "M8 5L18.5 12L8 19Z",
    Undo: "M8 4.5L4 8.5L8 12.5M4 8.5H14.5A5 5 0 0 1 14.5 18.5H9",
    Hint: "M9.5 17H14.5M10.5 20.5H13.5M9.5 17C9.5 14.4 6.5 13.4 6.5 9.5A5.5 5.5 0 0 1 17.5 9.5C17.5 13.4 14.5 14.4 14.5 17",
    Heart: "M12 20L4.7 12.6A4.6 4.6 0 0 1 11.2 6.1L12 6.9L12.8 6.1A4.6 4.6 0 0 1 19.3 12.6Z",
    Share: "M12 15V4M8 7.8L12 3.8L16 7.8M7.5 11H5V20H19V11H16.5",
    Trash: "M4 7H20M9 7V4H15V7M6 7L7 20H17L18 7M10 11V16M14 11V16",
    Grid: "M4.5 4.5H10V10H4.5ZM14 4.5H19.5V10H14ZM4.5 14H10V19.5H4.5ZM14 14H19.5V19.5H14Z",
  };
  var FILLED = { Heart: true, Play: true };
  var SVG = "http://www.w3.org/2000/svg";

  function mark(svg, name, weight) {
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    var path = document.createElementNS(SVG, "path");
    path.setAttribute("d", MARKS[name]);
    path.setAttribute("fill", FILLED[name] ? "currentColor" : "none");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", String(weight));
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    svg.appendChild(path);
    svg.dataset.mark = name;
  }
  function weightOf(svg) {
    if (svg.closest(".round")) return 2.8;
    if (svg.closest(".big")) return 3.2;
    return 2;
  }
  Array.prototype.forEach.call(document.querySelectorAll("svg[data-mark]"), function (svg) { mark(svg, svg.dataset.mark, weightOf(svg)); });

  function $(id) { return document.getElementById(id); }
  var section = $("game");
  var worldCanvas = $("world"), stageCanvas = $("stage");
  var wg = worldCanvas.getContext("2d"), sg = stageCanvas.getContext("2d");
  var hit = $("board");
  var top = $("top"), cards = $("rules"), speech = $("speech"), tools = $("tools");
  var notice = $("notice"), wonCard = $("won"), lostCard = $("lost");
  var helpSheet = $("help"), settingsSheet = $("settings"), earlierSheet = $("earlier");
  var live = $("live");
  var ruleCards = Array.prototype.slice.call(cards.querySelectorAll(".rule"));
  var headsBox = $("heads"), headsCanvas = headsBox.querySelector("canvas");
  var heartsBox = $("hearts"), wonHearts = $("won-hearts");
  var tool = { clear: $("clear"), call: $("call"), hint: $("hint"), labels: $("labels") };
  var callCanvas = tool.call.querySelector("canvas"), lostHead = lostCard.querySelector(".found canvas");
  var shareButton = $("share");

  function hearts(box, size) {
    for (var i = 0; i < 3; i++) {
      var svg = document.createElementNS(SVG, "svg");
      mark(svg, "Heart", 2);
      svg.style.width = svg.style.height = size + "px";
      box.appendChild(svg);
    }
  }
  hearts(heartsBox, 20);
  hearts(wonHearts, 26);

  // ---- What the browser keeps. Every access can fail, as when storage is blocked; the game then forgets on reload.
  var KEY = "flaminook-daily";
  var store = {
    works: false,
    read: function () {
      try {
        var text = window.localStorage.getItem(KEY);
        this.works = true;
        return text ? JSON.parse(text) : null;
      } catch (e) {
        this.works = false;
        return null;
      }
    },
    write: function (value) {
      try {
        window.localStorage.setItem(KEY, JSON.stringify(value));
        this.works = true;
      } catch (e) {
        this.works = false;
      }
    },
  };

  function whole(v, low, high, otherwise) {
    return typeof v === "number" && isFinite(v) && Math.floor(v) === v && v >= low && v <= high ? v : otherwise;
  }

  // At most this many earlier puzzles are kept half done; starting another forgets the one left longest ago.
  var BACK = 7;

  function results(raw) {
    var out = {};
    if (!raw || typeof raw !== "object") return out;
    for (var key in raw) {
      var day = Number(key), r = raw[key];
      if (whole(day, 1, 1e6, 0) === 0 || !r || typeof r !== "object") continue;
      var seconds = whole(r.seconds, 0, 1e7, -1), heartsLeft = whole(r.hearts, 1, 3, 0);
      if (seconds < 0 || !heartsLeft) continue;
      out[day] = { seconds: seconds, hearts: heartsLeft, hints: whole(r.hints, 0, 3, 0), calls: whole(r.calls, 0, 1, 0), tries: whole(r.tries, 1, 1e4, 1) };
    }
    return out;
  }

  /**
   * The saved data, with anything that doesn't look right left out, so a damaged entry never stops the game.
   * results and open are as version 1.0 wrote them: puzzles solved on their own day, which alone make the streak, and
   * the round of the day that is open. Puzzles played after their day keep apart, in later and back, so that they
   * never touch either.
   */
  function clean(raw) {
    var d = { v: 1, results: {}, later: {}, open: null, back: [], settings: { sound: true, music: false, hold: false, labels: false }, seen: false, install: "" };
    if (!raw || typeof raw !== "object") return d;
    d.results = results(raw.results);
    d.later = results(raw.later);
    if (raw.settings && typeof raw.settings === "object") {
      for (var name in d.settings) if (typeof raw.settings[name] === "boolean") d.settings[name] = raw.settings[name];
    }
    d.seen = raw.seen === true;
    if (raw.open && typeof raw.open === "object" && whole(raw.open.day, 1, 1e6, 0)) d.open = raw.open;
    if (Array.isArray(raw.back)) {
      d.back = raw.back.filter(function (o, i, all) {
        return o && typeof o === "object" && whole(o.day, 1, 1e6, 0) && all.findIndex(function (p) { return p && p.day === o.day; }) === i;
      }).slice(0, BACK);
    }
    if (raw.install === "no") d.install = "no";
    return d;
  }

  var data = clean(store.read());
  var saving = true;
  function save() {
    if (saving) store.write(data);
  }

  // ---- The clock of the page. Only the test build moves it.
  var shift = 0;
  function nowMs() { return Date.now() + shift; }
  function today() { return Daily.dayOf(new Date(nowMs())); }

  // ---- The round.
  var rules = new M.Rules();
  var particles = new M.Particles(260);
  var sounds = new M.Sounds();
  var still = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  var day = 1;
  var preview = false;
  // An earlier puzzle is one opened after its day. It counts for no streak, and today's result stays as it is.
  var earlier = false;
  var tries = 1;
  var rest = 0;
  var raised = 0, raisedSpeed = 0;
  var cursor = -1, keyboard = false;
  var overlay = null;
  var hidden = document.hidden;
  var inView = true;
  var lastToday = null;
  var nextDay = 0;

  sounds.muted = !data.settings.sound;
  sounds.music = data.settings.music;

  /** Whether a saved round belongs to this board, as anything read back from storage might not. */
  function fits(s, board, d) {
    if (!s || typeof s !== "object" || s.level !== 0 || s.day !== d || s.n !== board.n) return false;
    var n = board.n;
    if (!Array.isArray(s.lagoon) || !Array.isArray(s.birds) || s.lagoon.length !== n * n || s.birds.length !== n) return false;
    for (var i = 0; i < n * n; i++) if (s.lagoon[i] !== board.lagoon[i]) return false;
    for (i = 0; i < n; i++) if (s.birds[i] !== board.birds[i]) return false;
    if (s.boardGiven !== board.given || s.given !== board.given) return false;
    var full = (1 << n) - 1;
    if (whole(s.standing, 0, full - 1, -1) < 0 || (s.standing & board.given) !== board.given) return false;
    if (typeof s.crosses !== "string" || typeof s.noted !== "string" || !/^[01]*$/.test(s.crosses + s.noted)) return false;
    if (s.crosses.length !== n * n || s.noted.length !== n * n) return false;
    if (!whole(s.hearts, 1, 3, 0) || whole(s.hints, 0, 3, -1) < 0 || whole(s.calls, 0, 1, -1) < 0) return false;
    return typeof s.clock === "number" && isFinite(s.clock) && s.clock >= 0 && s.clock < 1e7;
  }

  function begin(d) {
    var t = today();
    preview = t < 1;
    day = preview ? 0 : Math.max(1, Math.min(d, t));
    earlier = !preview && day < t;
    var made = preview ? Daily.practice() : Daily.boardOf(day);
    rules.startBoard(made.board, day);
    tries = 1;
    rest = 0;
    raised = 0;
    raisedSpeed = 0;
    particles.clear();
    var result = preview ? null : data.results[day] || (earlier ? data.later[day] : null);
    var open = preview ? null : earlier ? backOf(day) : data.open;
    // A round of an earlier day left open, as yesterday's after midnight, waits in the list of earlier puzzles.
    if (!preview && !earlier && data.open && data.open.day < day) {
      if (!data.results[data.open.day]) stash(data.open);
      data.open = null;
      save();
    }
    if (result) {
      solved(result);
    } else if (open && open.day === day) {
      tries = whole(open.tries, 1, 1e4, 1);
      if (open.lost) {
        tries++;
        if (typeof open.clock === "number" && isFinite(open.clock) && open.clock >= 0) rules.clock = F(open.clock);
        keep();
      } else if (fits(open.save, made.board, day)) {
        try {
          rules.load(open.save);
        } catch (e) {
          rules.startBoard(made.board, day);
        }
      }
    }
    rules.hold = data.settings.hold;
    echo.board = null;
    if (rules.phase !== "Playing") follow(0, 1);
    cursor = firstOpen();
    hideNotice();
    shown = {};
    nextDay = 0;
    lastToday = t;
    section.setAttribute("aria-label", earlier ? "Puzzle #" + day + ", played later" : "Today's puzzle");
    address();
  }

  /** Opens another day's puzzle, keeping the round on the board as it is. */
  function go(d) {
    if (rules.phase === "Playing") keep();
    begin(d);
    hit.focus({ preventScroll: true });
  }

  /** The half-done round of an earlier day. One kept by version 1.0 as the open day moves over to the earlier ones. */
  function backOf(d) {
    for (var i = 0; i < data.back.length; i++) if (data.back[i].day === d) return data.back[i];
    if (data.open && data.open.day === d && !data.results[d]) {
      var open = data.open;
      data.open = null;
      stash(open);
      save();
      return open;
    }
    return null;
  }
  // Only a board that somebody has played on is kept: an untouched one has nothing to keep, as its clock hasn't started.
  function started(open) {
    return !!open && (!!open.lost || !!(open.save && open.save.touched));
  }
  function stash(open) {
    if (!started(open)) return;
    data.back = [open].concat(data.back.filter(function (o) { return o.day !== open.day; })).slice(0, BACK);
  }
  function unstash(d) {
    data.back = data.back.filter(function (o) { return o.day !== d; });
  }

  /**
   * The address follows the board on screen, so that a reload, a bookmark or a copied address opens the same one:
   * ?n=3 for puzzle 3 played later, nothing for today's.
   */
  function address() {
    if (!window.history || !history.replaceState) return;
    var rest = location.search.replace(/^\?/, "").split("&").filter(function (p) { return p && !/^n(=|$)/.test(p); });
    if (earlier) rest.push("n=" + day);
    var url = location.pathname + (rest.length ? "?" + rest.join("&") : "") + location.hash;
    if (url === location.pathname + location.search + location.hash) return;
    try { history.replaceState(history.state, "", url); } catch (e) {}
  }

  /** The puzzle a link asks for with ?n=: a number that is out already. Anything else, or none, means today's. */
  function asked() {
    var m = /[?&]n=([^&#]*)/.exec(location.search);
    if (!m || !/^[1-9][0-9]{0,5}$/.test(m[1])) return 0;
    var n = Number(m[1]);
    return n < today() ? n : 0;
  }

  /** A day already solved comes back as its finished board with the card, with nothing left to happen. */
  function solved(result) {
    var n = rules.n;
    rules.standing = (1 << n) - 1;
    rules.phase = "Won";
    rules.hearts = result.hearts;
    rules.hints = 3 - result.hints;
    rules.calls = 1 - result.calls;
    rules.clock = F(result.seconds);
    rules.now = F(3);
    rules.endedAt = 0;
    tries = result.tries;
    rest = 3;
    raised = 1;
    echo.board = rules.board;
    echo.ended = true;
    keepEcho();
  }

  function firstOpen() {
    var n = rules.n;
    for (var r = 0; r < n; r++) if (!rules.stands(r)) return r * n;
    return 0;
  }

  /** Keeps the open round, or forgets it once the day is solved. The preview before day 1 keeps nothing. */
  function keep() {
    if (preview) return;
    if (rules.phase === "Playing") {
      var open = { day: day, tries: tries, save: rules.save() };
      if (earlier) stash(open);
      else data.open = open;
    }
    save();
  }

  function finished() {
    if (rules.phase === "Won") {
      say("Solved in " + Daily.clockText(rules.clock) + ".");
      if (preview) return;
      var result = { seconds: Math.floor(rules.clock), hearts: rules.hearts, hints: 3 - rules.hints, calls: 1 - rules.calls, tries: tries };
      if (earlier) {
        data.later[day] = result;
        unstash(day);
      } else data.results[day] = result;
      if (data.open && data.open.day === day) data.open = null;
      save();
    } else {
      say("No hearts left. " + M.bitCount(rules.standing) + " of " + rules.n + " flamingos found.");
      if (preview) return;
      var lost = { day: day, tries: tries, lost: true, clock: rules.clock };
      if (earlier) stash(lost);
      else data.open = lost;
      save();
    }
  }

  function retry() {
    var clock = rules.clock;
    var next = tries + 1;
    rules.startBoard(Daily.boardOf(day).board, day);
    rules.clock = clock;
    rules.hold = data.settings.hold;
    tries = next;
    rest = 0;
    particles.clear();
    cursor = firstOpen();
    keep();
    hit.focus({ preventScroll: true });
  }

  // ---- App.kt's Echo: sounds and spray for what just happened.
  var echo = { board: null, crossed: 0, cleared: 0, finds: 0, looks: 0, hops: 0, slips: 0, ended: false, chirp: 0, finish: 0 };
  var headBumps = [];

  function keepEcho() {
    echo.crossed = rules.crossed;
    echo.cleared = rules.cleared;
    echo.finds = rules.finds;
    echo.looks = rules.looks;
    echo.hops = rules.hops;
    echo.slips = rules.slips;
  }

  function follow(dt, side) {
    if (rules.board !== echo.board) {
      echo.board = rules.board;
      echo.ended = rules.phase !== "Playing";
      echo.chirp = 0;
      echo.finish = 0;
      particles.clear();
      keepEcho();
    }
    var n = rules.n;
    var s = side / n;
    function middle(at) { return [((at % n) + 0.5) * s, (Math.floor(at / n) + 0.85) * s]; }
    if (rules.crossed > echo.crossed) sounds.play("cross");
    if (rules.cleared > echo.cleared) sounds.play("clear");
    if (rules.looks > echo.looks) sounds.play("chirp");
    if (rules.hops > echo.hops) {
      sounds.play("honk");
      say("A standing flamingo already rules that square out, so the bird hops back. It costs nothing.");
    }
    if (rules.slips > echo.slips) {
      sounds.play("splash");
      var at = middle(rules.slipCell);
      if (!still) {
        particles.burst(at[0], at[1], K.HotDark, 16, s * 7, s * 0.14);
        particles.burst(at[0], at[1], K.White, 10, s * 5, s * 0.1);
      }
      if (rules.hearts > 0) say("No flamingo can stand there. " + rules.hearts + (rules.hearts === 1 ? " heart" : " hearts") + " left.");
    }
    if (rules.finds > echo.finds) {
      var row = Math.max(rules.row, 1);
      var spot = middle(rules.lastRow * n + rules.board.birds[rules.lastRow]);
      sounds.play("find", M.higher(row));
      if (!still) {
        particles.burst(spot[0], spot[1], K.White, 10 + row * 3, s * (5 + row * 0.5), s * 0.11);
        particles.burst(spot[0], spot[1], SPRAY, 6 + row * 2, s * (4 + row * 0.5), s * 0.09);
      }
      echo.chirp = 0.24;
      var count = M.bitCount(rules.standing);
      headBumps[count - 1] = 0;
      if (rules.phase === "Playing") say("Flamingo found, " + count + " of " + n + ".");
    }
    keepEcho();
    if (echo.chirp > 0) {
      echo.chirp -= dt;
      if (echo.chirp <= 0 && rules.phase === "Playing") sounds.play("chirp");
    }
    var over = rules.phase === "Won" || rules.phase === "Lost";
    if (over && !echo.ended) {
      echo.ended = true;
      echo.finish = rules.phase === "Won" ? 0.125 : 0.45;
      finished();
    }
    if (echo.finish > 0) {
      echo.finish -= dt;
      if (echo.finish <= 0 && rules.phase === "Won") {
        sounds.play("win");
        if (!still) particles.confetti(side, side, PETALS, 110);
      } else if (echo.finish <= 0) {
        sounds.play("lose");
      }
    }
    if (dt > 0) particles.step(dt, GRAVITY * side);
  }

  function say(text) {
    live.textContent = "";
    live.textContent = text;
  }

  // ---- Layout, in dp of the Android game. GameScreen.kt's column on a phone; beside a panel on a wide screen.
  var L = null;
  function clamp(v, low, high) { return Math.max(low, Math.min(high, v)); }

  function portrait(W, H) {
    var u = clamp(Math.min(W / 390, H / 760), 1, 1.5);
    var cw = Math.min(W / u, 480), ch = H / u;
    var ox = (W / u - cw) / 2;
    var side = Math.max(120, Math.min(cw - 28, ch - 266));
    var tall = ch - 266 - side >= 70;
    var gap = tall ? 12 : 7, cardsH = tall ? 96 : 70, button = tall ? 58 : 48, label = tall ? 20 : 18;
    var topY = 88 + gap * 2 + cardsH;
    var above = Math.max(0, (ch - 6 - topY - side - button - (tall ? 24 : 22)) * 0.55);
    var speaks = above >= 56;
    var speechH = speaks ? Math.min(74, above - 6) : cardsH;
    return {
      land: false, u: u, W: W, H: H, cw: cw, ch: ch, ox: ox, side: side, tall: tall, gap: gap, speaks: speaks,
      top: { x: ox + 10, y: 6, w: cw - 20, h: 48 + gap + 34 },
      cards: { x: ox + 10, y: 6 + 48 + gap + 34 + gap, w: cw - 20, h: cardsH },
      speech: speaks ? { x: ox + 14, y: topY + (above - speechH) / 2, w: cw - 28, h: speechH } : { x: ox + 10, y: 6 + 48 + gap + 34 + gap, w: cw - 20, h: cardsH },
      board: { x: ox + (cw - side) / 2, y: topY + above, side: side },
      tools: { x: ox + 18, y: ch - 6 - button - 4 - label, w: cw - 36, h: button + 4 + label },
      card: { x: ox + (cw - Math.min(480, cw - 20)) / 2, bottom: 10, w: Math.min(480, cw - 20) },
      roof: 98 + gap,
    };
  }

  function landscape(W, H) {
    var u = clamp(H / 640, 1, 1.6);
    var cw = W / u, ch = H / u, pad = 16, P = 340;
    // On a large screen a board of the full height crowds the page, so it stops at 520 dp and the panel stands beside it.
    var room = Math.min(ch - 2 * pad, cw - P - 3 * pad);
    var side = Math.min(room, 520);
    var ph = Math.min(ch - 2 * pad, Math.max(side, 430));
    var tall = ph >= 430;
    var gap = tall ? 12 : 7, cardsH = tall ? 96 : 70, button = tall ? 58 : 48, label = tall ? 20 : 18;
    var x0 = (cw - (side + pad + P)) / 2;
    var px = x0 + side + pad, py = (ch - ph) / 2;
    var topH = 48 + gap + 34;
    var toolsH = button + 4 + label;
    var cardsY = py + topH + gap;
    var speaks = ph - topH - cardsH - toolsH - 3 * gap >= 74 + gap;
    return {
      land: true, u: u, W: W, H: H, cw: cw, ch: ch, ox: 0, side: side, room: room, tall: tall, gap: gap, speaks: speaks,
      top: { x: px, y: py, w: P, h: topH },
      cards: { x: px, y: cardsY, w: P, h: cardsH },
      speech: speaks ? { x: px, y: cardsY + cardsH + gap, w: P, h: 74 } : { x: px, y: cardsY, w: P, h: cardsH },
      board: { x: x0, y: (ch - side) / 2, side: side },
      tools: { x: px, y: py + ph - toolsH, w: P, h: toolsH },
      card: { x: px, bottom: py, w: P },
      roof: 0,
    };
  }

  function put(el, box, u, height) {
    el.style.left = box.x * u + "px";
    el.style.top = box.y * u + "px";
    el.style.width = box.w + "px";
    el.style.height = height === false ? "" : box.h + "px";
    el.style.transform = "scale(" + u + ")";
  }

  function putCard(el, box, u) {
    el.style.left = box.x * u + "px";
    el.style.top = "auto";
    el.style.bottom = box.bottom * u + "px";
    el.style.width = box.w + "px";
    el.style.transformOrigin = "0 100%";
    el.style.transform = "scale(" + u + ")";
  }

  var stageScale = 1, worldScale = 1;

  function layout() {
    var W = Math.max(1, section.clientWidth), H = Math.max(1, section.clientHeight);
    var P = portrait(W, H);
    L = P;
    if (W > 1.05 * H && W >= 640) {
      var Q = landscape(W, H);
      if (Q.room * Q.u > P.side * P.u) L = Q;
    }
    var u = L.u;
    section.style.setProperty("--u", String(u));
    section.classList.toggle("compact", !L.tall);
    section.classList.toggle("land", L.land);
    put(top, L.top, u);
    put(cards, L.cards, u);
    put(speech, L.speech, u);
    put(tools, L.tools, u);
    putCard(wonCard, L.card, u);
    putCard(lostCard, L.card, u);
    var nw = Math.min(L.land ? 340 : L.cw - 28, 420);
    notice.style.left = ((L.land ? L.top.x : L.ox + (L.cw - nw) / 2)) * u + "px";
    notice.style.top = (L.land ? L.board.y + 12 : L.board.y + 12) * u + "px";
    notice.style.width = nw + "px";
    notice.style.transform = "scale(" + u + ")";
    if (L.land) notice.style.left = (L.board.x + (L.board.side - nw) / 2) * u + "px";

    stageScale = Math.min(window.devicePixelRatio || 1, 2);
    worldScale = Math.min(window.devicePixelRatio || 1, 1.5);
    size(stageCanvas, W, H, stageScale);
    size(worldCanvas, W, H, worldScale);
    worldDrawn = -1;
    pictures();
    shown = {};
    fitAll();
  }

  function size(canvas, w, h, scale) {
    var pw = Math.round(w * scale), ph = Math.round(h * scale);
    if (canvas.width !== pw) canvas.width = pw;
    if (canvas.height !== ph) canvas.height = ph;
  }

  /** The water squares, in CSS pixels, before the board rises after a win. */
  function waterBox() {
    var u = L.u, inset = data.settings.labels ? 18 * u : 0;
    var x = L.board.x * u, y = L.board.y * u, side = L.board.side * u;
    return { x: x + inset, y: y + inset, side: side - inset, inset: inset, outer: { x: x, y: y, side: side } };
  }

  // Small pictures: the rule cards, the heads in the tools and on the lost card, the rules in help.
  function canvasFor(canvas, w, h) {
    var scale = L.u * stageScale;
    var pw = Math.max(1, Math.round(w * scale)), ph = Math.max(1, Math.round(h * scale));
    if (canvas.width !== pw) canvas.width = pw;
    if (canvas.height !== ph) canvas.height = ph;
    var g = canvas.getContext("2d");
    g.setTransform(pw / w, 0, 0, ph / h, 0, 0);
    g.clearRect(0, 0, w, h);
    return g;
  }

  function pictures() {
    ruleCards.forEach(function (card, index) {
      var canvas = card.querySelector("canvas");
      canvas.style.width = canvas.style.height = "";
      var side = Math.max(8, Math.min(canvas.clientWidth, canvas.clientHeight));
      canvas.style.width = canvas.style.height = side + "px";
      M.board.rule(canvasFor(canvas, side, side), index, side, 1);
    });
    Array.prototype.forEach.call(helpSheet.querySelectorAll(".rules-list canvas"), function (canvas, index) {
      M.board.rule(canvasFor(canvas, 48, 48), index, 48, 1);
    });
    var call = L.tall ? 41 : 34;
    M.pen.head(canvasFor(callCanvas, call, call), 0, 0, call, 1, true);
    M.pen.head(canvasFor(lostHead, 26, 26), 0, 0, 26, 1, true);
    headsDrawn = -1;
  }

  var headsDrawn = -1;
  function drawHeads(dt) {
    var n = rules.n, count = M.bitCount(rules.standing);
    var moving = false;
    for (var i = 0; i < headBumps.length; i++) if (headBumps[i] !== undefined && headBumps[i] < 1) moving = true;
    if (!moving && headsDrawn === count * 100 + n) return;
    headsDrawn = count * 100 + n;
    var w = n * 23 + (n - 1), h = 23;
    headsCanvas.style.width = w + "px";
    headsCanvas.style.height = h + "px";
    var g = canvasFor(headsCanvas, w, h);
    for (i = 0; i < n; i++) {
      var grow = 1;
      if (headBumps[i] !== undefined && headBumps[i] < 1) {
        if (still) headBumps[i] = 1;
        else {
          headBumps[i] = Math.min(1, headBumps[i] + dt / 0.34);
          var way = headBumps[i];
          grow = 1 + 0.22 * Math.sin(way * Math.PI) * (1 - way * 0.4);
        }
      }
      var x = i * 24 + 11.5, y = 11.5, big = 23 * grow;
      M.pen.head(g, x - big / 2, y - big / 2, big, 1, i < count);
    }
  }

  // Texts that must fit their box get smaller, as Fitting does on Android.
  function fit(el, largest, least) {
    var size = largest;
    el.style.fontSize = size + "px";
    while (size > least && (el.scrollWidth > el.clientWidth + 0.5 || el.scrollHeight > el.clientHeight + 0.5)) {
      size -= 0.5;
      el.style.fontSize = size + "px";
    }
  }
  function fitAll() {
    var title = wonCard.querySelector("h2");
    title.style.whiteSpace = "nowrap";
    title.style.overflow = "hidden";
    fit(title, 28, 16);
  }

  /** A keyboard player on the board goes on to the card's button, since the board no longer takes moves once the round is over. */
  // A card that shows over the board takes the keyboard's focus with it, or the board's focus ring stays where the board was
  // before it rose. Practice shows no Share button, so the first control the card shows gets it.
  function handOn(card) {
    if (document.activeElement !== hit) return;
    var all = card.querySelectorAll("button, a[href]");
    for (var i = 0; i < all.length; i++) {
      if (all[i].getClientRects().length > 0) { all[i].focus({ preventScroll: true }); return; }
    }
  }

  // ---- What the screen shows, touched only when it changes.
  var shown = {};
  function set(key, value, apply) {
    if (shown[key] === value) return;
    shown[key] = value;
    apply(value);
  }

  function countdown() {
    var at = nowMs();
    var next = preview ? FIRST_DAY.getTime() : Daily.nextMidnight(new Date(at)).getTime();
    var s = Math.max(0, Math.ceil((next - at) / 1000));
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
    return h + ":" + (m < 10 ? "0" : "") + m + ":" + (r < 10 ? "0" : "") + r;
  }

  function messageOf() {
    if (rules.hint) return rules.hint.text;
    if (rules.phase === "Playing" && !rules.touched && rules.finds === 0 && rules.crosses.indexOf(true) < 0) {
      return rules.hold ? "Tap a square to cross it out. Hold where a flamingo belongs." : "Tap a square to cross it out. Double-tap where a flamingo belongs.";
    }
    return null;
  }

  function hud() {
    var n = rules.n;
    var playing = rules.phase === "Playing";
    var count = M.bitCount(rules.standing);
    set("day", (earlier ? "later" : "") + day, function () {
      $("day-name").textContent = earlier ? "Earlier puzzle" : "Flaminook Daily";
      $("day-no").textContent = preview ? "Practice" : "#" + day;
    });
    set("time", Daily.clockText(rules.clock), function (v) { $("time").textContent = v; });
    set("heads", count + "/" + n, function () { headsBox.setAttribute("aria-label", count + " of " + n + " flamingos"); });
    set("hearts", rules.hearts, function (v) {
      paintHearts(heartsBox, v);
      heartsBox.setAttribute("aria-label", v + " of 3 hearts");
      if (shown.heartsSeen !== undefined && !still) bump(heartsBox);
      shown.heartsSeen = v;
    });
    set("rule", rules.looking ? 3 : -1, function (v) {
      ruleCards.forEach(function (card, index) { card.classList.toggle("rim-accent", index === v); });
    });
    var message = messageOf();
    set("message", message, function (v) {
      if (v) {
        speech.querySelector("p").textContent = v;
        speech.hidden = false;
        fit(speech.querySelector("p"), 18, 11);
      } else speech.hidden = true;
    });
    set("cardsHidden", !L.speaks && !!message, function (v) { cards.style.visibility = v ? "hidden" : ""; });
    var undo = rules.undoLeft > 0;
    set("undo", undo, function (v) {
      mark(tool.clear.querySelector("svg"), v ? "Undo" : "Trash", v ? 2.6 : 2);
      tool.clear.querySelector(".label").textContent = v ? "Undo" : "Clear";
    });
    set("clearOn", playing && (undo || rules.crosses.indexOf(true) >= 0), function (v) { tool.clear.disabled = !v; });
    set("calls", playing && rules.calls > 0 ? "on" + rules.calls : "off" + rules.calls, function () {
      tool.call.disabled = !(playing && rules.calls > 0);
      tool.call.querySelector(".badge").textContent = rules.calls;
    });
    set("hints", playing && rules.hints > 0 ? "on" + rules.hints : "off" + rules.hints, function () {
      tool.hint.disabled = !(playing && rules.hints > 0);
      tool.hint.querySelector(".badge").textContent = rules.hints;
      tool.hint.setAttribute("aria-label", "Hint, " + rules.hints + " left");
    });
    set("labelsOn", playing, function (v) { tool.labels.disabled = !v; });
    set("labels", data.settings.labels, function (v) { tool.labels.setAttribute("aria-pressed", v ? "true" : "false"); });
    set("playing", playing, function (v) { hit.style.pointerEvents = v ? "" : "none"; });

    var ended = rules.now - rules.endedAt;
    var result = !playing && ended >= 0.85;
    var won = result && rules.phase === "Won";
    var lost = result && rules.phase === "Lost";
    set("won", won, function (v) {
      wonCard.classList.toggle("shown", v);
      if (v) fillWon();
      if (v) handOn(wonCard);
    });
    set("lost", lost, function (v) {
      lostCard.classList.toggle("shown", v);
      $("lost-more").hidden = !earlier;
      if (v) $("lost-found").textContent = count + " of " + n + " found";
      if (v) handOn(lostCard);
    });
    if (won) {
      var later = today() > day || (preview && today() >= 1);
      set("next", later ? "ready" : countdown(), function (v) {
        var next = $("won-next");
        if (v === "ready") {
          next.textContent = "";
          // Only a puzzle opened after its day says so; one solved on its day and still on screen after midnight doesn't.
          if (earlier) next.appendChild(document.createElement("span")).textContent = data.results[day] ? "Solved on its day." : "Played later, so it doesn't count for your streak.";
          var button = document.createElement("button");
          button.type = "button";
          button.className = "big small accent";
          button.appendChild(document.createElement("span")).textContent = earlier ? "Today's puzzle" : "Play puzzle #" + Math.max(1, today());
          button.addEventListener("click", function () { go(today()); });
          next.appendChild(button);
        } else if (preview) next.textContent = "That was a practice board. Puzzle #1 opens on 26 December, in " + v + ".";
        else next.textContent = "Next puzzle in " + v;
      });
    }
    var fade = L.land ? (won || lost ? 1 : 0) : raised;
    var seen = String(clamp(1 - fade, 0, 1).toFixed(3));
    set("fade", seen, function (v) {
      cards.style.opacity = v;
      tools.style.opacity = v;
      speech.style.opacity = v;
      tools.style.pointerEvents = Number(v) < 0.5 ? "none" : "";
    });
  }

  function paintHearts(box, left) {
    Array.prototype.forEach.call(box.querySelectorAll("svg"), function (svg, i) {
      svg.setAttribute("class", i < left ? "left" : "gone");
      svg.style.color = i < left ? "var(--accent)" : "#bfd6ef";
    });
  }

  function bump(el) {
    el.classList.remove("bump");
    void el.offsetWidth;
    el.classList.add("bump");
  }

  function resultOf(d) {
    return data.results[d] || (earlier ? data.later[d] : null) || null;
  }

  function fillWon() {
    var r = preview ? null : resultOf(day);
    $("won-title").textContent = preview ? "Practice lagoon complete" : earlier ? "Puzzle #" + day + " complete" : "Daily lagoon complete";
    $("won-time").textContent = Daily.clockText(r ? r.seconds : rules.clock);
    var streak = preview || earlier ? 0 : Daily.streakOf(data.results, today());
    $("won-streak").parentNode.style.display = preview || earlier ? "none" : "";
    $("won-streak").textContent = String(streak);
    $("won-earlier").hidden = preview || today() < 2;
    offerHome();
    paintHearts(wonHearts, rules.hearts);
    wonHearts.setAttribute("aria-label", rules.hearts + " of 3 hearts left");
    shareButton.style.display = preview ? "none" : "";
    shareLabel("Share");
    var text = wonCard.querySelector(".share-text");
    if (text) text.remove();
    fitAll();
  }

  // ---- Drawing.
  var water = { board: null, key: "", canvas: null, margin: 0, size: 0 };
  function waterOf(board, side) {
    var scale = stageScale;
    var key = side.toFixed(2) + "|" + scale + "|" + L.u;
    if (water.board === board && water.key === key) return water;
    var n = board.n;
    var margin = Math.ceil((side / n) * 0.075 * 4 + 8 * L.u + 4);
    var full = side + margin * 2;
    var canvas = water.canvas || document.createElement("canvas");
    canvas.width = Math.ceil(full * scale);
    canvas.height = Math.ceil(full * scale);
    var g = canvas.getContext("2d");
    g.setTransform(scale, 0, 0, scale, 0, 0);
    g.clearRect(0, 0, full, full);
    M.board.water(g, board, margin, margin, side, L.u);
    water = { board: board, key: key, canvas: canvas, margin: margin, size: canvas.width / scale };
    return water;
  }

  var worldSeconds = 0, worldDrawn = -1;

  function drawWorld() {
    if (worldDrawn >= 0 && (still || Math.abs(worldSeconds - worldDrawn) <= 0.03)) return;
    wg.setTransform(worldScale, 0, 0, worldScale, 0, 0);
    M.world.draw(wg, L.W, L.H, still ? 0 : worldSeconds);
    worldDrawn = worldSeconds;
  }

  function drawLabels(g, side, inset, u) {
    var n = rules.n, s = side / n;
    g.fillStyle = M.color.css(K.Navy);
    g.font = "700 " + 14 * u + "px Nunito, system-ui, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    for (var i = 0; i < n; i++) {
      g.fillText(String.fromCharCode(65 + i), inset + (i + 0.5) * s, 2 * u);
      g.fillText(String(i + 1), 4 * u, inset + (i + 0.5) * s);
    }
  }

  function drawCursor(g, side) {
    var n = rules.n, s = side / n;
    var x = (cursor % n) * s, y = Math.floor(cursor / n) * s;
    var u = L.u;
    g.lineWidth = 6 * u;
    g.strokeStyle = "rgba(255,255,255,0.95)";
    M.board.rr(g, x + 2 * u, y + 2 * u, s - 4 * u, s - 4 * u, s * 0.22);
    g.stroke();
    g.lineWidth = 3 * u;
    g.strokeStyle = M.color.css(M.Palette.accent2);
    g.stroke();
  }

  function shower(g, w, h, t, alpha, count) {
    var s = Math.min(w, h * 0.62) * 0.034;
    var hot = M.color.css(K.HotLight);
    for (var i = 0; i < count; i++) {
      var a = (i * 0.618034) % 1;
      var b = (i * 0.754878) % 1;
      var big = s * (0.75 + 0.6 * ((i * 0.56984) % 1));
      var y = (b + t * (0.025 + 0.03 * a)) % 1;
      var sway = Math.sin(t * (1 + a) + i) * s * 0.6;
      var inward = a * a * w * 0.3;
      var x = (i % 2 === 0 ? inward : w - inward) + sway;
      var yy = h * (0.1 + 0.68 * y);
      var seen = alpha * Math.min(1, Math.min(y, 1 - y) * 8);
      if (seen <= 0) continue;
      if (i % 3 === 2) {
        M.draw.circle(g, big * 0.42, x, yy + big * 0.06, M.rgba(argb(0xff1c8df0), seen * 0.8));
        M.draw.circle(g, big * 0.36, x, yy, M.rgba(argb(0xff9be7ff), seen));
        M.draw.circle(g, big * 0.12, x - big * 0.12, yy - big * 0.14, M.rgba(K.White, seen));
      } else {
        g.save();
        g.translate(x, yy);
        g.rotate(((i * 67 + Math.sin(t * 1.3 + i) * 40) * Math.PI) / 180);
        var petal = i % 4 === 0 ? argb(0xffffc6df) : K.HotLight;
        M.draw.oval(g, -big * 0.8, -big * 0.4, big * 1.6, big * 0.92, M.rgba(K.HotDark, seen * 0.7));
        M.draw.oval(g, -big * 0.8, -big * 0.46, big * 1.6, big * 0.88, M.rgba(petal, seen));
        M.draw.oval(g, -big * 0.5, -big * 0.32, big * 0.8, big * 0.24, M.rgba(K.White, seen * 0.6));
        g.restore();
      }
    }
    return hot;
  }

  function climbOf() {
    if (L.land) return { climb: 0, fit: 1 };
    var cardH = wonCard.offsetHeight || 244;
    var floor = L.ch - cardH - L.card.bottom - 6;
    var side = L.board.side;
    var fitTo = clamp((floor - L.roof) / side, 0.5, 1);
    var climb = L.board.y + side / 2 - (floor - (side * fitTo) / 2);
    return { climb: climb, fit: fitTo };
  }

  function draw(dt) {
    var W = L.W, H = L.H, u = L.u;
    drawWorld();
    var g = sg;
    g.setTransform(stageScale, 0, 0, stageScale, 0, 0);
    g.clearRect(0, 0, W, H);
    var box = waterBox();
    var outer = box.outer;
    g.save();
    if (!L.land && raised !== 0) {
      var c = climbOf();
      var scale = 1 - (1 - c.fit) * raised;
      g.translate(outer.x + outer.side / 2, outer.y + outer.side / 2 - c.climb * u * raised);
      g.scale(scale, scale);
      g.translate(-outer.side / 2, -outer.side / 2);
    } else g.translate(outer.x, outer.y);
    var cache = waterOf(rules.board, box.side);
    g.drawImage(cache.canvas, box.inset - cache.margin, box.inset - cache.margin, cache.size, cache.size);
    if (data.settings.labels) drawLabels(g, box.side, box.inset, u);
    g.translate(box.inset, box.inset);
    M.board.life(g, rules, box.side, still);
    if (keyboard && cursor >= 0 && rules.phase === "Playing" && document.activeElement === hit) drawCursor(g, box.side);
    particles.draw(g);
    g.restore();
    var ended = rules.now - rules.endedAt;
    if (rules.phase === "Lost" && ended < 1.2) {
      g.fillStyle = M.rgba(K.Navy, 0.2 * Math.sin((ended / 1.2) * Math.PI));
      g.fillRect(0, 0, W, H);
    }
    if (rules.phase === "Won") shower(g, W, H, still ? 0 : ended, still ? 1 : clamp(ended / 0.7, 0, 1), 26);
    drawHeads(dt);
  }

  function placeHit() {
    var box = waterBox();
    hit.style.left = box.x + "px";
    hit.style.top = box.y + "px";
    hit.style.width = box.side + "px";
    hit.style.height = box.side + "px";
  }

  // ---- The loop. Everything moves by the time since the last frame, capped at 1/20 s as kit/GameLoop.kt does, so the
  // game runs at the same speed at 60, 120, 144 or 165 Hz.
  var last = null;
  var manual = false;
  var dayCheck = 0;

  function waiting() {
    return hidden || overlay !== null || !inView;
  }

  /** The board rises above the won card on a spring with Compose's damping 0.8 and stiffness 240. */
  function spring(dt) {
    var target = rules.phase === "Won" && shown.won ? 1 : 0;
    if (still || dt <= 0) {
      if (still) { raised = target; raisedSpeed = 0; }
      return;
    }
    var steps = Math.max(1, Math.ceil(dt / 0.002)), h = dt / steps;
    var c = 2 * 0.8 * Math.sqrt(240);
    for (var i = 0; i < steps; i++) {
      raisedSpeed += (-240 * (raised - target) - c * raisedSpeed) * h;
      raised += raisedSpeed * h;
    }
    if (Math.abs(raised - target) < 1e-4 && Math.abs(raisedSpeed) < 1e-3) { raised = target; raisedSpeed = 0; }
  }

  function tick(dt) {
    var side = waterBox().side;
    if (rules.phase === "Playing") {
      rest = 0;
      rules.step(dt);
    } else {
      if (rest >= 3) return;
      rules.step(dt);
      rest += dt;
    }
    follow(dt, side);
  }

  var keptAt = 0;
  function frame(ts) {
    var dt = last === null ? 0 : clamp((ts - last) / 1000, 0, 0.05);
    last = ts;
    if (!waiting()) {
      tick(dt);
      worldSeconds += dt;
      if (rules.phase === "Playing" && rules.touched) {
        keptAt += dt;
        if (keptAt >= 5) { keptAt = 0; keep(); }
      }
    }
    spring(dt);
    dayCheck += dt;
    if (dayCheck >= 1 || lastToday === null) { dayCheck = 0; checkDay(); }
    hud();
    placeHit();
    draw(dt);
  }

  function loop(ts) {
    if (!manual) frame(ts);
    requestAnimationFrame(loop);
  }

  // ---- Moves. A finger on the board drags as in Fingers.Drag; the keyboard moves a cursor.
  var playedCount = -1;
  function played() {
    var count = rules.moves + rules.finds * 1000 + rules.slips * 100000;
    if (count !== playedCount) {
      playedCount = count;
      if (rules.phase === "Playing") keep();
    }
  }

  function play(move) {
    if (overlay || rules.phase !== "Playing") return;
    rules.play(move);
    played();
  }

  var finger = null;
  function spot(e) {
    var r = hit.getBoundingClientRect();
    return [clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1)];
  }
  hit.addEventListener("pointerdown", function (e) {
    sounds.wake();
    if (finger !== null || (e.pointerType === "mouse" && e.button !== 0)) return;
    e.preventDefault();
    keyboard = false;
    hit.focus({ preventScroll: true });
    finger = e.pointerId;
    try { hit.setPointerCapture(e.pointerId); } catch (err) {}
    var at = spot(e);
    play({ drag: at });
    cursor = rules.cell(at[0], at[1]);
  });
  hit.addEventListener("pointermove", function (e) {
    if (e.pointerId !== finger) return;
    var at = spot(e);
    play({ drag: at });
  });
  function lift(e) {
    if (e.pointerId !== finger) return;
    finger = null;
    if (rules.phase === "Playing") {
      rules.play({ lift: true });
      played();
    }
  }
  hit.addEventListener("pointerup", lift);
  hit.addEventListener("pointercancel", lift);
  hit.addEventListener("lostpointercapture", lift);
  hit.addEventListener("contextmenu", function (e) { e.preventDefault(); });

  function middleOf(at) {
    var n = rules.n;
    return [((at % n) + 0.5) / n, (Math.floor(at / n) + 0.5) / n];
  }

  hit.addEventListener("keydown", function (e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    var n = rules.n;
    var r = Math.floor(cursor / n), c = cursor % n;
    var moved = true;
    switch (e.key) {
      case "ArrowUp": r = Math.max(0, r - 1); break;
      case "ArrowDown": r = Math.min(n - 1, r + 1); break;
      case "ArrowLeft": c = Math.max(0, c - 1); break;
      case "ArrowRight": c = Math.min(n - 1, c + 1); break;
      case "Home": c = 0; break;
      case "End": c = n - 1; break;
      default: moved = false;
    }
    if (moved) {
      e.preventDefault();
      keyboard = true;
      cursor = r * n + c;
      describeCursor();
      return;
    }
    if (e.key === " " || e.key === "x" || e.key === "X") {
      e.preventDefault();
      keyboard = true;
      sounds.wake();
      play({ tap: middleOf(cursor) });
      describeCursor();
    } else if (e.key === "Enter") {
      e.preventDefault();
      keyboard = true;
      sounds.wake();
      play({ place: middleOf(cursor) });
      describeCursor();
    }
  });

  function describeCursor() {
    var n = rules.n, r = Math.floor(cursor / n), c = cursor % n;
    var what = rules.birdOn(cursor) ? "flamingo" : rules.crosses[cursor] ? "crossed out" : "open";
    say(String.fromCharCode(65 + c) + (r + 1) + ", " + what);
  }

  function press(label) {
    sounds.wake();
    if (overlay || rules.phase !== "Playing") return;
    play({ press: label });
    if (label === "Hint" && rules.hint) say(rules.hint.text);
  }

  tool.clear.addEventListener("click", function () { press(rules.undoLeft > 0 ? "Undo" : "Clear"); });
  tool.call.addEventListener("click", function () { press("Call"); });
  tool.hint.addEventListener("click", function () { press("Hint"); });
  tool.labels.addEventListener("click", function () { sounds.wake(); setLabels(!data.settings.labels); });
  $("retry").addEventListener("click", function () { sounds.wake(); retry(); });
  shareButton.addEventListener("click", function () { sounds.wake(); share(); });

  window.addEventListener("keydown", function (e) {
    var target = e.target;
    if (e.key === "Escape" && overlay) { e.preventDefault(); closeOverlay(); return; }
    if (overlay || (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
    var key = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && key === "z") { e.preventDefault(); press("Undo"); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (key === "h") press("Hint");
    else if (key === "f") press("Call");
    else if (key === "u") press("Undo");
    else if (key === "c" || ((e.key === "Backspace" || e.key === "Delete") && target === hit)) {
      if (e.key !== "c" && e.key !== "C") e.preventDefault();
      press(rules.undoLeft > 0 ? "Undo" : "Clear");
    } else if (key === "l") setLabels(!data.settings.labels);
    else if (e.key === "?") openOverlay("help");
  });
  document.addEventListener("pointerdown", function () { sounds.wake(); }, true);
  document.addEventListener("keydown", function () { sounds.wake(); }, true);

  // ---- Help, settings and the earlier puzzles.
  var opener = null;
  var sheets = { help: helpSheet, settings: settingsSheet, earlier: earlierSheet };
  function openOverlay(name) {
    if (overlay) closeOverlay();
    overlay = name;
    opener = document.activeElement;
    var sheet = sheets[name];
    if (name === "help") pictures();
    if (name === "settings") showSettings();
    if (name === "earlier") fillEarlier();
    sheet.hidden = false;
    var first = sheet.querySelector("#" + name + "-close");
    if (first) first.focus({ preventScroll: true });
  }
  function closeOverlay() {
    if (!overlay) return;
    sheets[overlay].hidden = true;
    var was = overlay;
    overlay = null;
    last = null;
    if (was === "help" && !data.seen) {
      data.seen = true;
      save();
    }
    var back = opener && opener !== document.body ? opener : hit;
    back.focus({ preventScroll: true });
  }
  $("help-open").addEventListener("click", function () { openOverlay("help"); });
  $("help-close").addEventListener("click", function () { closeOverlay(); hit.focus({ preventScroll: true }); });
  $("settings-open").addEventListener("click", function () { openOverlay("settings"); });
  $("settings-close").addEventListener("click", closeOverlay);
  $("settings-help").addEventListener("click", function () { closeOverlay(); openOverlay("help"); });
  $("settings-earlier").addEventListener("click", function () { closeOverlay(); openOverlay("earlier"); });
  $("settings-today").addEventListener("click", function () { closeOverlay(); go(today()); });
  $("earlier-close").addEventListener("click", closeOverlay);
  $("earlier-today").addEventListener("click", function () { closeOverlay(); go(today()); });
  $("won-earlier").addEventListener("click", function () { openOverlay("earlier"); });
  $("lost-today").addEventListener("click", function () { go(today()); });
  [helpSheet, settingsSheet, earlierSheet].forEach(function (sheet) {
    sheet.addEventListener("pointerdown", function (e) { if (e.target === sheet) closeOverlay(); });
  });
  // Tab stays inside an open sheet.
  [helpSheet, settingsSheet, earlierSheet].forEach(function (sheet) {
    sheet.addEventListener("keydown", function (e) {
      if (e.key !== "Tab") return;
      var items = Array.prototype.filter.call(sheet.querySelectorAll("button, input, a[href]"), function (el) { return el.offsetParent !== null; });
      if (!items.length) return;
      var first = items[0], end = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); end.focus(); }
      else if (!e.shiftKey && document.activeElement === end) { e.preventDefault(); first.focus(); }
    });
  });

  var switches = { sound: $("set-sound"), music: $("set-music"), hold: $("set-hold"), labels: $("set-labels") };
  // iPhones and iPads offer no button to install a page; Safari's Share menu does it, so Settings says where.
  var apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  function showSettings() {
    for (var name in switches) switches[name].checked = data.settings[name];
    $("settings-earlier").hidden = preview || today() < 2;
    $("settings-today").hidden = !earlier;
    $("ios-home").hidden = !apple || standalone();
  }

  // ---- The earlier puzzles: every one since #1, newest first, with the result of each.
  function fillEarlier() {
    var list = $("earlier-list");
    list.textContent = "";
    var rows = document.createDocumentFragment();
    for (var d = today() - 1; d >= 1; d--) {
      var mine = mineOf(d);
      var row = document.createElement("button");
      row.type = "button";
      row.className = "day-row " + mine.kind;
      row.dataset.day = String(d);
      row.appendChild(document.createElement("b")).textContent = "#" + d;
      row.appendChild(document.createElement("span")).textContent = Daily.labelOf(d);
      var end = row.appendChild(document.createElement("span"));
      end.className = "mine";
      end.textContent = mine.text;
      var n = Daily.sizeOf(d);
      row.setAttribute("aria-label", "Puzzle " + d + ", " + Daily.names[Daily.weekdayOf(d)] + ", " + n + " by " + n + ", " + mine.words);
      if (earlier && d === day) row.setAttribute("aria-current", "true");
      rows.appendChild(document.createElement("li")).appendChild(row);
    }
    list.appendChild(rows);
    list.scrollTop = 0;
  }
  function mineOf(d) {
    var r = data.results[d], l = data.later[d];
    if (r) return { kind: "done", text: Daily.clockText(r.seconds), words: "solved on its day in " + Daily.clockText(r.seconds) };
    if (l) return { kind: "done", text: Daily.clockText(l.seconds) + " later", words: "solved later in " + Daily.clockText(l.seconds) };
    var open = data.back.some(function (o) { return o.day === d && started(o); }) || (data.open && data.open.day === d && started(data.open));
    if (open) return { kind: "open", text: "Started", words: "started" };
    return { kind: "new", text: "Play", words: "not played yet" };
  }
  $("earlier-list").addEventListener("click", function (e) {
    var row = e.target.closest && e.target.closest(".day-row");
    if (!row) return;
    closeOverlay();
    go(Number(row.dataset.day));
  });
  function setLabels(on) {
    data.settings.labels = on;
    switches.labels.checked = on;
    save();
  }
  switches.sound.addEventListener("change", function () {
    data.settings.sound = switches.sound.checked;
    sounds.muted = !data.settings.sound;
    save();
  });
  switches.music.addEventListener("change", function () {
    data.settings.music = switches.music.checked;
    sounds.wake();
    sounds.setMusic(data.settings.music);
    save();
  });
  switches.hold.addEventListener("change", function () {
    data.settings.hold = switches.hold.checked;
    rules.hold = data.settings.hold;
    save();
  });
  switches.labels.addEventListener("change", function () { setLabels(switches.labels.checked); });

  // ---- Sharing: the phone's share sheet where there is one to a finger, the clipboard otherwise.
  // A puzzle that isn't today's any more is shared with its own number in the link, so the friend gets the same board.
  function shareText() {
    var r = preview ? null : resultOf(day);
    if (!r) return "";
    var past = day < today();
    var result = { day: day, seconds: r.seconds, hearts: r.hearts, hints: r.hints, calls: r.calls, tries: r.tries, later: !data.results[day] };
    result.streak = earlier ? 0 : Daily.streakOf(data.results, today());
    return Daily.shareText(result, past ? cfg.link + "?n=" + day : cfg.link);
  }
  function shareLabel(text) { shareButton.querySelector("span").textContent = text; }
  var labelTimer = 0;
  function copied() {
    shareLabel("Copied");
    say("Your result is copied. Paste it anywhere.");
    clearTimeout(labelTimer);
    labelTimer = setTimeout(function () { shareLabel("Share"); }, 2000);
  }
  function share() {
    var text = shareText();
    if (!text) return;
    var coarse = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    if (coarse && navigator.share) {
      navigator.share({ text: text }).catch(function (e) { if (!e || e.name !== "AbortError") copy(text); });
      return;
    }
    copy(text);
  }
  function copy(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(copied, function () { oldCopy(text); });
    else oldCopy(text);
  }
  function oldCopy(text) {
    var area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "0";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    document.body.removeChild(area);
    if (ok) copied();
    else showText(text);
  }
  // Where nothing can be copied, the text stands in the card to be selected by hand.
  function showText(text) {
    var area = wonCard.querySelector(".share-text");
    if (!area) {
      area = document.createElement("textarea");
      area.className = "share-text";
      area.readOnly = true;
      area.setAttribute("aria-label", "Your result to copy");
      wonCard.querySelector(".buttons").after(area);
    }
    area.value = text;
    area.focus();
    area.select();
    shareLabel("Select and copy");
    say("Your result is in the box below the Share button. Copy it from there.");
  }

  // ---- The home screen. A browser that can install the page says so with beforeinstallprompt; the page keeps that and
  // offers it as one quiet line on the card of a solved puzzle from day 2 on, never as a pop-up. Declined once, never again.
  var installer = null;
  function standalone() {
    return (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
  }
  // Not where storage is blocked: a "no" couldn't be kept, so the line would come back after every win.
  function offerHome() {
    var line = $("install");
    var on = !!installer && store.works && data.install !== "no" && !preview && today() >= 2 && !standalone();
    if (line.hidden === !on) return;
    var had = line.contains(document.activeElement);
    line.hidden = !on;
    if (had) shareButton.focus({ preventScroll: true });
  }
  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    installer = e;
    if (shown.won) offerHome();
  });
  window.addEventListener("appinstalled", function () {
    installer = null;
    offerHome();
  });
  $("install-add").addEventListener("click", function () {
    var ask = installer;
    if (!ask) return;
    installer = null;
    var after = function (choice) {
      if (!choice || choice.outcome !== "accepted") {
        data.install = "no";
        save();
      }
      offerHome();
    };
    try {
      ask.prompt();
      Promise.resolve(ask.userChoice).then(after, function () { offerHome(); });
    } catch (e) {
      offerHome();
    }
  });
  $("install-no").addEventListener("click", function () {
    data.install = "no";
    save();
    offerHome();
  });

  // ---- The page's own copy of its files, so that it opens without a connection: sw.js, for this folder alone.
  // With M.config.worker off the page takes its worker away again; REPORT.md says how to switch it off for good.
  (function () {
    var workers = null;
    try { workers = navigator.serviceWorker || null; } catch (e) { workers = null; }
    if (!workers) return;
    var scope = new URL("./", location.href).href;
    if (cfg.worker) {
      var start = function () {
        try { workers.register("sw.js", { scope: "./", updateViaCache: "none" }).catch(function () {}); } catch (e) {}
      };
      if (document.readyState === "complete") start();
      else window.addEventListener("load", start);
    } else if (workers.getRegistrations) {
      workers.getRegistrations().then(function (all) {
        all.forEach(function (r) { if (r.scope === scope) r.unregister(); });
      }).catch(function () {});
      // The kept files go too, because a removed worker never runs tools/sw-off.js, which would delete them otherwise.
      try {
        caches.keys().then(function (keys) {
          keys.forEach(function (key) { if (key.indexOf("flaminook-daily-") === 0) caches.delete(key); });
        }).catch(function () {});
      } catch (e) {}
    }
  })();

  // ---- The day turns at local midnight while the page is open.
  // An earlier puzzle on screen stays as it is; the notice offers the new one.
  function checkDay() {
    var t = today();
    if (t === lastToday) return;
    var was = lastToday;
    lastToday = t;
    if (preview && t >= 1) showNotice("Puzzle #1 is open now.", 1);
    else if (!preview && t > day && t > was) {
      if (rules.phase === "Playing") keep();
      showNotice("Puzzle #" + t + " is ready.", t);
    }
    shown.next = null;
    if (shown.won) {
      $("won-earlier").hidden = preview || t < 2;
      offerHome();
    }
    if (overlay === "earlier") fillEarlier();
    if (overlay === "settings") showSettings();
  }
  function showNotice(text, target) {
    nextDay = target;
    notice.querySelector("p").textContent = text;
    notice.hidden = false;
    say(text);
  }
  function hideNotice() { notice.hidden = true; }
  notice.querySelector("button").addEventListener("click", function () { go(nextDay || today()); });

  // ---- The tab, the window and the view.
  function setHidden(now) {
    hidden = now;
    sounds.setHidden(now);
    if (now && rules.phase === "Playing") keep();
    last = null;
  }
  document.addEventListener("visibilitychange", function () { setHidden(document.hidden); });
  window.addEventListener("pagehide", function () { if (rules.phase === "Playing") keep(); });
  if (window.IntersectionObserver) {
    new IntersectionObserver(function (entries) {
      var e = entries[entries.length - 1];
      inView = e.isIntersecting && e.intersectionRatio >= 0.35;
      last = null;
    }, { threshold: [0, 0.35, 0.6] }).observe(section);
  }
  if (window.ResizeObserver) new ResizeObserver(function () { layout(); }).observe(section);
  else window.addEventListener("resize", layout);
  if (window.matchMedia) {
    var motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    var follows = function () { still = motion.matches; worldDrawn = -1; };
    if (motion.addEventListener) motion.addEventListener("change", follows);
  }

  // ---- Start. The test build may start at another local time, given as ?at=2026-12-26T10:00, so that reloads keep it.
  if (test) {
    var at = /[?&]at=(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)(?::(\d\d))?/.exec(location.search);
    if (at) shift = new Date(+at[1], at[2] - 1, +at[3], +at[4], +at[5], +(at[6] || 0)).getTime() - Date.now();
  }
  showSettings();
  begin(asked() || Math.max(1, today()));
  layout();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { layout(); });
  if (!data.seen) openOverlay("help");
  requestAnimationFrame(loop);

  if (!test) return;

  // Only in the test build: a movable clock, frames by hand and readouts for the checks.
  sounds.heard = [];
  window.__daily = {
    rules: function () { return rules; },
    data: function () { return data; },
    store: store,
    sounds: sounds,
    particles: particles,
    layout: function () { return L; },
    begin: begin,
    go: go,
    today: today,
    // A stand-in for the browser's offer to install, which a headless browser never makes.
    offer: function (outcome) {
      var e = new Event("beforeinstallprompt", { cancelable: true });
      e.prompted = 0;
      e.prompt = function () { e.prompted++; return Promise.resolve(); };
      e.userChoice = Promise.resolve({ outcome: outcome || "dismissed", platform: "web" });
      window.dispatchEvent(e);
      return e;
    },
    shift: function (ms) { shift = ms; dayCheck = 1; return today(); },
    // Moves the clock so that it reads the given local time now.
    setNow: function (year, month, date, hours, minutes, seconds) {
      shift = new Date(year, month, date, hours || 0, minutes || 0, seconds || 0).getTime() - Date.now();
      dayCheck = 1;
      return today();
    },
    still: function (on) { still = !!on; worldDrawn = -1; return still; },
    manual: function (on) {
      manual = !!on;
      last = null;
      this.clock = 0;
      if (manual) frame(0);
      return manual;
    },
    clock: 0,
    frames: function (n, ms) {
      for (var i = 0; i < n; i++) {
        this.clock += ms;
        frame(this.clock);
      }
      return this.state();
    },
    // Where a square's middle is on the screen, for real pointer events.
    point: function (row, col) {
      var r = hit.getBoundingClientRect(), n = rules.n;
      return { x: Math.round(r.left + ((col + 0.5) / n) * r.width), y: Math.round(r.top + ((row + 0.5) / n) * r.height) };
    },
    state: function () {
      var n = rules.n;
      var lights = M.board.lights(rules);
      return {
        today: today(), day: day, preview: preview, phase: rules.phase, n: n, found: M.bitCount(rules.standing), hearts: rules.hearts,
        hints: rules.hints, calls: rules.calls, clock: rules.clock, now: rules.now, tries: tries, raised: raised, rest: rest,
        crosses: rules.crosses.filter(Boolean).length, looking: rules.looking, hint: rules.hint ? rules.hint.text : null,
        lit: lights.lit.map(function (on, at) { return on ? at : -1; }).filter(function (at) { return at >= 0; }),
        won: !!shown.won, lost: !!shown.lost, overlay: overlay, notice: notice.hidden ? null : notice.querySelector("p").textContent,
        storage: store.works, results: data.results, open: data.open, particles: particles.bits.length, worldSeconds: worldSeconds,
        earlier: earlier, later: data.later, back: data.back.map(function (o) { return o.day; }), install: data.install,
        offered: !$("install").hidden, address: location.pathname + location.search,
        heard: sounds.heard.map(function (h) { return h.name; }), land: L.land, u: L.u, side: L.board.side, message: messageOf(),
        birds: rules.board.birds.slice(), lagoon: rules.board.lagoon.slice(), given: rules.board.given, standing: rules.standing,
      };
    },
    shareText: shareText,
  };
})();

})();
