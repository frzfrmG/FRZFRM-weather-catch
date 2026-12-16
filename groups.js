/* Jarful: groups.
   Private groups for family and friends, with a leaderboard that starts again every Monday. Everyone in a group sees
   the others' names, their points this week and the jars they catch, and can send a quick reaction to a catch: an emoji
   or one of a few set lines, never typed messages. Nobody sees where anyone is, or anyone's photos.

   Groups run on Firebase (Anonymous sign-in and Firestore). Its web config goes in groups-config.js and its rules are in
   firestore.rules. Without a config the Groups tab stays hidden and nothing here runs. The Firebase code is only fetched
   for someone who's in a group, starts or joins one, or opens an invite link.

   In Firestore, for each group:
     jarful_codes/<CODE>                 { g: the group's id, n: its name, p: [{ n, c }] the names shown on the invite }
     jarful_groups/<gid>                 { name, code, owner, ts, m: { uid: { n: name, c: colour, j: joined, k: code } } }
     jarful_groups/<gid>/weeks/<monday>  { s: { uid: { p: points, k: jars, b: best jar, t: last points } } }
     jarful_groups/<gid>/days/<day>      { c: { uid: { key: a catch } }, x: { uid: { key: a reaction } } }
   On this phone (localStorage): which groups you're in, the name you go by, and catches still to send.
   The week's points themselves are kept by app.js, with the rest of your jars (S.wk). */
