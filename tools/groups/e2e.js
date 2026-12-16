// A pretend family of three plays Jarful groups against the Firebase emulators.
// Usage, from tools/groups: npm run e2e (with npm run emu running in another terminal). Pictures go to shots/.
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = process.env.APP || path.resolve(__dirname, '../..');
const NM = path.join(__dirname, 'node_modules');
const OUT = process.env.OUT || path.join(__dirname, 'shots');
const DPR = +(process.env.DPR || 2);
fs.mkdirSync(OUT, { recursive: true });

const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.onnx': 'application/octet-stream' };
function serve() {
  return new Promise(res => {
    const srv = http.createServer((req, rsp) => {
      let u = decodeURIComponent(req.url.split('?')[0]);
      if (u === '/') u = '/index.html';
      const p = path.join(ROOT, u);
      if (!p.startsWith(ROOT)) { rsp.writeHead(403); rsp.end(); return; }
      fs.readFile(p, (err, buf) => {
        if (err) { rsp.writeHead(404); rsp.end('no'); return; }
        rsp.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream', 'cache-control': 'no-store' });
        rsp.end(buf);
      });
    }).listen(0, '127.0.0.1', () => res(srv));
  });
}

/* ---------- the outside world, faked ---------- */

const FONTS = [['Inter', 'inter', [400, 500, 600, 700, 800]], ['Inter Tight', 'inter-tight', [600, 700, 800]]];
const FONT_CSS = FONTS.map(([fam, pkg, ws]) => ws.map(w => `@font-face{font-family:'${fam}';font-style:normal;font-weight:${w};font-display:swap;src:url(https://fonts.gstatic.com/fs/${pkg}/${pkg}-latin-${w}-normal.woff2) format('woff2')}`).join('\n')).join('\n');

// it's always 12:30 on a wet, breezy December day
const MID = (() => { const d = new Date(); d.setUTCHours(12, 30, 0, 0); return d.getTime(); })();
const OFF = MID - Date.now();
function dayStart(t) { const d = new Date(t); d.setUTCHours(0, 0, 0, 0); return d.getTime(); }
function place(lat, lon, hourly, daily) {
  const cur = { temperature_2m: 9.4, relative_humidity_2m: 86, is_day: 1, precipitation: 0.6, rain: 0.6, showers: 0, snowfall: 0, weather_code: 61, cloud_cover: 96, cloud_cover_low: 82, cloud_cover_high: 40, wind_speed_10m: 15, wind_gusts_10m: 29, visibility: 11000 };
  const o = { latitude: lat, longitude: lon, elevation: 62, current: Object.assign({ time: Math.floor(MID / 1000), interval: 900 }, cur) };
  if (hourly) {
    const h = { time: [] }, t0 = dayStart(MID) / 1000;
    for (let i = 0; i < 72; i++) h.time.push(t0 + i * 3600);
    Object.keys(cur).forEach(k => { h[k] = h.time.map(() => cur[k]); });
    o.hourly = h;
  }
  if (daily) {
    const d0 = dayStart(MID) / 1000;
    o.daily = { time: [d0, d0 + 86400, d0 + 172800], sunrise: [0, 1, 2].map(i => d0 + i * 86400 + 8 * 3600 + 16 * 60), sunset: [0, 1, 2].map(i => d0 + i * 86400 + 15 * 3600 + 52 * 60) };
  }
  return o;
}
function weather(url) {
  const q = new URL(url).searchParams, la = (q.get('latitude') || '0').split(','), lo = (q.get('longitude') || '0').split(',');
  const list = la.map((v, i) => place(+v, +lo[i], /hourly=/.test(url), /daily=/.test(url)));
  return list.length === 1 ? list[0] : list;
}

