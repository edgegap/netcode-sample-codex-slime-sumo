// Two headless Chrome tabs click Find Match on your matchmaker, get matched onto one Edgegap
// server and play on it. Needs `npm install`, Chrome, and the page running on a matchmaker-allowed
// origin (this script starts `vite` on http://127.0.0.1:5173).
//   MM_URL=<matchmaker url> MM_TOKEN=<client token> node tools/e2e-matchmaker.mjs
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const { MM_URL, MM_TOKEN } = process.env;
if (!MM_URL || !MM_TOKEN) { console.error('Set MM_URL and MM_TOKEN (printed by scripts/edgegap-setup.mjs).'); process.exit(1); }
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host=127.0.0.1', '--port=5173'], { cwd: process.cwd(), stdio: 'ignore' });
let browser;
try {
  for (let i = 0; i < 75; i++) { try { if ((await fetch('http://127.0.0.1:5173/')).ok) break; } catch {} await delay(200); }
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const t0 = Date.now();
  const tabs = [];
  for (let i = 0; i < 2; i++) {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    page.on('pageerror', (e) => console.error('page error:', e.message));
    page.states = [];
    page.on('websocket', (ws) => ws.on('framereceived', ({ payload }) => { try { const m = JSON.parse(payload); if (m.t === 'state') page.states.push(m); if (m.t === 'welcome') page.welcome = m; } catch {} }));
    await page.goto(`http://127.0.0.1:5173/?mm=${encodeURIComponent(MM_URL)}&token=${encodeURIComponent(MM_TOKEN)}`);
    await page.locator('#find-match-button').click();
    tabs.push(page);
  }
  await Promise.all(tabs.map((p) => p.waitForFunction(() => document.querySelector('#connection-status')?.textContent?.includes('Connected'), null, { timeout: 150000 })));
  console.log(`Matched and connected in ${Math.round((Date.now() - t0) / 1000)} s`);
  const end = Date.now() + 30000;
  while (Date.now() < end && !tabs.every((p) => p.states.some((m) => m.phase === 'playing' && m.s.players.length === 4))) await delay(250);
  const ok = tabs.every((p) => p.states.some((m) => m.phase === 'playing' && m.s.players.length === 4));
  const sameMatch = tabs[0].welcome?.match?.id && tabs[0].welcome.match.id === tabs[1].welcome?.match?.id;
  if (!ok || !sameMatch) throw new Error(`Not one four-seat match (playing=${ok}, sameMatch=${sameMatch})`);
  const id = tabs[0].welcome.id, first = tabs[0].states.at(-1).s.players.find((p) => p.id === id);
  await tabs[0].keyboard.down('d'); await delay(800); await tabs[0].keyboard.up('d'); await delay(300);
  const last = tabs[0].states.at(-1).s.players.find((p) => p.id === id);
  if (Math.hypot(last.x - first.x, last.y - first.y) < 5) throw new Error('Movement did not reach the server');
  console.log(JSON.stringify({ result: 'pass', match: tabs[0].welcome.match.id, humans: tabs[0].welcome.match.players, seats: 4 }));
} finally {
  await browser?.close(); // players leave; the server stops itself a few seconds later
  vite.kill();
}