(function () {
  'use strict';
  var WC = window.WC = window.WC || {};
  var TEST = /[?&]test=1(&|$)/.test(location.search);
  var CFG = window.JARFUL_FIREBASE || null;
  // tests run against the Firebase emulators on the same computer
  if (TEST && /[?&]emu=1(&|$)/.test(location.search)) CFG = { apiKey: 'demo-key', authDomain: 'demo-jarful.firebaseapp.com', projectId: 'demo-jarful', emulator: true };
  var FB_V = '13.5.1';
  var KEY = 'jarful-groups-1';
  var MAXG = 5, MAXM = 20, NAME_MAX = 24, GNAME_MAX = 40, FEED_MAX = 30;
  // invite codes: no vowels, so they never spell a word, and no 0, 1 or L, so they're easy to read out. And a few
  // more that nobody wants in a family chat
  var AB = 'BCDFGHJKMNPQRSTVWXZ23456789';
  var BAD = ['FCK', 'FK', 'CNT', 'KNT', 'SHT', 'DCK', 'DK', 'CCK', 'PNS', 'TWT', 'WNK', 'FGT', 'NGR', 'NGG', 'KKK', 'XXX', 'SX', 'PSS', 'BTCH', 'WTF', 'STFU', 'JZZ', 'PRN', 'KYS', 'KMS', '69', '666', '88', '14', '420'];
  // everyone's colour in a group (your own is the app's main colour, set in groups.css)
  var COLORS = ['#3F6FB5', '#B8466A', '#5C7F4B', '#2F8577', '#8A5A92', '#B85A2E', '#4D5FA6', '#8C6D2A', '#3D7F98', '#A04A5E', '#5F6F33', '#6B4E9E'];
  var EMOJI = ['👏', '😂', '🔥', '😮', '🌧️', '🏆'];
  var LINES = ['How?!', 'Get outside!', 'Show-off.', 'Not fair.', 'Respect.', 'I’m coming for you.'];
  var GLOW = { rare: '#7DB4FF', epic: '#C4A0FF', legendary: '#FFC766' };
  var MIN = 60000, HOUR = 3600000, DAY = 86400000;
  var RU = null, SKY = null, AN = null;
  var A = null; // the app (app.js hands it over when it starts)
  var F = null; // Firebase, once it's loaded: { a: auth, f: firestore, db, uid }

  var I = {
    crown: '<svg class="gp-crown" viewBox="0 0 24 24" width="17" height="17" fill="currentColor" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" aria-hidden="true"><path d="M4.6 17.5L3.4 7.5l4.8 3.6L12 4.5l3.8 6.6 4.8-3.6-1.2 10z"></path></svg>',
    dots: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><circle cx="5.5" cy="12" r="1.9"></circle><circle cx="12" cy="12" r="1.9"></circle><circle cx="18.5" cy="12" r="1.9"></circle></svg>',
    smile: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="12" r="7.5"></circle><path d="M8 14c.8 1.1 1.8 1.7 3 1.7s2.2-.6 3-1.7"></path><path d="M8.6 9.6h.01M13.4 9.6h.01"></path><path d="M19 3.5v5M16.5 6h5"></path></svg>',
    chev: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"></path></svg>',
    down: '<svg class="gp-dn" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"></path></svg>',
    plus: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"></path></svg>',
    bolt: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 2.5L5 13.5h6l-1 8 8-11h-6z"></path></svg>',
    tick: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"></path></svg>',
    cross: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"></path></svg>',
    people: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8.6" r="3.1"></circle><path d="M3.6 19.4c.7-3.1 2.8-4.9 5.4-4.9s4.7 1.8 5.4 4.9"></path><circle cx="16.6" cy="9.6" r="2.5"></circle><path d="M15.6 14.5c2.4-.3 4.3 1.3 4.9 4.3"></path></svg>'
  };

  /* ---------- small helpers ---------- */

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function num(v) { return typeof v === 'number' && isFinite(v) ? v : 0; }
  function whole(v) { return Math.max(0, Math.round(num(v))); }
  function fmt(n) { return whole(n).toLocaleString('en-GB'); }
  function plural(n, one, many) { return n === 1 ? one : (many || one + 's'); }
  function cap(s) { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); }
  function suffix(n) { var s = n % 100; return s >= 11 && s <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'; }
  function nth(n) { return n + suffix(n); }
  function words(n) { return ['no', 'one', 'two', 'three'][n] || String(n); }
  function now() { return A ? A.now() : Date.now(); }
  function hm(t) { var d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function dayStart(t) { var d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); }
  function today() { return RU.dayKey(now()); }
  function yesterday() { return RU.dayKey(dayStart(now()) - 12 * HOUR); }
  function lastWeek() { return RU.weekKey(RU.weekStart(now()) - 3 * DAY); }
  /* days of this week still to come, today included: 7 on a Monday, 1 on a Sunday */
  function daysLeft() { return 7 - (new Date(now()).getDay() + 6) % 7; }
  function leftText(n) { return n <= 1 ? 'ends tonight' : n + ' days left'; }
  /* when someone last earned points, for the leaderboard */
  function ago(t) {
    if (!t) return '';
    var d = Math.max(0, now() - t);
    if (d < 2 * MIN) return 'just now';
    if (d < HOUR) return Math.floor(d / MIN) + ' min ago';
    if (RU.dayKey(t) === today()) return d < 6 * HOUR ? Math.floor(d / HOUR) + 'h ago' : hm(t);
    if (RU.dayKey(t) === yesterday()) return 'yesterday';
    return Math.max(2, Math.round((dayStart(now()) - dayStart(t)) / DAY)) + ' days ago';
  }
  /* when a catch was made, in the feed */
  function when(t) {
    var d = Math.max(0, now() - t);
    if (d < 2 * MIN) return 'just now';
    if (d < HOUR) return Math.floor(d / MIN) + ' min ago';
    if (d < 3 * HOUR && RU.dayKey(t) === today()) return Math.floor(d / HOUR) + 'h ago';
    return hm(t);
  }
  /* Dad · Dad and Mum · Dad, Mum and Sam · Dad, Mum and 3 others */
  function listText(names) {
    if (names.length <= 1) return names[0] || '';
    if (names.length > 3) return names.slice(0, 2).join(', ') + ' and ' + (names.length - 2) + ' others';
    return names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
  }
  /* a name cut to fit, never through the middle of an emoji. max counts as the Firestore rules do, in UTF-16 units */
  var SEG = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('en', { granularity: 'grapheme' }) : null;
  function cleanName(s, max) {
    var t = String(s === null || s === undefined ? '' : s).replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, '').replace(/\s+/g, ' ').trim();
    max = max || NAME_MAX;
    if (t.length <= max) return t;
    var parts = SEG ? Array.from(SEG.segment(t), function (x) { return x.segment; }) : Array.from(t), out = '';
    for (var i = 0; i < parts.length && out.length + parts[i].length <= max; i++) out += parts[i];
    return out.trim();
  }
  function okId(s) { return typeof s === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(s); }
  function okKey(s) { return typeof s === 'string' && /^k[0-9a-z]{1,12}_[a-z0-9_]{1,40}$/.test(s); }
  function normCode(s) {
    s = String(s || '').toUpperCase().replace(/[\s-]+/g, '');
    if (s.length !== 6) return '';
    for (var i = 0; i < 6; i++) if (AB.indexOf(s.charAt(i)) === -1) return '';
    return s;
  }
  function makeCode() {
    for (var n = 0; n < 50; n++) {
      var a = new Uint32Array(6), s = '';
      crypto.getRandomValues(a);
      for (var i = 0; i < 6; i++) s += AB.charAt(a[i] % AB.length);
      if (!BAD.some(function (w) { return s.indexOf(w) !== -1; })) return s;
    }
    return s;
  }
  function warn(e) { try { console.warn('groups:', e && (e.code || e.message) || e); } catch (x) {} }
  /* gives up waiting after ms: a write made with no signal otherwise waits until there is one */
  function within(p, ms) {
    return new Promise(function (ok, no) {
      var t = setTimeout(function () { var e = new Error('No answer'); e.code = 'deadline-exceeded'; no(e); }, ms);
      p.then(function (v) { clearTimeout(t); ok(v); }, function (e) { clearTimeout(t); no(e); });
    });
  }
  function offline() { return typeof navigator !== 'undefined' && navigator.onLine === false; }
  function errCode(e) { return String(e && e.code || '').replace(/^(firestore|auth)\//, ''); }

  /* ---------- this phone's groups ---------- */

  function clean(o) {
    o = o && typeof o === 'object' ? o : {};
    var out = { groups: [], cur: '', name: '', rx: 0, out: [] };
    (Array.isArray(o.groups) ? o.groups : []).forEach(function (g) {
      if (!g || !okId(g.id) || out.groups.length >= MAXG || out.groups.some(function (x) { return x.id === g.id; })) return;
      out.groups.push({ id: g.id, name: cleanName(g.name, GNAME_MAX), code: normCode(g.code) });
    });
    out.cur = out.groups.some(function (g) { return g.id === o.cur; }) ? o.cur : out.groups.length ? out.groups[0].id : '';
    out.name = cleanName(o.name);
    out.rx = num(o.rx);
    out.out = (Array.isArray(o.out) ? o.out : []).filter(function (x) {
      return x && okId(x.g) && /^\d{4}-\d{2}-\d{2}$/.test(x.day) && okKey(x.key) && (x.del || (x.v && typeof x.v === 'object'));
    }).slice(-200);
    return out;
  }
  function load() { try { return clean(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch (e) { return clean(null); } }
  var L = load();
  function store() { try { localStorage.setItem(KEY, JSON.stringify(L)); } catch (e) {} }
  function mine(gid) { return L.groups.filter(function (g) { return g.id === gid; })[0] || null; }

  /* what's going on right now */
  var R = {
    state: CFG ? 'idle' : 'off', // off (no Firebase project), idle, connecting, on, down
    setup: null, conn: null,
    g: null,       // the group on show: { id, doc, week, wk, today, yday, days, base, prev }
    subs: [],      // its listeners
    mode: '',      // '' (the group, or the welcome), start, code, invite
    invite: null,  // the invite being looked at: { code, state: look | ready | gone | many | full | down, g, n, p }
    form: { gname: '', name: '', code: '' },
    err: '', busy: false,
    tray: '',      // the catch whose reactions are open: day|uid|key
    shown: '',     // what the Groups page is showing, so a form isn't redrawn under someone's fingers
    myP: 0, myW: '', sig: '',
    pushT: 0, flushT: 0, flushing: false, paintQ: 0, stripHtml: null,
    sheetFn: null, note: null
  };

  /* ---------- Firebase ---------- */

  function setup() {
    if (R.setup) return R.setup;
    var base = 'https://www.gstatic.com/firebasejs/' + FB_V + '/';
    R.setup = Promise.all(['firebase-app.js', 'firebase-auth.js', 'firebase-firestore.js'].map(function (f) { return import(base + f); })).then(function (m) {
      var opts = {};
      ['apiKey', 'authDomain', 'projectId', 'storageBucket', 'messagingSenderId', 'appId'].forEach(function (k) { if (CFG[k]) opts[k] = CFG[k]; });
      var app = m[0].initializeApp(opts, 'jarful-groups');
      var au = m[1].getAuth(app), db = m[2].getFirestore(app);
      if (CFG.emulator) {
        m[2].connectFirestoreEmulator(db, '127.0.0.1', 8080);
        m[1].connectAuthEmulator(au, 'http://127.0.0.1:9099', { disableWarnings: true });
      }
      F = { a: m[1], f: m[2], au: au, db: db, uid: '' };
      return F;
    });
    // a download that fails can be tried again later
    R.setup.catch(function () { R.setup = null; });
    return R.setup;
  }
  /* signs in without an account: Firebase keeps the same anonymous player on this phone from then on */
  function connect() {
    if (!CFG) return Promise.reject(new Error('Groups are off'));
    if (R.conn) return R.conn;
    R.state = 'connecting';
    paintSoon();
    R.conn = within(setup(), 20000).then(function () {
      return within(new Promise(function (ok, no) {
        var off = F.a.onAuthStateChanged(F.au, function (u) { if (u) { off(); ok(u); } }, function (e) { off(); no(e); });
        F.a.signInAnonymously(F.au).catch(function (e) { off(); no(e); });
      }), 20000);
    }).then(function (u) {
      F.uid = u.uid;
      R.state = 'on';
      watch();
      push();
      flush();
      paintSoon();
      return F;
    }, function (e) {
      warn(e);
      R.state = 'down';
      R.conn = null;
      paintSoon();
      throw e;
    });
    return R.conn;
  }
  function gref(gid) { return F.f.doc(F.db, 'jarful_groups', gid); }
  function cref(code) { return F.f.doc(F.db, 'jarful_codes', code); }
  function wref(gid, wk) { return F.f.doc(F.db, 'jarful_groups', gid, 'weeks', wk); }
  function dref(gid, day) { return F.f.doc(F.db, 'jarful_groups', gid, 'days', day); }
  function path() { var P = F.f.FieldPath; return new (P.bind.apply(P, [null].concat([].slice.call(arguments))))(); }

  /* the names shown on an invite, from a group's people, earliest first */
  function inviteNames(m) {
    return Object.keys(m || {}).map(function (u) { return m[u]; }).filter(function (s) { return s && typeof s === 'object'; })
      .sort(function (a, b) { return num(a.j) - num(b.j); }).slice(0, MAXM)
      .map(function (s) { return { n: cleanName(s.n) || 'Someone', c: whole(s.c) % COLORS.length }; });
  }

  function create(gname, name) {
    return connect().then(function () {
      var gid = F.f.doc(F.f.collection(F.db, 'jarful_groups')).id, tries = 0;
      function attempt() {
        var code = makeCode(), m = {};
        m[F.uid] = { n: name, c: 0, j: Math.round(now()), k: code };
        var b = F.f.writeBatch(F.db);
        b.set(gref(gid), { name: gname, code: code, owner: F.uid, ts: Math.round(now()), m: m });
        b.set(cref(code), { g: gid, n: gname, p: inviteNames(m) });
        // a code someone else already has is refused: pick another
        return within(b.commit(), 15000).then(function () { return { id: gid, name: gname, code: code }; }, function (e) {
          if (errCode(e) === 'permission-denied' && ++tries < 6) return attempt();
          throw e;
        });
      }
      return attempt();
    }).then(function (g) { addLocal(g, name); return g; });
  }
  function lookup(code) {
    return connect().then(function () { return F.f.getDoc(cref(code)); }).then(function (s) {
      var d = s.exists() ? s.data() : null;
      if (!d || !okId(d.g)) return null;
      var p = (Array.isArray(d.p) ? d.p : []).filter(function (x) { return x && typeof x === 'object'; }).slice(0, MAXM)
        .map(function (x) { return { n: cleanName(x.n) || 'Someone', c: whole(x.c) % COLORS.length }; });
      return { code: code, g: d.g, n: cleanName(d.n, GNAME_MAX) || 'A group', p: p };
    });
  }
  function join(inv, name) {
    var used = inv.p.map(function (x) { return x.c; }), c = 0;
    while (used.indexOf(c) !== -1 && c < COLORS.length - 1) c += 1;
    var b = F.f.writeBatch(F.db);
    // the seat carries the code it was taken with: the rules only let people in with the group's current code
    b.update(gref(inv.g), path('m', F.uid), { n: name, c: c, j: Math.round(now()), k: inv.code });
    b.update(cref(inv.code), { p: F.f.arrayUnion({ n: name, c: c }) });
    return within(b.commit(), 15000).then(function () { addLocal({ id: inv.g, name: inv.n, code: inv.code }, name); });
  }
  function addLocal(g, name) {
    if (!mine(g.id)) L.groups.push({ id: g.id, name: g.name, code: g.code });
    L.cur = g.id;
    if (name) L.name = name;
    store();
    R.myW = '';
    watch();
    push();
    paintSoon();
  }
  function dropLocal(gid) {
    L.groups = L.groups.filter(function (g) { return g.id !== gid; });
    L.out = L.out.filter(function (o) { return o.g !== gid; });
    if (L.cur === gid) L.cur = L.groups.length ? L.groups[0].id : '';
    store();
    R.tray = '';
    watch();
    paintSoon();
  }
  function leave(gid) {
    var g = R.g && R.g.id === gid ? R.g : null, d = g && g.doc;
    if (!d) return Promise.reject(new Error('The group isn’t loaded'));
    var m = Object.assign({}, d.m), own = d.owner === F.uid;
    delete m[F.uid];
    var others = Object.keys(m).sort(function (a, b) { return num(m[a].j) - num(m[b].j); });
    // first the invite's names (while still in the group, which the rules need), then the seat itself
    var first = others.length ? F.f.updateDoc(cref(d.code), { p: inviteNames(m) }) : own ? F.f.deleteDoc(cref(d.code)) : Promise.resolve();
    return first.catch(warn).then(function () {
      // whoever has been in it longest runs the group next
      if (own && others.length) return F.f.updateDoc(gref(gid), 'owner', others[0], path('m', F.uid), F.f.deleteField());
      return F.f.updateDoc(gref(gid), path('m', F.uid), F.f.deleteField());
    }).then(function () { dropLocal(gid); });
  }
  /* the owner: a new invite code (the old link stops working), and taking someone out at the same time */
  function renewCode(gid, d, dropUid) {
    var tries = 0, m = Object.assign({}, d.m);
    if (dropUid) delete m[dropUid];
    function attempt() {
      var code = makeCode(), b = F.f.writeBatch(F.db);
      if (dropUid) b.update(gref(gid), 'code', code, path('m', dropUid), F.f.deleteField());
      else b.update(gref(gid), { code: code });
      b.set(cref(code), { g: gid, n: cleanName(d.name, GNAME_MAX), p: inviteNames(m) });
      b.delete(cref(d.code));
      return b.commit().then(function () { return code; }, function (e) {
        if (errCode(e) === 'permission-denied' && ++tries < 6) return attempt();
        throw e;
      });
    }
    return attempt();
  }
  function setMyName(v) {
    var g = R.g, d = g.doc, m = Object.assign({}, d.m);
    m[F.uid] = Object.assign({}, m[F.uid], { n: v });
    return F.f.updateDoc(gref(g.id), path('m', F.uid, 'n'), v).then(function () {
      return F.f.updateDoc(cref(d.code), { p: inviteNames(m) }).catch(warn);
    });
  }
  function setGroupName(v) {
    var g = R.g, d = g.doc;
    return F.f.updateDoc(gref(g.id), { name: v }).then(function () {
      var x = mine(g.id);
      if (x) { x.name = v; store(); }
      return F.f.updateDoc(cref(d.code), { n: v }).catch(warn);
    });
  }

  /* ---------- the group on show: listening for changes ---------- */

  function unwatch() { R.subs.forEach(function (f) { try { f(); } catch (e) {} }); R.subs = []; }
  function watch() {
    unwatch();
    var gid = L.cur;
    if (R.state !== 'on' || !gid) { R.g = null; paintSoon(); return; }
    var g = R.g = { id: gid, doc: null, week: null, wk: RU.weekKey(now()), today: today(), yday: yesterday(), days: {}, base: {}, prev: undefined };
    R.subs.push(F.f.onSnapshot(gref(gid), function (s) {
      if (R.g !== g) return;
      var d = s.exists() ? s.data() : null;
      if (!d || !d.m || typeof d.m !== 'object' || !d.m[F.uid]) { lost(gid); return; }
      g.doc = d;
      var x = mine(gid), nm = cleanName(d.name, GNAME_MAX), code = normCode(d.code);
      if (x && (x.name !== nm || x.code !== code)) { x.name = nm; x.code = code; store(); }
      paintSoon();
    }, function (e) { if (R.g === g) denied(gid, e); }));
    R.subs.push(F.f.onSnapshot(wref(gid, g.wk), function (s) {
      if (R.g !== g) return;
      g.week = s.exists() ? s.data() : {};
      paintSoon();
    }, warn));
    [g.today, g.yday].forEach(function (day) {
      R.subs.push(F.f.onSnapshot(dref(gid, day), function (s) {
        if (R.g !== g) return;
        g.days[day] = s.exists() ? s.data() : {};
        news(g, day);
        paintSoon();
      }, warn));
    });
    F.f.getDoc(wref(gid, lastWeek())).then(function (s) {
      if (R.g === g) { g.prev = s.exists() ? s.data() : null; paintSoon(); }
    }, function () { if (R.g === g) g.prev = null; });
  }
  /* refused: being taken out of a group looks like this, so check once more before saying so */
  function denied(gid, e) {
    if (errCode(e) !== 'permission-denied') { warn(e); return; }
    F.f.getDoc(gref(gid)).then(function (s) {
      var d = s.exists() ? s.data() : null;
      if (!d || !d.m || !d.m[F.uid]) lost(gid);
      else if (R.g && R.g.id === gid) watch();
    }, function (e2) { if (errCode(e2) === 'permission-denied') lost(gid); });
  }
  function lost(gid) {
    var x = mine(gid);
    if (!x) return;
    dropLocal(gid);
    R.note = { title: 'You’re no longer in ' + (x.name || 'that group'), body: '<p>Whoever runs the group took you out, or it closed. Your jars and points are all still yours.</p>' };
    showNote();
  }
  function showNote() {
    if (!R.note || !A) return;
    if (A.busy()) { setTimeout(showNote, 3000); return; }
    var n = R.note;
    R.note = null;
    sheet({ label: 'Groups', title: n.title, body: n.body, actions: [{ label: 'OK', primary: true, fn: A.closeSheet }] });
  }

  /* ---------- sending: my line on the leaderboard, and my catches ---------- */

  function cleanB(b) {
    if (!b || typeof b !== 'object') return null;
    if (typeof b.a === 'string') return AN && AN.type(b.a) ? { a: b.a, h: /^h[1-5]$/.test(b.h) ? b.h : 'h1', s: num(b.s) >>> 0 } : null;
    if (typeof b.id !== 'string' || !RU.type(b.id)) return null;
    return { id: b.id, v: okV(b.v) ? b.v : 'c', s: num(b.s) >>> 0, st: Math.min(5, whole(b.st)) };
  }
  function okV(v) { return typeof v === 'string' && RU.VARIANT_SLOTS.indexOf(v) !== -1; }
  function push() {
    clearTimeout(R.pushT);
    if (R.state !== 'on' || !L.groups.length) return;
    var wk = A.week(), data = { s: {} };
    data.s[F.uid] = { p: whole(wk.p), k: whole(wk.k), b: cleanB(wk.b), t: whole(wk.t) };
    L.groups.forEach(function (g) {
      F.f.setDoc(wref(g.id, wk.w), data, { mergeFields: [path('s', F.uid)] }).catch(function (e) {
        warn(e);
        if (errCode(e) === 'permission-denied') denied(g.id, e);
      });
    });
  }
  function pushSoon() { clearTimeout(R.pushT); R.pushT = setTimeout(push, 1500); }

  function itemKey(x) { return 'k' + Math.round(x.t).toString(36) + '_' + (x.a ? 'a_' + x.a : x.id); }
  /* what a group sees of a catch: never where it was, or a photo */
  function feedOf(list) {
    var S = A.state(), out = [];
    list.forEach(function (r) {
      if (!r) return;
      if (r.animal && AN && AN.type(r.animal)) {
        var e = S.animals && S.animals.book && S.animals.book[r.animal];
        out.push({ a: r.animal, h: /^h[1-5]$/.test(r.h) ? r.h : 'h1', s: (r.seed || 0) >>> 0, p: whole(r.pts), t: Math.round(e && e.undo && e.undo.t || now()) });
      } else if (r.id && RU.type(r.id)) {
        var rec = r.rec || {};
        var it = { id: r.id, v: okV(r.v) ? r.v : 'c', s: (r.seed || 0) >>> 0, st: Math.min(5, whole(r.sg ? r.sg.stars : rec.stars)), p: whole(r.pts), t: Math.round(num(rec.t) || now()) };
        if (r.trip) it.d = 1;
        if (r.id === 'namedstorm' && RU.okStormName(rec.storm)) it.nm = rec.storm;
        out.push(it);
      }
    });
    return out;
  }
  function trimOut() {
    var old = yesterday();
    L.out = L.out.filter(function (o) { return o.day >= old; }).slice(-200);
  }
  function queue(items) {
    items.forEach(function (it) {
      var key = itemKey(it), day = RU.dayKey(it.t);
      L.groups.forEach(function (g) { L.out.push({ g: g.id, day: day, key: key, v: it }); });
    });
    trimOut();
    store();
    flushSoon();
  }
  function flushSoon() { clearTimeout(R.flushT); R.flushT = setTimeout(flush, 400); }
  /* catches go out from a list kept on the phone, so one made with no signal still reaches the group later */
  function flush() {
    if (R.state !== 'on' || R.flushing || !L.out.length) return;
    R.flushing = true;
    var batch = L.out.slice(0, 40);
    Promise.all(batch.map(function (o) {
      var job;
      if (o.del) job = F.f.updateDoc(dref(o.g, o.day), path('c', F.uid, o.key), F.f.deleteField());
      else {
        var d = { c: {} };
        d.c[F.uid] = {};
        d.c[F.uid][o.key] = o.v;
        job = F.f.setDoc(dref(o.g, o.day), d, { mergeFields: [path('c', F.uid, o.key)] });
      }
      return job.then(function () { return o; }, function (e) {
        var c = errCode(e);
        // nothing to take back, or not in that group any more: done with it either way
        if (c === 'not-found' || c === 'invalid-argument') return o;
        if (c === 'permission-denied') { denied(o.g, e); return o; }
        warn(e);
        return null;
      });
    })).then(function (done) {
      R.flushing = false;
      L.out = L.out.filter(function (o) { return done.indexOf(o) === -1; });
      store();
      if (L.out.length && done.some(Boolean)) flushSoon();
    });
  }

  /* ---------- reading what's in a group ---------- */

  function okRx(e) { return typeof e === 'string' && /^[el][0-5]$/.test(e); }
  function rxText(e) { return e.charAt(0) === 'e' ? EMOJI[+e.charAt(1)] : LINES[+e.charAt(1)]; }
  function cleanItem(v) {
    if (!v || typeof v !== 'object') return null;
    var t = num(v.t), p = whole(v.p);
    if (!t) return null;
    if (typeof v.a === 'string') {
      if (!AN || !AN.type(v.a)) return null;
      return { a: v.a, h: /^h[1-5]$/.test(v.h) ? v.h : 'h1', s: num(v.s) >>> 0, p: p, t: t };
    }
    if (typeof v.id !== 'string' || !RU.type(v.id)) return null;
    var it = { id: v.id, v: okV(v.v) ? v.v : 'c', s: num(v.s) >>> 0, st: Math.min(5, whole(v.st)), p: p, t: t, d: v.d ? 1 : 0 };
    if (v.id === 'namedstorm' && RU.okStormName(v.nm)) it.nm = v.nm;
    return it;
  }
  function itemRank(it) {
    if (!it) return -1;
    if (it.a) return AN.rank(it.a) * 100 + (AN.homeRank ? AN.homeRank(it.h) : 0) * 10;
    return RU.rank(it.id) * 100 + RU.variantRank(it.v || 'c') * 10 + (it.st || 0);
  }
  function itemName(it) {
    if (it.a) { var n = AN.type(it.a).name.toLowerCase(); return (/^[aeiou]/.test(n) ? 'an ' : 'a ') + n; }
    return it.nm ? 'Storm ' + it.nm : RU.type(it.id).name;
  }
  function catchesIn(g, day) {
    var c = (g.days[day] || {}).c, out = [];
    if (!c || typeof c !== 'object') return out;
    Object.keys(c).forEach(function (u) {
      if (!c[u] || typeof c[u] !== 'object') return;
      Object.keys(c[u]).forEach(function (k) { var it = cleanItem(c[u][k]); if (it && okKey(k)) out.push({ u: u, k: k, it: it }); });
    });
    return out;
  }
  function rxIn(g, day) {
    var x = (g.days[day] || {}).x, out = [];
    if (!x || typeof x !== 'object') return out;
    Object.keys(x).forEach(function (u) {
      var m = x[u];
      if (!m || typeof m !== 'object') return;
      Object.keys(m).forEach(function (rk) {
        var r = m[rk];
        if (r && typeof r.o === 'string' && typeof r.c === 'string' && okRx(r.e)) out.push({ u: u, rk: rk, o: r.o, c: r.c, e: r.e, t: num(r.t) });
      });
    });
    return out;
  }
  /* everyone in the group, best first. Your own line comes straight from your jars, so it's never behind */
  function people(g) {
    var m = (g.doc && g.doc.m) || {}, s = (g.week && g.week.s) || {}, wk = A.week(), out = [];
    Object.keys(m).forEach(function (u) {
      var seat = m[u];
      if (!seat || typeof seat !== 'object') return;
      var me = !!F && u === F.uid, e = me ? wk : s[u] && typeof s[u] === 'object' ? s[u] : {};
      out.push({ u: u, me: me, n: cleanName(seat.n) || 'Someone', c: whole(seat.c) % COLORS.length, j: num(seat.j), p: whole(e.p), k: whole(e.k), b: cleanB(e.b), t: num(e.t) });
    });
    out.sort(function (a, b) { return b.p - a.p || b.k - a.k || a.j - b.j; });
    // equal points share a place
    out.forEach(function (p) { p.r = 1 + out.filter(function (q) { return q.p > p.p; }).length; });
    return out;
  }
  function byUid(ps) { var o = {}; ps.forEach(function (p) { o[p.u] = p; }); return o; }
  function nameOf(p) { return p.me ? 'you' : p.n; }

  /* ---------- news: reactions to your catches, and big catches by others ---------- */

  function news(g, day) {
    var cur = {};
    rxIn(g, day).forEach(function (r) { cur['x|' + r.u + '|' + r.rk + '|' + r.e] = r; });
    catchesIn(g, day).forEach(function (c) { cur['c|' + c.u + '|' + c.k] = c; });
    var seen = g.base[day];
    g.base[day] = cur;
    badge();
    // the first look at a day isn't news, and nothing pops up while driving, mid-game or on the group's own page
    if (!seen || !A || !F || A.tab() === 'groups' || document.hidden || A.busy()) return;
    var who = byUid(people(g)), fresh = Object.keys(cur).filter(function (k) { return !seen[k]; }).map(function (k) { return cur[k]; });
    var toMe = fresh.filter(function (r) { return r.rk && r.o === F.uid && r.u !== F.uid && who[r.u]; });
    var big = fresh.filter(function (c) { return c.k && c.u !== F.uid && who[c.u] && itemRank(c.it) >= 300; });
    var msg = '';
    if (toMe.length) {
      var r = toMe[toMe.length - 1], mineC = catchesIn(g, day).filter(function (c) { return c.u === F.uid && c.k === r.c; })[0];
      var what = mineC ? itemName(mineC.it) : 'catch';
      msg = r.e.charAt(0) === 'e' ? who[r.u].n + ' sent ' + rxText(r.e) + ' for your ' + what : who[r.u].n + ' on your ' + what + ': “' + rxText(r.e) + '”';
    } else if (big.length) msg = who[big[0].u].n + ' just caught ' + itemName(big[0].it) + '!';
    if (msg) A.toast(msg);
  }
  /* a dot on Groups for reactions to your catches you haven't seen */
  function unseen() {
    var g = R.g;
    if (!g || !F) return [];
    var out = [];
    [g.today, g.yday].forEach(function (day) {
      rxIn(g, day).forEach(function (r) { if (r.o === F.uid && r.u !== F.uid && r.t > L.rx) out.push(r); });
    });
    return out;
  }
  function badge() {
    var b = $('nav-groups');
    if (b) b.classList.toggle('has-new', !!A && A.tab() !== 'groups' && unseen().length > 0);
  }
  function markSeen() {
    var list = unseen();
    if (list.length) {
      L.rx = Math.max.apply(null, [L.rx].concat(list.map(function (r) { return r.t; })));
      store();
    }
    badge();
  }

  /* ---------- drawing jars and skies ---------- */

  function look() {
    var cs = getComputedStyle(document.documentElement);
    return { glass: cs.getPropertyValue('--glass').trim() || 'rgba(120,130,150,0.6)', q: cs.getPropertyValue('--muted').trim() || '#7A839C', veil: cs.getPropertyValue('--veil').trim() || 'rgba(200,206,220,0.72)' };
  }
  function jarAttr(b) { return b.a ? 'a|' + b.a + '|' + (b.h || 'h1') + '|' + (b.s >>> 0) : 'w|' + b.id + '|' + (b.v || 'c') + '|' + (b.s >>> 0); }
  /* someone else's jar, drawn as it looks on their shelf (in plain glass) */
  function jarState(attr) {
    var p = String(attr || '').split('|'), seed = (+p[3] || 0) >>> 0;
    if (p[0] === 'a') {
      if (!AN || !AN.type(p[1])) return null;
      var hk = AN.homeRank ? AN.homeRank(p[2]) : 0, am = { seed: seed || 1 };
      if (hk >= 2) am.shine = hk >= 4 ? 3 : hk >= 3 ? 2 : 1;
      return { animal: p[1], home: p[2], id: 'a:' + p[1], mark: am };
    }
    var t = RU.type(p[1]);
    if (!t) return null;
    var v = okV(p[2]) ? p[2] : 'c', vr = RU.variant(p[1], v), vk = RU.variantRank(v);
    var mk = { seed: seed, deco: vr && vr.deco, legend: vr && vr.legend };
    if (vk >= 3) mk.shine = vk >= 7 ? 3 : vk >= 5 ? 2 : 1;
    return { id: p[1], glow: RU.rank(p[1]) >= 3 ? GLOW[t.r] : null, mark: mk };
  }
  function drawIn(root) {
    if (!root || !SKY) return;
    var lk = look();
    [].forEach.call(root.querySelectorAll('canvas[data-gj]'), function (cv) {
      var st = jarState(cv.getAttribute('data-gj')), f = st && SKY.fit(cv);
      if (f) try { SKY.jar(cv.getContext('2d'), f.W, f.H, st, 2.2, lk); } catch (e) { warn(e); }
    });
    [].forEach.call(root.querySelectorAll('canvas[data-gsky]'), function (cv) {
      var sc = cv.getAttribute('data-gsky'), f = SKY.has && !SKY.has(sc) ? null : SKY.fit(cv);
      if (f) try { SKY.paint(cv.getContext('2d'), f.W, f.H, sc, 2.2, cv.hasAttribute('data-night')); } catch (e) { warn(e); }
    });
  }
  function av(p, cls) {
    var ch = Array.from(String(p.n || '?').trim())[0] || '?';
    return '<span class="gp-av' + (cls ? ' ' + cls : '') + (p.me ? ' me' : '') + '"' + (p.me ? '' : ' style="--c:' + COLORS[whole(p.c) % COLORS.length] + '"') + ' aria-hidden="true">' + esc(ch.toUpperCase()) + '</span>';
  }

  /* ---------- the Groups page ---------- */

  function view() {
    if (R.mode) return R.mode;
    if (!L.groups.length) return 'welcome';
    if (R.state === 'down') return 'down';
    if (R.state !== 'on' || !R.g || !R.g.doc) return 'wait';
    return 'group';
  }
  function panelPaint(force) {
    var el = $('panel-groups');
    if (!el || !A || A.tab() !== 'groups') return;
    var v = view(), key = v + '|' + (v === 'invite' && R.invite ? R.invite.state + R.invite.code : '');
    var form = v === 'start' || v === 'code' || key.indexOf('invite|ready') === 0;
    // a form isn't redrawn while someone's typing in it
    if (form && R.shown === key && !force) return;
    var focused = document.activeElement && el.contains(document.activeElement) ? document.activeElement.getAttribute('data-act') + '|' + (document.activeElement.getAttribute('data-id') || '') : '';
    R.shown = key;
    el.innerHTML = v === 'welcome' ? welcomeHtml() : v === 'start' ? startHtml() : v === 'code' ? codeHtml() : v === 'invite' ? inviteHtml() :
      v === 'down' ? downHtml() : v === 'wait' ? waitHtml('Getting your group…') : groupHtml();
    drawIn(el);
    // keep the place of whoever's using a keyboard or a screen reader
    if (focused && !form) {
      var parts = focused.split('|'), again = [].filter.call(el.querySelectorAll('[data-act="' + parts[0] + '"]'), function (b) { return (b.getAttribute('data-id') || '') === parts[1]; })[0];
      if (again) try { again.focus({ preventScroll: true }); } catch (e) {}
    }
  }
  function focusOn(id) { setTimeout(function () { var x = $(id); if (x) try { x.focus(); } catch (e) {} }, 30); }

  function welcomeHtml() {
    var W = [['overcast', 'Grandad', '30'], ['windy', 'Mum', '340'], ['thunderstorm', 'Dad', '2,140'], ['cloudinversion', 'You', '2,390', 1]];
    return '<div class="gp gp-wel">' +
      '<div class="gp-wel-art" aria-hidden="true">' + W.map(function (w) {
        return '<div class="gp-wa' + (w[3] ? ' lead' : '') + '"><span class="gp-sky"><canvas data-gsky="' + w[0] + '"></canvas></span><span class="gp-wn">' + w[1] + '</span><span class="gp-wp">' + w[2] + '</span></div>';
      }).join('') + '</div>' +
      '<p class="gp-eb">Groups</p><h1 class="gp-h">Who’s top this week?</h1>' +
      '<p class="gp-lead">Start a private group for your family or friends. Every jar you catch counts towards a weekly leaderboard, and it starts again every Monday.</p>' +
      '<div class="gp-btns"><button class="btn btn-primary" type="button" data-act="start">Start a group</button><button class="btn btn-line" type="button" data-act="code">Join with a code</button></div>' +
      '<p class="gp-fine">Private: only people with your invite can join. Your group sees your name, your points and the jars you catch. <b>Never where you are.</b></p></div>';
  }
  function field(id, key, label, ph, max, ac) {
    return '<div class="gp-fld"><label for="' + id + '">' + esc(label) + '</label><input id="' + id + '" data-f="' + key + '" type="text" maxlength="' + max + '" autocomplete="' + ac + '" enterkeyhint="go" placeholder="' + esc(ph) + '" value="' + esc(R.form[key] || '') + '"></div>';
  }
  function errHtml() { return '<p class="gp-err" role="alert">' + esc(R.err) + '</p>'; }
  function busyAttr() { return R.busy ? ' disabled aria-busy="true"' : ''; }
  function startHtml() {
    return '<form class="gp gp-form" data-form="create" novalidate>' +
      '<p class="gp-eb">New group</p><h1 class="gp-h">Start a group</h1>' +
      '<p class="gp-lead">Give it a name, then send the link to your family or friends.</p>' +
      field('gp-gname', 'gname', 'Group name', 'The Smiths', GNAME_MAX, 'off') +
      field('gp-name', 'name', 'Your name in this group', 'Mum, Dad, Sam…', NAME_MAX, 'given-name') +
      errHtml() +
      '<div class="gp-btns"><button class="btn btn-primary" type="submit"' + busyAttr() + '>' + (R.busy ? 'Starting…' : 'Start the group') + '</button>' +
      '<button class="btn btn-line" type="button" data-act="back">Back</button></div></form>';
  }
  function codeHtml() {
    return '<form class="gp gp-form" data-form="find" novalidate>' +
      '<p class="gp-eb">Join a group</p><h1 class="gp-h">Got a code?</h1>' +
      '<p class="gp-lead">It’s the 6 letters and numbers at the end of the invite link.</p>' +
      '<div class="gp-fld"><label for="gp-code">Invite code</label><input id="gp-code" class="gp-codein" data-f="code" type="text" maxlength="9" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go" placeholder="K7Q2MX" value="' + esc(R.form.code || '') + '"></div>' +
      errHtml() +
      '<div class="gp-btns"><button class="btn btn-primary" type="submit"' + busyAttr() + '>' + (R.busy ? 'Looking…' : 'Find the group') + '</button>' +
      '<button class="btn btn-line" type="button" data-act="back">Back</button></div></form>';
  }
  function inviteHtml() {
    var v = R.invite || {};
    if (v.state === 'look') return waitHtml('Finding the group…');
    if (v.state !== 'ready') {
      var msg = {
        gone: ['That invite has expired', 'Ask whoever sent it for a new link.'],
        many: ['You’re in 5 groups already', 'Leave one of them to join ' + (v.n || 'this one') + '.'],
        full: [(v.n || 'That group') + ' is full', 'A group can have up to 20 people.'],
        down: ['Couldn’t reach the groups', 'Check you’re online, then try again.']
      }[v.state] || ['Something went wrong', 'Try the link again in a moment.'];
      return '<div class="gp gp-form"><p class="gp-eb">Invite</p><h1 class="gp-h">' + esc(msg[0]) + '</h1><p class="gp-lead">' + esc(msg[1]) + '</p><div class="gp-btns">' +
        (v.state === 'down' ? '<button class="btn btn-primary" type="button" data-act="relook">Try again</button>' : '') +
        '<button class="btn btn-line" type="button" data-act="back">' + (L.groups.length ? 'Back to your group' : 'OK') + '</button></div></div>';
    }
    var p = v.p || [], names = p.map(function (x) { return x.n; });
    var line = names.length ? '<b>' + esc(listText(names)) + '</b> ' + (names.length === 1 ? 'is' : 'are') + ' catching the weather together. See who’s top each week.' : 'Catch the weather together, and see who’s top each week.';
    return '<form class="gp gp-form" data-form="join" novalidate><p class="gp-eb">You’re invited</p><h1 class="gp-h">Join ' + esc(v.n) + '</h1>' +
      '<div class="gp-card">' +
      (p.length ? '<div class="gp-stack" aria-hidden="true">' + p.slice(0, 6).map(function (x) { return av(x, 'lg'); }).join('') + (p.length > 6 ? '<span class="gp-av lg more">+' + (p.length - 6) + '</span>' : '') + '</div>' : '') +
      '<p class="gp-who-line">' + line + '</p>' +
      field('gp-name', 'name', 'Your name in this group', 'Mum, Dad, Sam…', NAME_MAX, 'given-name') + errHtml() +
      '<button class="btn btn-primary" type="submit"' + busyAttr() + '>' + (R.busy ? 'Joining…' : 'Join ' + esc(v.n)) + '</button></div>' +
      '<ul class="gp-shares"><li>' + I.tick + '<span>They’ll see your name, your points this week and the jars you catch.</span></li>' +
      '<li class="no">' + I.cross + '<span>They’ll never see where you are, or your photos.</span></li>' +
      '<li>' + I.tick + '<span>Leave any time from the group’s menu.</span></li></ul>' +
      '<button class="link-btn gp-not" type="button" data-act="back">Not now</button></form>';
  }
  function waitHtml(text) { return '<div class="gp gp-wait" role="status"><span class="gp-spin" aria-hidden="true"></span><p>' + esc(text) + '</p></div>'; }
  function downHtml() {
    return '<div class="gp gp-form"><p class="gp-eb">Groups</p><h1 class="gp-h">Can’t reach your group</h1>' +
      '<p class="gp-lead">Check you’re online. Your points are safe on this phone and go to your group when you’re back.</p>' +
      '<div class="gp-btns"><button class="btn btn-primary" type="button" data-act="retry">Try again</button></div></div>';
  }
  function groupHtml() {
    var g = R.g, d = g.doc, ps = people(g), me = ps.filter(function (p) { return p.me; })[0], n = ps.length, left = daysLeft();
    var gname = cleanName(d.name, GNAME_MAX) || 'Your group';
    var h = '<div class="gp gp-page">' +
      '<div class="gp-head"><h1 class="gp-title"><button class="gp-switch" type="button" data-act="switch" aria-haspopup="dialog"><span class="gp-tt">' + esc(gname) + '</span>' + I.down + '<span class="gp-vh">. Switch group</span></button></h1>' +
      '<button class="gp-menu" type="button" data-act="menu" aria-haspopup="dialog" aria-label="Group options">' + I.dots + '</button></div>' +
      '<div class="gp-subrow"><span class="gp-sub">' + (n === 1 ? 'Just you so far' : n + ' people') + '</span><button class="gp-inv" type="button" data-act="invite">' + I.plus + 'Invite</button></div>';
    if (!A.state().onboarded) h += '<div class="gp-first"><p><b>You’re in.</b> Catch your first jar to get on the board.</p><button class="btn btn-primary" type="button" data-act="outside">Start catching</button></div>';
    // on a Monday last week's result is the news, so it goes first
    var lw = lastHtml(g, ps);
    h += (left === 7 ? lw : '') + boardHtml(ps, me, left) + feedHtml(g, ps) + (left === 7 ? '' : lw);
    return h + '</div>';
  }
  function boardHtml(ps, me, left) {
    var rows = ps.map(function (p) {
      var lead = p.r === 1 && p.p > 0, idle = !p.p && !p.k;
      var sub = p.p || p.k ? p.k + ' ' + plural(p.k, 'jar') + (p.t ? ' · ' + ago(p.t) : '') : 'No jars yet this week';
      return '<li class="gp-li' + (lead ? ' lead' : '') + (p.me ? ' me' : '') + (idle ? ' idle' : '') + '">' +
        '<span class="gp-rk">' + (p.p > 0 ? p.r : '–') + '</span>' + av(p) +
        '<span class="gp-who"><span class="gp-nm"><span class="gp-nt">' + (p.me ? 'You' : esc(p.n)) + '</span>' + (lead ? I.crown : '') + '</span><span class="gp-sb">' + esc(sub) + '</span></span>' +
        '<span class="gp-pts">' + fmt(p.p) + '<span class="gp-vh"> ' + plural(p.p, 'point') + '</span></span>' +
        (p.b ? '<canvas class="gp-jar" data-gj="' + esc(jarAttr(p.b)) + '" aria-hidden="true"></canvas>' : '<span class="gp-jar" aria-hidden="true"></span>') + '</li>';
    }).join('');
    return '<section class="gp-board" aria-label="This week’s leaderboard"><div class="gp-board-h"><h2 class="gp-bh">This week</h2><span class="gp-left">' + esc(cap(leftText(left))) + '</span></div>' +
      '<ol class="gp-list">' + rows + '</ol>' + nudgeHtml(ps, me, left) + '</section>';
  }
  /* what it'd take to go top: in jars, roughly, as stars and second catches change the points */
  function suggest(need) {
    var JARS = [['Common', 10], ['Uncommon', 25], ['Rare', 75], ['Epic', 200], ['Legendary', 500]], one = -1;
    for (var i = 0; i < JARS.length; i++) if (JARS[i][1] >= need) { one = i; break; }
    if (one === -1) { var n = Math.ceil(need / 500); return n <= 3 ? cap(words(n)) + ' Legendary jars would do it.' : 'Every jar counts. Keep catching.'; }
    var lower = one > 0 ? Math.ceil(need / JARS[one - 1][1]) : 0;
    return 'One ' + JARS[one][0] + ' jar' + (lower && lower <= 3 ? ', or ' + words(lower) + ' ' + JARS[one - 1][0] + 's,' : '') + ' would do it.';
  }
  function nudgeHtml(ps, me, left) {
    if (!me) return '';
    var others = ps.filter(function (p) { return !p.me; }), txt;
    if (!others.length) txt = '<b>Just you so far.</b> Invite your family or friends to start the race.';
    else {
      var top = Math.max.apply(null, others.map(function (p) { return p.p; })), leaders = others.filter(function (p) { return p.p === top; });
      if (!top && !me.p) txt = '<b>Nobody’s on the board yet.</b> Catch a jar to go top.';
      else if (me.p > top) txt = '<b>You’re top by ' + fmt(me.p - top) + '.</b> ' + (left <= 1 ? 'Hold on until midnight.' : left + ' days to hold on.');
      else if (me.p === top) txt = '<b>Level with ' + esc(listText(leaders.map(nameOf))) + '.</b> One more jar puts you top.';
      else txt = '<b>' + fmt(top - me.p + 1) + ' to go top.</b> ' + esc(suggest(top - me.p + 1));
    }
    return '<p class="gp-nudge">' + I.bolt + '<span>' + txt + '</span></p>';
  }
  function itemMeta(it) {
    var r, bits = [];
    if (it.a) {
      var at = AN.type(it.a), home = AN.home ? AN.home(it.a, it.h) : null;
      r = at.r;
      bits.push(cap(at.r));
      if (home && home.name) bits.push(home.name);
    } else {
      var t = RU.type(it.id), vr = RU.variant(it.id, it.v);
      r = t.r;
      bits.push(RU.RARITY[t.r].label);
      if (vr && vr.id !== 'c') bits.push(vr.name);
    }
    bits.push('+' + fmt(it.p));
    var st = '';
    if (it.st) { for (var i = 1; i <= 5; i++) st += i <= it.st ? '★' : '☆'; }
    return '<span class="rc-' + r + '">' + esc(bits.join(' · ')) + '</span>' + (st ? '<span class="gp-st" role="img" aria-label="' + it.st + ' of 5 stars">' + st + '</span>' : '');
  }
  function feedHtml(g, ps) {
    var who = byUid(ps), out = '';
    [[g.today, 'Today'], [g.yday, 'Yesterday']].forEach(function (dd) {
      var day = dd[0];
      var cs = catchesIn(g, day).filter(function (c) { return who[c.u]; }).sort(function (a, b) { return b.it.t - a.it.t; }).slice(0, FEED_MAX);
      if (!cs.length && day !== g.today) return;
      var rx = {};
      rxIn(g, day).forEach(function (r) { if (who[r.u]) (rx[r.o + '|' + r.c] = rx[r.o + '|' + r.c] || []).push(r); });
      out += '<h3 class="gp-day">' + dd[1] + '</h3>';
      if (!cs.length) { out += '<p class="gp-empty">No catches yet today. The first jar of the day goes here.</p>'; return; }
      out += '<ul class="gp-items">' + cs.map(function (c) { return itemHtml(day, c, who[c.u], rx[c.u + '|' + c.k] || [], who); }).join('') + '</ul>';
    });
    return '<section class="gp-feed" aria-label="Catches"><h2 class="h2 gp-feed-h">Catches</h2>' + out + '</section>';
  }
  function itemHtml(day, c, p, rx, who) {
    var it = c.it, id = day + '|' + c.u + '|' + c.k, open = R.tray === id, nm = itemName(it);
    var myRx = rx.filter(function (r) { return r.u === F.uid; })[0];
    var chips = rx.length ? '<div class="gp-rx">' + rx.sort(function (a, b) { return a.t - b.t; }).map(function (r) {
      var by = r.u === F.uid ? 'You' : who[r.u].n;
      return r.e.charAt(0) === 'e' ? '<span class="gp-chip"><i>' + rxText(r.e) + '</i>' + esc(by) + '</span>' : '<span class="gp-chip ln">' + esc(rxText(r.e)) + ' <em>· ' + esc(by) + '</em></span>';
    }).join('') + '</div>' : '';
    return '<li class="gp-item' + (open ? ' open' : '') + '"><canvas class="gp-ijar" data-gj="' + esc(jarAttr(it)) + '" aria-hidden="true"></canvas>' +
      '<span class="gp-ft"><b>' + (p.me ? 'You' : esc(p.n)) + '</b> caught ' + esc(nm) + (it.d ? ' on a drive' : '') + '</span>' +
      '<span class="gp-when">' + esc(when(it.t)) + '</span>' +
      '<span class="gp-fm">' + itemMeta(it) + '</span>' +
      (p.me ? '' : '<button class="gp-react" type="button" data-act="tray" data-id="' + esc(id) + '" aria-expanded="' + open + '" aria-label="React to ' + esc(p.n + '’s ' + nm.replace(/^an? /, '')) + '">' + I.smile + '</button>') +
      chips + (open ? trayHtml(id, myRx) : '') + '</li>';
  }
  function trayHtml(id, myRx) {
    var cur = myRx ? myRx.e : '';
    return '<div class="gp-tray" role="group" aria-label="Send a reaction"><div class="gp-tray-row">' +
      EMOJI.map(function (e, i) { var v = 'e' + i; return '<button class="gp-e" type="button" data-act="rx" data-id="' + esc(id) + '" data-v="' + v + '" aria-pressed="' + (cur === v) + '">' + e + '</button>'; }).join('') +
      '</div><div class="gp-tray-row">' +
      LINES.map(function (l, i) { var v = 'l' + i; return '<button class="gp-l" type="button" data-act="rx" data-id="' + esc(id) + '" data-v="' + v + '" aria-pressed="' + (cur === v) + '">' + esc(l) + '</button>'; }).join('') +
      '</div></div>';
  }
  function lastHtml(g, ps) {
    var s = g.prev && g.prev.s;
    if (!s || typeof s !== 'object') return '';
    var who = byUid(ps);
    var rows = Object.keys(s).filter(function (u) { return who[u] && s[u] && whole(s[u].p) > 0; }).map(function (u) { return { p: who[u], pts: whole(s[u].p) }; })
      .sort(function (a, b) { return b.pts - a.pts; });
    if (!rows.length) return '';
    var top = rows[0].pts, win = rows.filter(function (r) { return r.pts === top; }).map(function (r) { return r.p; });
    var txt = win.length > 1 ? '<b>Last week: ' + esc(listText(win.map(nameOf))) + ' shared first</b> with ' + fmt(top) + '.' :
      win[0].me ? '<b>Last week: you won</b> with ' + fmt(top) + '.' : '<b>Last week: ' + esc(win[0].n) + ' won</b> with ' + fmt(top) + '.';
    var my = rows.filter(function (r) { return r.p.me; })[0];
    if (my && win.indexOf(my.p) === -1) txt += ' You came ' + nth(1 + rows.filter(function (r) { return r.pts > my.pts; }).length) + '.';
    return '<p class="gp-lastwk">' + I.crown + '<span>' + txt + '</span></p>';
  }

  /* ---------- what you tap on the Groups page ---------- */

  function act(e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
    if (!b || b.disabled) return;
    var a = b.getAttribute('data-act');
    if (a === 'start') { R.mode = 'start'; R.err = ''; if (!R.form.name) R.form.name = L.name; panelPaint(true); focusOn('gp-gname'); }
    else if (a === 'code') { R.mode = 'code'; R.err = ''; panelPaint(true); focusOn('gp-code'); }
    else if (a === 'back') { R.mode = ''; R.invite = null; R.err = ''; R.busy = false; panelPaint(true); }
    else if (a === 'relook') { if (R.invite) lookInvite(R.invite.code); }
    else if (a === 'retry') connect().catch(function () {});
    else if (a === 'switch') switchSheet();
    else if (a === 'menu') menuSheet();
    else if (a === 'invite') inviteSheet(false);
    else if (a === 'outside') A.selectTab('catch');
    else if (a === 'open') A.selectTab('groups');
    else if (a === 'tray') { var id = b.getAttribute('data-id'); R.tray = R.tray === id ? '' : id; panelPaint(true); }
    else if (a === 'rx') sendRx(b.getAttribute('data-id'), b.getAttribute('data-v'));
  }
  function typed(e) {
    var k = e.target && e.target.getAttribute && e.target.getAttribute('data-f');
    if (k && k in R.form) R.form[k] = e.target.value;
  }
  function submitted(e) {
    var f = e.target && e.target.closest ? e.target.closest('form[data-form]') : null;
    if (!f) return;
    e.preventDefault();
    var k = f.getAttribute('data-form');
    if (k === 'create') doCreate();
    else if (k === 'find') doFind();
    else if (k === 'join') doJoin();
  }
  function formErr(msg, id) { R.err = msg; panelPaint(true); if (id) focusOn(id); }
  function doCreate() {
    if (R.busy) return;
    var gname = cleanName(R.form.gname, GNAME_MAX), name = cleanName(R.form.name);
    if (!gname) return formErr('Give your group a name.', 'gp-gname');
    if (!name) return formErr('Add your name, so everyone knows who you are.', 'gp-name');
    if (L.groups.length >= MAXG) return formErr('You can be in up to 5 groups. Leave one to start another.');
    if (offline()) return formErr('You’re offline. Starting a group needs a signal.');
    R.busy = true;
    R.err = '';
    panelPaint(true);
    create(gname, name).then(function () {
      R.busy = false;
      R.mode = '';
      R.form = { gname: '', name: '', code: '' };
      panelPaint(true);
      inviteSheet(true);
    }, function (e) {
      warn(e);
      R.busy = false;
      formErr(R.state === 'down' || errCode(e) === 'deadline-exceeded' ? 'Couldn’t reach the groups. Check you’re online and try again.' : 'That didn’t work. Try again in a moment.');
    });
  }
  function doFind() {
    if (R.busy) return;
    var raw = String(R.form.code || '').toUpperCase().replace(/[\s-]+/g, ''), code = normCode(raw);
    if (!code) return formErr(raw.length === 6 ? 'That code isn’t quite right. Check it against the invite.' : 'Type the 6 letters and numbers from the invite.', 'gp-code');
    lookInvite(code);
  }
  function lookInvite(code) {
    R.mode = 'invite';
    R.invite = { code: code, state: 'look' };
    R.busy = false;
    R.err = '';
    panelPaint(true);
    lookup(code).then(function (inv) {
      if (R.mode !== 'invite' || !R.invite || R.invite.code !== code) return;
      if (!inv) R.invite = { code: code, state: 'gone' };
      else if (mine(inv.g)) {
        R.mode = '';
        R.invite = null;
        L.cur = inv.g;
        store();
        watch();
        A.toast('You’re already in ' + inv.n + '.');
      } else if (L.groups.length >= MAXG) R.invite = { code: code, state: 'many', n: inv.n };
      else if (inv.p.length >= MAXM) R.invite = { code: code, state: 'full', n: inv.n };
      else {
        inv.state = 'ready';
        R.invite = inv;
        if (!R.form.name) R.form.name = L.name;
      }
      panelPaint(true);
      if (R.invite && R.invite.state === 'ready' && !R.form.name) focusOn('gp-name');
    }, function (e) {
      warn(e);
      if (R.invite && R.invite.code === code) { R.invite = { code: code, state: 'down' }; panelPaint(true); }
    });
  }
  function doJoin() {
    if (R.busy || !R.invite || R.invite.state !== 'ready') return;
    var inv = R.invite, name = cleanName(R.form.name);
    if (!name) return formErr('Add your name, so everyone knows who you are.', 'gp-name');
    if (offline()) return formErr('You’re offline. Joining needs a signal.');
    R.busy = true;
    R.err = '';
    panelPaint(true);
    join(inv, name).then(function () {
      R.busy = false;
      R.mode = '';
      R.invite = null;
      R.form = { gname: '', name: '', code: '' };
      panelPaint(true);
      A.toast('You’re in ' + inv.n + '!');
      A.confetti(24);
      A.sfx('reward');
    }, function (e) {
      warn(e);
      R.busy = false;
      formErr(errCode(e) === 'permission-denied' ? 'That invite doesn’t work any more. Ask for a new link.' : 'Couldn’t join just now. Check you’re online and try again.');
    });
  }
  function sendRx(id, v) {
    var g = R.g, parts = String(id || '').split('|'), day = parts[0], owner = parts[1], key = parts[2];
    if (!g || R.state !== 'on' || !okRx(v) || !okId(owner) || !okKey(key) || owner === F.uid || (day !== g.today && day !== g.yday)) return;
    var rk = owner.slice(0, 40) + '_' + key, x = {};
    x[F.uid] = {};
    x[F.uid][rk] = { o: owner, c: key, e: v, t: Math.round(now()) };
    R.tray = '';
    F.f.setDoc(dref(g.id, day), { x: x }, { mergeFields: [path('x', F.uid, rk)] }).catch(function (e) { warn(e); A.toast('That didn’t send. Check you’re online and try again.'); });
    A.sfx('clink');
    panelPaint(true);
  }

  /* ---------- sheets ---------- */

  function sheet(o, fn) {
    R.sheetFn = fn || null;
    A.showInfo(o);
    drawIn($('i-body'));
  }
  function inviteUrl(code) { return location.origin + location.pathname + '?join=' + code; }
  function appUrl() { return location.origin + location.pathname; }
  function fallbackCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }
  function copy(text, done) {
    var ok = function () { A.toast(done || 'Link copied. Paste it into your family chat.'); };
    var no = function () { if (fallbackCopy(text)) ok(); else A.toast('Couldn’t copy that. Press and hold the link to copy it.'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, no);
    else no();
  }
  function send(text, url, then) {
    if (!navigator.share) { copy(text + ' ' + url, 'Copied. Paste it into your family chat.'); return; }
    navigator.share({ title: 'Jarful', text: text, url: url }).then(function () { if (then) then(); }, function () {});
  }
  function inviteSheet(fresh) {
    var g = R.g && R.g.doc ? R.g : null, x = mine(L.cur);
    var name = g ? cleanName(g.doc.name, GNAME_MAX) : x ? x.name : '', code = g ? normCode(g.doc.code) : x ? x.code : '';
    if (!code) return;
    var url = inviteUrl(code), text = 'Join ' + name + ' on Jarful. Catch the real weather where you are, and see who’s top each week.';
    var spaced = code.split('').join(' ');
    sheet({
      label: fresh ? 'Your group is ready' : 'Invite', labelClass: fresh ? 'rc-legendary' : '',
      title: fresh ? 'Now invite your family' : 'Invite people to ' + name,
      body: '<p>Send them this link. It opens Jarful, they add their name, and they’re in.</p>' +
        '<p class="gp-link">' + esc(url) + '</p>' +
        '<div class="gp-codebox"><span class="gp-codelab">Or they can tap Groups, then Join with a code</span><span class="gp-code" role="text" aria-label="' + esc(spaced) + '">' + esc(code.slice(0, 3)) + '<i></i>' + esc(code.slice(3)) + '</span></div>',
      actions: navigator.share ? [{ label: 'Copy link', fn: function () { copy(url); } }, { label: 'Send the link', primary: true, fn: function () { send(text, url, A.closeSheet); } }] :
        [{ label: 'Done', fn: A.closeSheet }, { label: 'Copy link', primary: true, fn: function () { copy(url); } }]
    });
  }
  function switchSheet() {
    var body = '<div class="gp-opts">' + L.groups.map(function (g) {
      var on = g.id === L.cur;
      return '<button class="gp-opt' + (on ? ' on' : '') + '" type="button" data-gact="pick" data-g="' + esc(g.id) + '"' + (on ? ' aria-current="true"' : '') + '><span>' + esc(g.name || 'A group') + '</span>' + (on ? I.tick : '') + '</button>';
    }).join('') + '</div>' +
      (L.groups.length < MAXG ? '<div class="gp-opts"><button class="gp-opt" type="button" data-gact="new">' + I.plus + '<span>Start a new group</span></button><button class="gp-opt" type="button" data-gact="code"><span>Join with a code</span></button></div>' :
        '<p class="muted">You can be in up to 5 groups.</p>');
    sheet({ label: 'Groups', title: 'Your groups', body: body, actions: [{ label: 'Close', primary: true, fn: A.closeSheet }] }, function (a, b) {
      if (a === 'pick') {
        var gid = b.getAttribute('data-g');
        A.closeSheet();
        if (gid !== L.cur && mine(gid)) { L.cur = gid; store(); R.tray = ''; watch(); panelPaint(true); }
      } else if (a === 'new') { A.closeSheet(); R.mode = 'start'; R.err = ''; if (!R.form.name) R.form.name = L.name; panelPaint(true); focusOn('gp-gname'); }
      else if (a === 'code') { A.closeSheet(); R.mode = 'code'; R.err = ''; panelPaint(true); focusOn('gp-code'); }
    });
  }
  function menuSheet() {
    var g = R.g;
    if (!g || !g.doc) return;
    var d = g.doc, own = d.owner === F.uid, n = Object.keys(d.m || {}).length, owner = (d.m || {})[d.owner];
    var o = [['invite', 'Invite people'], ['myname', 'Change your name']];
    if (own) o.push(['rename', 'Rename the group']);
    if (own && n > 1) o.push(['remove', 'Remove someone']);
    if (own) o.push(['newcode', 'Make a new invite link']);
    o.push(['leave', 'Leave the group']);
    sheet({
      label: 'Group', title: cleanName(d.name, GNAME_MAX),
      body: '<div class="gp-opts">' + o.map(function (x) { return '<button class="gp-opt' + (x[0] === 'leave' ? ' danger' : '') + '" type="button" data-gact="' + x[0] + '"><span>' + x[1] + '</span></button>'; }).join('') + '</div>' +
        '<p class="muted">' + (own ? 'You run this group.' : owner ? esc(cleanName(owner.n) || 'Someone') + ' runs this group.' : '') + '</p>',
      actions: [{ label: 'Close', primary: true, fn: A.closeSheet }]
    }, function (a) {
      if (a === 'invite') inviteSheet(false);
      else if (a === 'myname') nameSheet();
      else if (a === 'rename') renameSheet();
      else if (a === 'remove') removeSheet();
      else if (a === 'newcode') newCodeSheet();
      else if (a === 'leave') leaveSheet();
    });
  }
  function inputSheet(o, run) {
    sheet({
      label: o.label, title: o.title,
      body: '<div class="gp-fld"><label for="gp-in">' + esc(o.lab) + '</label><input id="gp-in" type="text" maxlength="' + o.max + '" autocomplete="' + o.ac + '" enterkeyhint="done" value="' + esc(o.value) + '"></div><p class="gp-err" id="gp-in-err" role="alert"></p>',
      actions: [{ label: 'Cancel', fn: A.closeSheet }, { label: 'Save', primary: true, fn: go }]
    });
    var inp = $('gp-in'), busy = false;
    function go() {
      if (busy) return;
      var v = cleanName(inp.value, o.max);
      if (!v) { $('gp-in-err').textContent = 'Type a name first.'; inp.focus(); return; }
      busy = true;
      $('gp-in-err').textContent = '';
      run(v).then(function () { busy = false; A.closeSheet(); }, function (e) {
        busy = false;
        warn(e);
        if ($('gp-in-err')) $('gp-in-err').textContent = 'That didn’t save. Check you’re online and try again.';
      });
    }
    if (inp) {
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); go(); } });
      setTimeout(function () { try { inp.focus(); inp.select(); } catch (e) {} }, 60);
    }
  }
  function nameSheet() {
    var d = R.g.doc, cur = cleanName((d.m[F.uid] || {}).n);
    inputSheet({ label: 'Group', title: 'Change your name', lab: 'Your name in ' + cleanName(d.name, GNAME_MAX), value: cur, max: NAME_MAX, ac: 'given-name' }, function (v) {
      if (v === cur) return Promise.resolve();
      return setMyName(v).then(function () { L.name = v; store(); A.toast('You’re ' + v + ' in this group now.'); });
    });
  }
  function renameSheet() {
    var d = R.g.doc, cur = cleanName(d.name, GNAME_MAX);
    inputSheet({ label: 'Group', title: 'Rename the group', lab: 'Group name', value: cur, max: GNAME_MAX, ac: 'off' }, function (v) {
      return v === cur ? Promise.resolve() : setGroupName(v);
    });
  }
  function failed(e) { warn(e); A.toast('That didn’t work. Check you’re online and try again.'); }
  function removeSheet() {
    var g = R.g, d = g.doc, gname = cleanName(d.name, GNAME_MAX), ps = people(g).filter(function (p) { return !p.me; });
    sheet({
      label: 'Group', title: 'Remove someone',
      body: '<div class="gp-opts">' + ps.map(function (p) { return '<button class="gp-opt" type="button" data-gact="pick" data-u="' + esc(p.u) + '">' + av(p, 'sm') + '<span>' + esc(p.n) + '</span></button>'; }).join('') + '</div>' +
        '<p class="muted">They stop seeing the group. The invite link changes too, so the old one can’t bring them back.</p>',
      actions: [{ label: 'Cancel', primary: true, fn: A.closeSheet }]
    }, function (a, b) {
      var u = b.getAttribute('data-u'), p = ps.filter(function (x) { return x.u === u; })[0];
      if (a !== 'pick' || !p) return;
      sheet({
        label: 'Group', labelClass: 'rc-danger', title: 'Remove ' + p.n + '?',
        body: '<p>' + esc(p.n) + ' won’t see ' + esc(gname) + ' any more, and the old invite link stops working. You’ll get a new one to share.</p>',
        actions: [{ label: 'Keep ' + p.n, fn: A.closeSheet }, { label: 'Remove', danger: true, fn: function () {
          renewCode(g.id, d, u).then(function () { A.closeSheet(); A.toast(p.n + ' has left ' + gname + '.'); }, failed);
        } }]
      });
    });
  }
  function newCodeSheet() {
    var g = R.g, d = g.doc;
    sheet({
      label: 'Group', title: 'Make a new invite link?',
      body: '<p>The link you’ve sent so far will stop working. Anyone already in the group stays in.</p>',
      actions: [{ label: 'Cancel', fn: A.closeSheet }, { label: 'Make a new link', primary: true, fn: function () {
        renewCode(g.id, d, null).then(function () { setTimeout(function () { inviteSheet(false); }, 400); }, failed);
      } }]
    });
  }
  function leaveSheet() {
    var g = R.g, d = g.doc, gname = cleanName(d.name, GNAME_MAX), own = d.owner === F.uid;
    var others = people(g).filter(function (p) { return !p.me; }).sort(function (a, b) { return a.j - b.j; });
    sheet({
      label: 'Group', labelClass: 'rc-danger', title: 'Leave ' + gname + '?',
      body: '<p>You’ll stop seeing its leaderboard and catches. Your jars and points stay yours.</p>' +
        (own && others.length ? '<p class="muted">' + esc(others[0].n) + ' will run the group after you.</p>' : '') +
        (own && !others.length ? '<p class="muted">You’re the only one in it, so the group closes.</p>' : ''),
      actions: [{ label: 'Stay', fn: A.closeSheet }, { label: 'Leave', danger: true, fn: function () {
        leave(g.id).then(function () { A.closeSheet(); A.toast('You’ve left ' + gname + '.'); }, failed);
      } }]
    });
  }

  /* ---------- the card when a catch puts you top ---------- */

  function topCard(before, after, items) {
    var g = R.g;
    if (!g || !g.doc || !g.week || !F || A.state().drive) return null;
    var ps = people(g), others = ps.filter(function (p) { return !p.me; });
    if (!others.length || after <= 0) return null;
    var top = Math.max.apply(null, others.map(function (p) { return p.p; }));
    if (!(after > top) || before > top) return null;
    var passed = others.filter(function (p) { return p.p > 0 && p.p >= before && p.p < after; });
    var best = items.slice().sort(function (a, b) { return itemRank(b) - itemRank(a); })[0] || null;
    return {
      group: {
        name: cleanName(g.doc.name, GNAME_MAX), p: after, lead: after - top, passed: passed.map(function (p) { return p.n; }), up: passed.length, jar: best, left: daysLeft(),
        rows: ps.slice(0, 5).map(function (p) { return { n: p.n, c: p.c, me: p.me, p: p.p, r: p.r }; })
      }
    };
  }
  function card(c) {
    var more = A.queued() > 0, jn = c.jar ? itemName(c.jar) : 'That catch';
    var line = cap(jn) + (c.passed && c.passed.length ? ' took you past ' + listText(c.passed) + '.' : ' put you top.') +
      ' You’re ' + fmt(c.lead) + ' ahead' + (c.left <= 1 ? ', and it ends tonight.' : ' with ' + c.left + ' days to go.');
    var scene = c.jar && c.jar.id && SKY.has && SKY.has(c.jar.id) ? c.jar.id : 'goldenhour';
    var rows = (c.rows || []).map(function (p) {
      return '<li class="gp-li' + (p.me ? ' me lead' : '') + '"><span class="gp-rk">' + (p.p > 0 ? p.r : '–') + '</span>' + av(p, 'sm') +
        '<span class="gp-who"><span class="gp-nm"><span class="gp-nt">' + (p.me ? 'You' : esc(p.n)) + '</span>' + (p.me ? I.crown + (c.up ? '<span class="gp-up">▲ ' + c.up + '</span>' : '') : '') + '</span></span>' +
        '<span class="gp-pts">' + fmt(p.p) + '</span></li>';
    }).join('');
    sheet({
      label: c.name + ' · this week', labelClass: 'rc-legendary', title: 'Top of the leaderboard',
      body: '<div class="gp-art"><canvas data-gsky="' + esc(scene) + '"></canvas><span class="gp-medal"><span>1<sup>st</sup></span></span></div>' +
        '<p class="gp-tc-line">' + esc(line) + '</p><ol class="gp-mini">' + rows + '</ol>',
      actions: [{ label: 'Tell the group', fn: function () {
        send('I’m top of ' + c.name + ' on Jarful this week, with ' + fmt(c.p) + ' points. Catch me if you can!', appUrl());
      } }, { label: more ? 'Next' : 'Done', primary: true, fn: A.nextReveal }]
    });
    A.confetti(40);
    A.sfx('level');
  }

  /* ---------- the group's line on the Sky tab, and the Groups tab ---------- */

  function stripPaint() {
    var el = $('group-strip');
    if (!el) return;
    var g = R.g, html = '';
    if (CFG && R.state === 'on' && g && g.doc && g.week) {
      var ps = people(g), me = ps.filter(function (p) { return p.me; })[0];
      if (me) {
        var others = ps.filter(function (p) { return !p.me; }), top = others.length ? Math.max.apply(null, others.map(function (p) { return p.p; })) : 0;
        var leaders = others.filter(function (p) { return p.p === top; }), left = ' · ' + leftText(daysLeft()), line;
        if (!others.length) line = '<b>Invite your family</b> to start the race';
        else if (!top && !me.p) line = '<b>Nobody’s on the board yet</b>' + left;
        else if (me.p > top) line = '<b>Top by ' + fmt(me.p - top) + '</b>' + left;
        else if (me.p === top) line = '<b>Level with ' + esc(listText(leaders.map(nameOf))) + '</b>' + left;
        else line = '<b>' + fmt(top - me.p) + ' behind ' + esc(listText(leaders.map(nameOf))) + '</b>' + left;
        var rk = me.p > 0 && others.length ? '<span class="gp-rkbig' + (me.r === 1 ? ' first' : '') + '"><span>' + me.r + '<sup>' + suffix(me.r) + '</sup></span></span>' : '<span class="gp-rkbig gp-rkic">' + I.people + '</span>';
        html = '<button class="gp-strip" type="button" data-act="open">' + rk + '<span class="gp-tx"><span class="gp-m">' + esc(cleanName(g.doc.name, GNAME_MAX)) + '</span><span class="gp-s">' + line + '</span></span><span class="gp-chev">' + I.chev + '</span></button>';
      }
    }
    if (html === R.stripHtml) return;
    R.stripHtml = html;
    el.innerHTML = html;
    el.hidden = !html;
  }
  function paintSoon() {
    if (R.paintQ) return;
    R.paintQ = (window.requestAnimationFrame || setTimeout)(function () { R.paintQ = 0; paint(); });
  }
  function paint() {
    if (!A || !CFG) return;
    stripPaint();
    badge();
    panelPaint(false);
  }
  /* every minute: a new day or week means new pages to follow; otherwise "2h ago" moves on */
  function tick() {
    if (!A || document.hidden || R.state !== 'on') return;
    var g = R.g;
    if (g && (g.today !== today() || g.wk !== RU.weekKey(now()))) { watch(); push(); }
    else if (A.tab() === 'groups' && !R.tray && !A.sheetOpen()) panelPaint(false);
    stripPaint();
  }

  /* ---------- what app.js calls ---------- */

  /* after every save: send this week's points when they change (a moment later, so a burst goes as one) */
  function saved() {
    if (!A || !CFG) return;
    var wk = A.state().wk;
    if (!wk) return;
    var b = wk.b || {}, sig = wk.w + '|' + wk.p + '|' + wk.k + '|' + (b.id || b.a || '') + (b.v || '') + (b.s || '');
    if (sig === R.sig) return;
    R.sig = sig;
    if (R.myW !== wk.w) { R.myW = wk.w; R.myP = 0; }
    var before = R.myP;
    R.myP = wk.p;
    // points from the games or an errand can put you top too: no card for those, just a word
    if (wk.p > before && L.groups.length) {
      var c = topCard(before, wk.p, []);
      if (c && !A.busy()) A.toast('You’re top of ' + c.group.name + ' this week!');
    }
    if (L.groups.length) pushSoon();
    paintSoon();
  }
  /* jars just caught: off to your groups, and a card for the reveal if they've put you top */
  function awarded(list) {
    if (!A || !CFG || !L.groups.length) return null;
    var wk = A.week();
    if (R.myW !== wk.w) { R.myW = wk.w; R.myP = 0; }
    var items = feedOf(list), before = R.myP;
    R.myP = wk.p;
    if (items.length) queue(items);
    pushSoon();
    return topCard(before, wk.p, items);
  }
  /* catches taken back (a wrong animal, a photo that failed its check): they come off the group's feed too */
  function takenBack(list) {
    if (!A || !CFG || !L.groups.length) return;
    list.forEach(function (x) {
      if (!x || !x.t) return;
      var key = itemKey(x.a ? { a: x.a, t: x.t } : { id: x.id, t: x.t }), day = RU.dayKey(x.t);
      L.out = L.out.filter(function (o) { return o.key !== key; });
      L.groups.forEach(function (g) { L.out.push({ g: g.id, day: day, key: key, del: 1 }); });
    });
    trimOut();
    store();
    flushSoon();
    pushSoon();
  }
  function shown() {
    if (!A || !CFG) return;
    if (L.groups.length && (R.state === 'idle' || R.state === 'down')) connect().catch(function () {});
    markSeen();
    panelPaint(true);
  }
  function on() { return !!(A && CFG); }
  /* an invite link: …/?join=K7Q2MX */
  function linkCode() {
    var m = /[?&]join=([^&#]*)/.exec(location.search);
    if (!m) return '';
    var code = '';
    try { code = normCode(decodeURIComponent(m[1])); } catch (e) {}
    try {
      var q = location.search.replace(/([?&])join=[^&#]*&?/, '$1').replace(/[?&]$/, '');
      history.replaceState(null, '', location.pathname + q + location.hash);
    } catch (e) {}
    return code;
  }
  function init(app) {
    A = app;
    RU = WC.rules;
    SKY = WC.sky;
    AN = WC.animals;
    if (!CFG) return; // no Firebase project yet: the Groups tab stays hidden
    var nav = $('nav-groups'), panel = $('panel-groups'), strip = $('group-strip'), ib = $('i-body');
    if (nav) { nav.hidden = false; nav.addEventListener('click', function () { A.selectTab('groups'); }); }
    if (panel) {
      panel.addEventListener('click', act);
      panel.addEventListener('input', typed);
      panel.addEventListener('submit', submitted);
    }
    if (strip) strip.addEventListener('click', act);
    if (ib) ib.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('[data-gact]') : null;
      if (b && R.sheetFn) R.sheetFn(b.getAttribute('data-gact'), b);
    });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) return;
      if (R.state === 'down' && L.groups.length) connect().catch(function () {});
      tick();
      flush();
    });
    window.addEventListener('online', function () { if (R.state === 'down' && L.groups.length) connect().catch(function () {}); });
    setInterval(tick, MIN);
    var wk = A.week();
    R.myW = wk.w;
    R.myP = wk.p;
    var code = linkCode();
    if (code) { A.selectTab('groups'); lookInvite(code); }
    else if (L.groups.length) setTimeout(function () { connect().catch(function () {}); }, TEST ? 0 : 1200);
    paint();
  }

  WC.groups = { init: init, on: on, shown: shown, saved: saved, awarded: awarded, takenBack: takenBack, card: card };
  if (TEST) WC.groups.test = { R: R, L: function () { return L; }, uid: function () { return F && F.uid; }, connect: connect, people: function () { return R.g ? people(R.g) : []; }, flush: flush, push: push, suggest: suggest };
})();
