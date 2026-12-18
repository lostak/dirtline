// Row heights (Bradley, Dec 18 2026: "consistent height between rows - across everything").
// Loads the real index.html and its CSS (the game script is blocked so nothing boots), fills every
// list with a short row and a very long row in the markup the game renders, then measures: every row
// of a list must be exactly as tall as the others, on a desktop and on a phone.
// Run: npm run test:browser
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require(process.env.PLAYWRIGHT_PATH || '/opt/node-tools/node_modules/playwright')); }

const html = await readFile(ROOT + 'index.html', 'utf8');
const LONG = 'A very long name that keeps going and going well past the width of any list row on a phone or a desktop';
const browser = await chromium.launch();
try {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport });
    await page.route('**/*', (r) => (r.request().url() === 'http://dirtline.test/' ? r.fulfill({ contentType: 'text/html', body: html }) : r.abort()));
    await page.goto('http://dirtline.test/');
    const res = await page.evaluate((LONG) => {
      const $ = (id) => document.getElementById(id);
      for (const id of ['list', 'trailList', 'crewList', 'resBoard', 'profBody', 'dailyBody']) for (let e = $(id); e; e = e.parentElement) e.classList.remove('hide');
      $('list').innerHTML = `<button class="card"><b>Short</b><div class="meta"><span>BC</span></div></button>
        <button class="card"><b>${LONG}</b><div class="meta"><span class="pill new">New</span><span class="pill">Bike park</span><span>12 km away</span><span>${LONG}</span><span>40 runs · 9 lifts · 1500 m</span></div><p>${LONG} ${LONG} ${LONG}</p></button>`;
      $('trailList').innerHTML = `<button class="trow"><span class="dif"></span><span class="nm">A</span><span class="mt">1.2 km</span></button>
        <button class="trow done"><span class="dif"></span><span class="nm"><span class="ck">✓</span>${LONG}<span class="pk">PARK</span><br><small>${LONG}</small></span><span class="mt">12.4 km<br>-800 m</span></button>`;
      $('crewList').innerHTML = `<div class="trow crow"><span class="dot"></span><span class="nm">Al</span></div><div class="trow crow"><span class="dot"></span><span class="nm">${LONG}</span><span class="mt">${LONG}</span></div>`;
      $('resBoard').innerHTML = `<ol class="lb"><li><span class="n">1</span><span class="who">Al</span><span class="t">1:02.33</span></li><li class="me"><span class="n">2</span><span class="who">${LONG}</span><span class="t">12:02.33</span><button class="btn sm">Race</button></li></ol>`;
      $('profBody').innerHTML = `<div class="ach done"><span class="medal">★</span><span class="nm">One<br><small>Short</small></span></div>
        <div class="ach"><span class="medal"></span><span class="nm">${LONG}<br><small>${LONG}</small><span class="abar"><i style="width:40%"></i></span><small class="muted">4 / 10</small></span><span class="rw"><i></i>+1 gear</span></div>`;
      // the Daily calendar: an empty closed day and a finished day with its medal dot are the same size
      $('dailyBody').innerHTML = `<div class="dgrid"><button class="dcell out off" disabled><span>30</span><i></i></button><button class="dcell today sel done m3"><span>18</span><i></i></button><button class="dcell late"><span>${LONG}</span><i></i></button></div>`;
      const h = (sel) => [...document.querySelectorAll(sel)].map((e) => Math.round(e.getBoundingClientRect().height * 10) / 10);
      return { places: h('#list .card'), trails: h('#trailList .trow'), crew: h('#crewList .trow'), board: h('#resBoard .lb li'), achievements: h('#profBody .ach'), calendar: h('#dailyBody .dcell') };
    }, LONG);
    for (const [list, hs] of Object.entries(res)) {
      assert.equal(hs.length, list === 'calendar' ? 3 : 2, `${list}: every row rendered`);
      assert.ok(hs[0] > 0, `${list}: rows are visible at ${viewport.width}px`);
      for (const x of hs) assert.equal(x, hs[0], `${list} rows differ in height at ${viewport.width}px: ${hs.join(' vs ')}`);
    }
    console.log(`rows ok at ${viewport.width}px`, JSON.stringify(res));
    await page.close();
  }
} finally {
  await browser.close();
}