const GEO = { latitude: 53.8195, longitude: -1.5762 };
async function player(browser, name, opts = {}) {
  const ctx = await browser.newContext({
    viewport: { width: opts.w || 390, height: opts.h || 844 }, deviceScaleFactor: DPR, geolocation: GEO,
    permissions: ['geolocation', 'clipboard-read', 'clipboard-write'], timezoneId: 'Europe/London', locale: 'en-GB'
  });
  // one clock for everyone, so catches line up across phones
  await ctx.addInitScript(off => {
    window.__wcOff = off;
    window.__wcNow = () => Date.now() + window.__wcOff;
  }, OFF);
  await ctx.route(/^https:\/\/www\.gstatic\.com\/firebasejs\/13\.5\.1\/(firebase-(?:app|auth|firestore)\.js)$/, (route, req) => {
    const f = /firebase-[a-z]+\.js$/.exec(req.url())[0];
    route.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(path.join(NM, 'firebase', f)) });
  });
  await ctx.route(/^https:\/\/api\.open-meteo\.com\//, (route, req) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(weather(req.url())) }));
  await ctx.route(/^https:\/\/api\.bigdatacloud\.net\//, route => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ city: 'Leeds', locality: 'Headingley', principalSubdivision: 'England' }) }));
  await ctx.route(/^https:\/\/fonts\.googleapis\.com\//, route => route.fulfill({ status: 200, contentType: 'text/css', headers: { 'access-control-allow-origin': '*' }, body: FONT_CSS }));
  await ctx.route(/^https:\/\/fonts\.gstatic\.com\/fs\//, (route, req) => {
    const m = /fs\/([a-z-]+)\/([a-z0-9-]+\.woff2)$/.exec(req.url());
    route.fulfill({ status: 200, contentType: 'font/woff2', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(path.join(NM, '@fontsource', m[1], 'files', m[2])) });
  });
  // anything else out on the internet: nothing (the animal spotter's model and the like)
  await ctx.route(/^https:\/\/(?!www\.gstatic\.com\/firebasejs|api\.open-meteo|api\.bigdatacloud|fonts\.)/, route => route.abort());
  const page = await ctx.newPage();
  PAGES.push(page);
  page.who = name;
  page.errors = [];
  page.on('pageerror', e => page.errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' || (m.type() === 'warning' && /groups:/.test(m.text()))) page.errors.push(m.type() + ': ' + m.text()); });
  return page;
}

/* ---------- helpers ---------- */

let BASE = '';
const PAGES = [];
const results = [];
function log(...a) { console.log(...a); }
async function step(label, fn) {
  const t = Date.now();
  try { await fn(); results.push(['ok', label]); log('ok  ', label, `(${Date.now() - t} ms)`); }
  catch (e) { results.push(['FAIL', label, e.message]); log('FAIL', label, '\n     ', e.message.split('\n').slice(0, 4).join('\n      ')); throw e; }
}
function check(cond, msg) { if (!cond) throw new Error(msg); }
async function shot(page, name, full) {
  await page.waitForTimeout(250);
  // toasts are checked on their own; keep them out of the pictures
  await page.evaluate(() => { const t = document.getElementById('toast'); if (t) t.style.visibility = 'hidden'; });
  await page.screenshot({ path: path.join(OUT, name + '.png'), fullPage: !!full });
  await page.evaluate(() => { const t = document.getElementById('toast'); if (t) t.style.visibility = ''; });
}
async function onboard(page) {
  await page.waitForSelector('#start-btn:visible, #live:not([hidden])', { timeout: 15000 });
  if (await page.isVisible('#start-btn')) await page.click('#start-btn');
  await page.waitForSelector('#live:not([hidden])', { timeout: 15000 });
  await page.waitForFunction(() => !document.getElementById('cond') || document.getElementById('cond').textContent.trim().length > 0, null, { timeout: 15000 }).catch(() => {});
}
async function toastText(page, re, ms = 8000) {
  const h = await page.waitForFunction(([r, f]) => { const t = document.getElementById('toast'); return t && !t.hidden && new RegExp(r, f).test(t.textContent) ? t.textContent : false; }, [re.source, re.flags], { timeout: ms });
  return h.jsonValue();
}
async function board(page) {
  return page.$$eval('#panel-groups .gp-list .gp-li', lis => lis.map(li => ({ r: li.querySelector('.gp-rk').textContent, n: li.querySelector('.gp-nt').textContent, p: +li.querySelector('.gp-pts').firstChild.textContent.replace(/,/g, ''), me: li.classList.contains('me'), lead: li.classList.contains('lead'), sub: li.querySelector('.gp-sb').textContent })));
}
async function openGroups(page) {
  if (!(await page.isVisible('#panel-groups'))) await page.click('#nav-groups');
  await page.waitForSelector('#panel-groups:not([hidden]) .gp');
}
async function waitBoard(page, fn, ms = 10000) {
  const t = Date.now();
  let b = [];
  while (Date.now() - t < ms) {
    b = await board(page).catch(() => []);
    if (fn(b)) return b;
    await page.waitForTimeout(200);
  }
  throw new Error(page.who + ' board never got there: ' + JSON.stringify(b));
}
/* clicks through the reveal cards. onInfo(title) can look at each info card before it's passed */
async function drain(page, onInfo) {
  for (let i = 0; i < 12; i++) {
    if (await page.isHidden('#overlay')) return;
    await page.waitForTimeout(350);
    const title = (await page.isVisible('#info-view')) ? (await page.textContent('#i-title')) : '';
    if (title && onInfo) await onInfo(title);
    const btn = page.locator('#overlay .view:not([hidden]) .actions .btn-primary:visible').first();
    if (await btn.count()) await btn.click(); else await page.click('#sheet-x');
  }
  check(await page.isHidden('#overlay'), page.who + ': the reveal never closed');
}
async function give(page, id, v) {
  await page.evaluate(([id, v]) => WC_TEST.give(id, v), [id, v || 'c']);
}
async function myPoints(page) { return page.evaluate(() => WC_TEST.week().p); }

/* ---------- the run ---------- */

(async () => {
  const srv = await serve();
  BASE = `http://127.0.0.1:${srv.address().port}`;
  const PID = 'demo-jarful';
  await fetch(`http://127.0.0.1:8080/emulator/v1/projects/${PID}/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${PID}/accounts`, { method: 'DELETE' });
  const browser = await chromium.launch();
  const mum = await player(browser, 'Mum'), dad = await player(browser, 'Dad'), sam = await player(browser, 'Sam');
  let code = '', link = '';
  try {
    await step('Mum opens Jarful and sees the Groups tab', async () => {
      await mum.goto(BASE + '/?test=1&emu=1');
      await onboard(mum);
      check(await mum.isVisible('#nav-groups'), 'no Groups tab');
      check(await mum.isHidden('#group-strip'), 'strip shows with no group');
      await shot(mum, '00-sky');
    });
    await step('Mum sees the welcome page', async () => {
      await openGroups(mum);
      await mum.waitForSelector('.gp-wel');
      await shot(mum, '01-welcome');
    });
    await step('Mum starts "The Smiths" and gets an invite', async () => {
      await mum.click('[data-act="start"]');
      await mum.waitForSelector('#gp-gname');
      await mum.click('form[data-form="create"] button[type="submit"]');
      check(/name/.test(await mum.textContent('.gp-err')), 'no error for an empty name');
      await mum.fill('#gp-gname', '  The   Smiths ');
      await mum.fill('#gp-name', 'Mum');
      await shot(mum, '02-start-form');
      await mum.click('form[data-form="create"] button[type="submit"]');
      await mum.waitForSelector('#overlay:not([hidden]) .gp-code', { timeout: 15000 });
      code = (await mum.textContent('.gp-code')).replace(/\s/g, '');
      link = (await mum.textContent('.gp-link')).trim();
      check(/^[BCDFGHJKMNPQRSTVWXZ2-9]{6}$/.test(code), 'odd code ' + code);
      check(link.endsWith('?join=' + code), 'odd link ' + link);
      await shot(mum, '03-invite-sheet');
      await mum.click('#i-actions .btn-primary');
      await toastText(mum, /copied/i);
      const clip = await mum.evaluate(() => navigator.clipboard.readText());
      check(clip === link, 'clipboard has ' + clip);
      await mum.click('#i-actions .btn:not(.btn-primary)');
      await mum.waitForSelector('#overlay', { state: 'hidden' });
      await mum.waitForSelector('.gp-page');
      check((await mum.textContent('.gp-tt')) === 'The Smiths', 'title ' + await mum.textContent('.gp-tt'));
      const b = await board(mum);
      check(b.length === 1 && b[0].n === 'You' && b[0].me, 'board ' + JSON.stringify(b));
      await shot(mum, '04-just-mum');
    });
    await step('Dad taps the link on a phone that has never had Jarful', async () => {
      await dad.goto(link + '&test=1&emu=1');
      await dad.waitForSelector('form[data-form="join"]', { timeout: 15000 });
      check(!/join=/.test(dad.url()), 'the join code stayed in the address');
      check(/Join The Smiths/.test(await dad.textContent('.gp-h')), 'heading ' + await dad.textContent('.gp-h'));
      check(/Mum/.test(await dad.textContent('.gp-who-line')), 'no Mum on the invite');
      await shot(dad, '05-join-invite');
      await dad.fill('#gp-name', 'Dad');
      await dad.click('form[data-form="join"] button[type="submit"]');
      await toastText(dad, /You’re in The Smiths/);
      await dad.waitForSelector('.gp-first');
      const rks = await dad.$$eval('.gp-li .gp-rk', a => a.map(x => x.textContent));
      check(rks.every(r => r === '–'), 'nobody should be ranked at 0 points: ' + rks);
      await shot(dad, '06-dad-in');
      await dad.click('[data-act="outside"]');
      await onboard(dad);
    });
    await step('Mum sees Dad arrive', async () => {
      await waitBoard(mum, b => b.length === 2 && b.some(x => x.n === 'Dad'));
      check(/2 people/.test(await mum.textContent('.gp-sub')), 'sub ' + await mum.textContent('.gp-sub'));
    });
    await step('Sam joins with the code typed in, in lower case with a dash', async () => {
      await sam.goto(BASE + '/?test=1&emu=1');
      await onboard(sam);
      await openGroups(sam);
      await sam.click('[data-act="code"]');
      await sam.fill('#gp-code', 'XXXXXO');
      await sam.click('form[data-form="find"] button[type="submit"]');
      check(/Check it against the invite/.test(await sam.textContent('.gp-err')), 'no hint for a mistyped code');
      await sam.fill('#gp-code', 'QQQQQQ');
      await sam.click('form[data-form="find"] button[type="submit"]');
      await sam.waitForSelector('text=That invite has expired');
      await sam.click('[data-act="back"]');
      await sam.click('[data-act="code"]');
      await sam.fill('#gp-code', code.slice(0, 3).toLowerCase() + '-' + code.slice(3).toLowerCase());
      await sam.click('form[data-form="find"] button[type="submit"]');
      await sam.waitForSelector('form[data-form="join"]');
      check(/Mum and Dad/.test(await sam.textContent('.gp-who-line')), 'invite names ' + await sam.textContent('.gp-who-line'));
      await sam.fill('#gp-name', 'Sam');
      await sam.click('form[data-form="join"] button[type="submit"]');
      await toastText(sam, /You’re in The Smiths/);
      await waitBoard(sam, b => b.length === 3);
    });
    let pts = {};
    await step('Everyone catches some weather', async () => {
      await mum.click('#nav-catch');
      await give(mum, 'overcast'); await drain(mum);
      await give(mum, 'windy'); await drain(mum);
      await give(dad, 'thunderstorm', 'b'); await drain(dad);
      await give(dad, 'cloudburst'); await drain(dad);
      await sam.click('#nav-catch');
      await give(sam, 'drizzle'); await drain(sam);
      pts = { Mum: await myPoints(mum), Dad: await myPoints(dad), Sam: await myPoints(sam) };
      log('      points this week', JSON.stringify(pts));
      check(pts.Dad > pts.Mum && pts.Mum > pts.Sam && pts.Sam > 0, 'points ' + JSON.stringify(pts));
    });
    await step('All three boards agree, best first', async () => {
      for (const p of [mum, dad, sam]) {
        await openGroups(p);
        const b = await waitBoard(p, b => b.length === 3 && b.every(x => x.p === pts[x.n === 'You' ? p.who : x.n]));
        check(b[0].r === '1' && b[0].lead && b[1].r === '2' && b[2].r === '3', p.who + ' ranks ' + JSON.stringify(b));
        check((b[0].n === 'You' ? p.who : b[0].n) === 'Dad', p.who + ' top is ' + b[0].n);
      }
      check(await dad.isVisible('.gp-li.lead .gp-crown'), 'no crown on top');
      const jars = await mum.$$eval('.gp-li canvas.gp-jar', cs => cs.length);
      check(jars === 3, 'best-jar pictures ' + jars);
    });
    await step('The feed shows the catches, newest first, without places', async () => {
      await mum.waitForFunction(() => document.querySelectorAll('#panel-groups .gp-item').length === 5, null, { timeout: 10000 });
      const items = await mum.$$eval('.gp-item .gp-ft', a => a.map(x => x.textContent));
      log('      feed', JSON.stringify(items));
      check(/Sam caught Drizzle/.test(items[0]), 'newest first: ' + items[0]);
      const html = await mum.innerHTML('#panel-groups');
      check(!/Leeds|Headingley|Testville/.test(html), 'a place name leaked into the group page');
      await shot(mum, '07-board-feed', true);
      await mum.evaluate(() => window.scrollTo(0, 0));
      await shot(mum, '07-board');
    });
    await step('Mum sends Dad a 👏 and Dad hears about it on the Sky tab', async () => {
      await dad.click('#nav-catch');
      const item = mum.locator('.gp-item', { hasText: 'Dad caught Thunderstorm' });
      await item.locator('.gp-react').click();
      await mum.waitForSelector('.gp-item.open .gp-tray');
      await shot(mum, '08-react-tray');
      await mum.click('.gp-item.open .gp-e[data-v="e0"]');
      await mum.waitForSelector('.gp-item:has-text("Dad caught Thunderstorm") .gp-chip');
      const t = await toastText(dad, /Mum sent 👏 for your thunderstorm/i, 10000);
      log('      Dad saw:', t);
      await dad.waitForSelector('#nav-groups.has-new');
      await openGroups(dad);
      await dad.waitForSelector('.gp-item:has-text("You caught Thunderstorm") .gp-chip');
      check(!(await dad.isVisible('#nav-groups.has-new')), 'the dot stayed after looking');
      check(!(await dad.isVisible('.gp-item:has-text("You caught Thunderstorm") .gp-react')), 'you can react to your own catch');
    });
    await step('Dad answers with a line on Mum’s catch', async () => {
      await mum.click('#nav-catch');
      const item = dad.locator('.gp-item', { hasText: 'Mum caught Windy' });
      await item.locator('.gp-react').click();
      await dad.click('.gp-item.open .gp-l[data-v="l2"]');
      await dad.waitForSelector('.gp-item:has-text("Mum caught Windy") .gp-chip.ln');
      await toastText(mum, /Dad on your windy: “Show-off\.”/i, 10000);
    });
    await step('Sam catches a Supercell, goes top, and gets the card', async () => {
      await sam.click('#nav-catch');
      let saw = false;
      await give(sam, 'supercell');
      await drain(sam, async title => {
        if (title === 'Top of the leaderboard') {
          saw = true;
          const line = await sam.textContent('.gp-tc-line');
          log('      card:', line);
          check(/Supercell took you past Dad and Mum|Supercell took you past Mum and Dad/.test(line), 'card line ' + line);
          await shot(sam, '09-top-card');
        }
      });
      check(saw, 'no top card');
      await toastText(mum, /Sam just caught a Supercell|Sam just caught Supercell/i, 10000).catch(() => toastText(dad, /Sam just caught/i, 5000));
    });
    await step('The Sky tab shows each person their place', async () => {
      await mum.waitForSelector('#group-strip:not([hidden]) .gp-strip');
      const s = await mum.textContent('#group-strip');
      log('      Mum’s strip:', s);
      check(/The Smiths/.test(s) && /behind Sam/.test(s), 'strip ' + s);
      await mum.locator('#group-strip').scrollIntoViewIfNeeded();
      await mum.evaluate(() => window.scrollBy(0, 120));
      await shot(mum, '10-sky-strip');
      await sam.waitForSelector('#group-strip:not([hidden]) .gp-rkbig.first');
      check(/Top by/.test(await sam.textContent('#group-strip')), 'Sam strip ' + await sam.textContent('#group-strip'));
      await mum.click('#group-strip .gp-strip');
      await mum.waitForSelector('#panel-groups:not([hidden]) .gp-page');
      check(/to go top/.test(await mum.textContent('.gp-nudge')), 'nudge ' + await mum.textContent('.gp-nudge'));
    });
    await step('Groups work in dusk too', async () => {
      // after sunset: the app turns dark to match the sky
      await mum.evaluate(() => { WC_TEST.runtime().reading.isDay = false; WC_TEST.points(0); });
      check(await mum.evaluate(() => document.documentElement.classList.contains('dusk')), 'no dusk');
      await mum.click('#nav-catch');
      await mum.locator('#group-strip').scrollIntoViewIfNeeded();
      await mum.evaluate(() => window.scrollBy(0, 120));
      await shot(mum, '11-dusk-sky');
      await mum.click('#nav-groups');
      await mum.waitForSelector('.gp-page');
      await mum.evaluate(() => window.scrollTo(0, 0));
      await shot(mum, '11-dusk');
      await mum.evaluate(() => WC_TEST.evaluate());
      check(!(await mum.evaluate(() => document.documentElement.classList.contains('dusk'))), 'still dusk');
      await mum.click('#nav-catch'); await mum.click('#nav-groups');
    });
    await step('Mum renames the group and herself; everyone sees it', async () => {
      await mum.click('[data-act="menu"]');
      await mum.waitForSelector('#overlay:not([hidden]) [data-gact="rename"]');
      await shot(mum, '12-menu');
      await mum.click('[data-gact="rename"]');
      await mum.fill('#gp-in', 'Smith family');
      await mum.click('#i-actions .btn-primary');
      await mum.waitForSelector('#overlay', { state: 'hidden' });
      await dad.waitForFunction(() => document.querySelector('.gp-tt') && document.querySelector('.gp-tt').textContent === 'Smith family', null, { timeout: 10000 });
      await mum.click('[data-act="menu"]');
      await mum.click('[data-gact="myname"]');
      await mum.fill('#gp-in', 'Mum 🌧️');
      await mum.click('#i-actions .btn-primary');
      await mum.waitForSelector('#overlay', { state: 'hidden' });
      await waitBoard(dad, b => b.some(x => x.n === 'Mum 🌧️'));
    });
    await step('Dad cannot rename or remove; only Mum runs it', async () => {
      await dad.click('[data-act="menu"]');
      await dad.waitForSelector('#overlay:not([hidden]) [data-gact="leave"]');
      check(!(await dad.isVisible('[data-gact="rename"]')) && !(await dad.isVisible('[data-gact="remove"]')), 'Dad has owner options');
      check(/Mum 🌧️ runs this group/.test(await dad.textContent('#i-body')), 'who runs it: ' + await dad.textContent('#i-body'));
      await dad.click('#i-actions .btn-primary');
    });
    await step('Mum takes Sam out; Sam is told, and the old code stops working', async () => {
      await mum.click('[data-act="menu"]');
      await mum.click('[data-gact="remove"]');
      await mum.click('[data-gact="pick"][data-u]:has-text("Sam")');
      await mum.waitForSelector('#i-title:has-text("Remove Sam?")');
      await mum.click('#i-actions .btn-danger');
      await toastText(mum, /Sam has left Smith family/);
      await sam.waitForSelector('#i-title:has-text("You’re no longer in Smith family")', { timeout: 10000 });
      await shot(sam, '13-sam-removed');
      await sam.click('#i-actions .btn-primary');
      await openGroups(sam);
      await sam.waitForSelector('.gp-wel');
      await waitBoard(dad, b => b.length === 2);
      const fresh = await mum.evaluate(() => WC.groups.test.R.g.doc.code);
      check(fresh !== code, 'the code did not change');
      await sam.click('[data-act="code"]');
      await sam.fill('#gp-code', code);
      await sam.click('form[data-form="find"] button[type="submit"]');
      await sam.waitForSelector('text=That invite has expired');
      await sam.click('[data-act="back"]');
      code = fresh;
    });
    await step('A catch made offline reaches the group when back online', async () => {
      await dad.click('#nav-catch');
      await dad.context().setOffline(true);
      await give(dad, 'rain'); await drain(dad);
      await dad.waitForTimeout(1500);
      await dad.context().setOffline(false);
      await openGroups(mum);
      await mum.waitForSelector('.gp-item:has-text("Dad caught Rain")', { timeout: 20000 });
    });
    await step('A new week starts on Monday, and last week’s winner is shown', async () => {
      for (const p of [mum, dad]) {
        await p.evaluate(() => {
          const d = new Date(window.__wcNow()); d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7)); d.setHours(9, 0, 0, 0);
          window.__wcOff = d.getTime() - Date.now();
          document.dispatchEvent(new Event('visibilitychange'));
        });
      }
      await openGroups(dad);
      await waitBoard(mum, b => b.length === 2 && b.every(x => x.p === 0));
      await mum.waitForSelector('.gp-lastwk', { timeout: 10000 });
      check(await mum.evaluate(() => { const a = document.querySelector('.gp-lastwk'), b = document.querySelector('.gp-board'); return !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING); }), 'on Monday last week should come first');
      const lw = await mum.textContent('.gp-lastwk');
      log('      ', lw);
      check(/Last week: Dad won/.test(lw), 'last week ' + lw);
      check(/7 days left/.test(await mum.textContent('.gp-left')), 'days left ' + await mum.textContent('.gp-left'));
      await give(mum, 'mist'); await drain(mum);
      await waitBoard(dad, b => b[0].n === 'Mum 🌧️' && b[0].p > 0);
      await shot(mum, '14-new-week', true);
    });
    await step('Dad leaves, then Mum leaves and the group closes', async () => {
      await dad.click('[data-act="menu"]');
      await dad.click('[data-gact="leave"]');
      await dad.click('#i-actions .btn-danger');
      await toastText(dad, /You’ve left Smith family/);
      await dad.waitForSelector('.gp-wel');
      await waitBoard(mum, b => b.length === 1);
      await mum.click('[data-act="menu"]');
      await mum.click('[data-gact="leave"]');
      check(/the group closes/.test(await mum.textContent('#i-body')), 'no closing note');
      await mum.click('#i-actions .btn-danger');
      await mum.waitForSelector('.gp-wel');
      await mum.waitForSelector('#group-strip', { state: 'hidden' });
      await dad.click('[data-act="code"]');
      await dad.fill('#gp-code', code);
      await dad.click('form[data-form="find"] button[type="submit"]');
      await dad.waitForSelector('text=That invite has expired');
    });
    await step('Small phone (320 wide)', async () => {
      const kid = await player(browser, 'Kid', { w: 320, h: 640 });
      await kid.goto(BASE + '/?test=1&emu=1');
      await onboard(kid);
      await openGroups(kid);
      await kid.click('[data-act="start"]');
      await kid.fill('#gp-gname', 'The Extraordinarily Long Family Name');
      await kid.fill('#gp-name', 'Alexandra-Josephine');
      await kid.click('form[data-form="create"] button[type="submit"]');
      await kid.waitForSelector('#overlay:not([hidden]) .gp-code');
      await shot(kid, '15-320-invite');
      await kid.click('#i-actions .btn:not(.btn-primary)');
      await kid.click('#nav-catch');
      await give(kid, 'blizzard'); await drain(kid);
      await openGroups(kid);
      await waitBoard(kid, b => b.length === 1 && b[0].p > 0);
      const over = await kid.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      check(!over, 'the page scrolls sideways at 320');
      await shot(kid, '16-320-group', true);
      kid.errors.length && log('      Kid errors', kid.errors);
      await kid.context().close();
    });
    await step('With no Firebase project, there is no Groups tab and nothing breaks', async () => {
      const solo = await player(browser, 'Solo');
      await solo.goto(BASE + '/?test=1');
      await onboard(solo);
      check(await solo.isHidden('#nav-groups'), 'Groups tab shows with no project');
      await give(solo, 'drizzle'); await drain(solo);
      check(await solo.isHidden('#group-strip'), 'strip shows with no project');
      await solo.evaluate(() => WC_TEST.state && 1);
      const fbLoaded = await solo.evaluate(() => performance.getEntriesByType('resource').some(r => /firebasejs/.test(r.name)));
      check(!fbLoaded, 'Firebase was downloaded with groups off');
      check(!solo.errors.length, 'errors: ' + solo.errors.join(' | '));
      await solo.context().close();
    });
    await step('Firebase is only fetched once someone is in a group, and no signal gets a clear word', async () => {
      const fresh = await player(browser, 'Fresh');
      await fresh.goto(BASE + '/?test=1&emu=1');
      await onboard(fresh);
      await openGroups(fresh);
      await fresh.waitForTimeout(800);
      const fb = await fresh.evaluate(() => performance.getEntriesByType('resource').some(r => /firebasejs/.test(r.name)));
      check(!fb, 'Firebase was fetched just for opening the tab');
      // no signal: a clear word straight away, not a button that spins
      await fresh.context().setOffline(true);
      await fresh.click('[data-act="start"]');
      await fresh.fill('#gp-gname', 'Offline lot');
      await fresh.fill('#gp-name', 'Me');
      await fresh.click('form[data-form="create"] button[type="submit"]');
      check(/offline/.test(await fresh.textContent('.gp-err')), 'no offline message: ' + await fresh.textContent('.gp-err'));
      await fresh.context().setOffline(false);
      await fresh.click('form[data-form="create"] button[type="submit"]');
      await fresh.waitForSelector('#overlay:not([hidden]) .gp-code', { timeout: 15000 });
      await fresh.context().close();
    });
  } catch (e) {
    for (const p of PAGES.filter(p => !p.isClosed())) {
      await p.screenshot({ path: path.join(OUT, 'fail-' + p.who + '.png') }).catch(() => {});
      const d = await p.evaluate(() => {
        const R = WC.groups.test.R, g = R.g;
        return { tab: document.querySelector('.nav-btn[aria-current="page"]') && document.querySelector('.nav-btn[aria-current="page"]').id, hidden: document.hidden, vis: document.visibilityState,
          overlay: !document.getElementById('overlay').hidden, hop: document.getElementById('hop') && !document.getElementById('hop').hidden, state: R.state,
          days: g && Object.keys(g.days), today: g && g.today, title: document.getElementById('i-title').textContent, panel: document.getElementById('panel-groups').textContent.slice(0, 200), x: g && JSON.stringify(Object.values(g.days).map(d => d.x || null)).slice(0, 400), base: g && Object.keys(g.base).map(k => k + ':' + Object.keys(g.base[k]).length),
          toast: document.getElementById('toast').textContent };
      }).catch(e => String(e));
      log('diag', p.who, JSON.stringify(d));
    }
  }
  for (const p of [mum, dad, sam]) if (p.errors.length) log('errors on', p.who, '\n  ' + p.errors.slice(0, 12).join('\n  '));
  const bad = results.filter(r => r[0] !== 'ok');
  log(`\n${results.length - bad.length} of ${results.length} steps passed`);
  await browser.close();
  srv.close();
  process.exit(bad.length ? 1 : 0);
})();
