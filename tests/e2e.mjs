// End-to-end-Test im echten Chromium (Playwright).
// Statt eines echten Ordners wird das "Origin Private File System" benutzt,
// das dieselbe Schnittstelle (FileSystemDirectoryHandle) hat.
// Aufruf: python3 tests/make_testdata.py && node tests/e2e.mjs
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
}).listen(8123);

let failed = 0;
const check = (cond, msg) => { console.log((cond ? '  ✔ ' : '  ✖ ') + msg); if (!cond) failed++; };

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, locale: 'de-DE' });
const page = await ctx.newPage();
page.on('pageerror', e => { console.log('PAGE ERROR', e.message); failed++; });
page.on('dialog', d => { console.log('     [dialog]', d.type(), d.message().slice(0, 60)); d.accept(); });
page.on('crash', () => console.log('CRASH'));
page.on('close', () => console.log('CLOSE'));
page.on('console', m => { if (m.text().includes('übersprungen')) console.log('     [warn]', m.text().slice(0, 100)); });

const URL_ = 'http://localhost:8123/index.html';
// Hilfsfunktionen im Browser
const helpers = `
  window.__PS_TEST__ = true; // kein gespeicherter Ordner (Headless-Chromium stürzt beim Wiederlesen von OPFS-Handles ab)
  window.__root = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('Bilder', { create: true });
  window.__readJson = async (p) => { let d = await __root(); const parts = p.split('/'); for (const x of parts.slice(0,-1)) d = await d.getDirectoryHandle(x); return JSON.parse(await (await (await d.getFileHandle(parts.at(-1))).getFile()).text()); };
  window.__exists = async (p) => { try { let d = await __root(); const parts = p.split('/'); for (const x of parts.slice(0,-1)) d = await d.getDirectoryHandle(x); await d.getFileHandle(parts.at(-1)); return true; } catch { return false; } };
  window.showDirectoryPicker = async () => __root();
  window.__list = async (p) => { try { let d = await __root(); for (const x of p.split('/')) d = await d.getDirectoryHandle(x); const r = []; for await (const k of d.keys()) r.push(k); return r.sort(); } catch { return []; } };
  window.showSaveFilePicker = async ({ suggestedName }) => { window.__exportName = suggestedName; return (await __root()).getFileHandle('__export.json', { create: true }); };
`;
await page.addInitScript(helpers);

async function openApp() {
  await page.evaluate(() => typeof saveNow === 'function' && saveNow()).catch(() => { });
  await page.goto(URL_);
  await page.click('#btnOpen');
}
const tileNames = () => page.$$eval('#grid .tile', ts => ts.map(t => t.title.split('\n')[0]));

console.log('1) Ordner vorbereiten');
await page.goto(URL_);
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/data/manifest.json')));
await page.evaluate(async (files) => {
  const opfs = await navigator.storage.getDirectory();
  try { await opfs.removeEntry('Bilder', { recursive: true }); } catch { }
  const root = await __root();
  for (const f of files) {
    let d = root; const parts = f.split('/');
    for (const x of parts.slice(0, -1)) d = await d.getDirectoryHandle(x, { create: true });
    const buf = await (await fetch('tests/data/' + f)).arrayBuffer();
    const w = await (await d.getFileHandle(parts.at(-1), { create: true })).createWritable(); await w.write(buf); await w.close();
  }
  indexedDB.deleteDatabase('pictureselector');
}, manifest);

console.log('2) Öffnen, Person wählen, Sortierung');
await openApp();
await page.waitForSelector('#dlg[open] .persons button');
await page.click('#dlg .persons button:has-text("Nico")');
await page.waitForSelector('#grid .tile');
let names = await tileNames();
console.log('     ' + names.join(', '));
check(names.length === 9, '9 Bilder (Video ignoriert): ' + names.length);
check(names[0] === '2025/Kroatien/IMG_0001.jpg' && names[1] === '2025/Kroatien/IMG_0042.heic' && names[2] === '2025/Handy/IMG_0001.jpg' && names[3] === '2025/Kroatien/IMG_0002.jpg', 'nach EXIF-Zeit über Kameras gemischt');
await page.waitForFunction(() => document.querySelectorAll('#grid .tile img').length >= 9, null, { timeout: 30000 }).catch(() => { });
check(await page.$$eval('#grid .tile img', x => x.length) === 9, 'alle Vorschaubilder erzeugt (inkl. HEIC)');
const heicThumb = await page.$eval('#grid .tile[title^="2025/Kroatien/IMG_0042.heic"] img', i => i.naturalWidth + 'x' + i.naturalHeight).catch(() => 'none');
check(heicThumb === '420x315', 'HEIC-Vorschau dekodiert: ' + heicThumb);
const rot = await page.$$eval('#grid .tile', ts => { const t = ts.find(x => x.title.startsWith('2025/Handy/hochkant')); const i = t.querySelector('img'); return i.naturalWidth + 'x' + i.naturalHeight; });
check(rot === '315x420', 'EXIF-Drehung (Orientation 6) beachtet: ' + rot);
await page.screenshot({ path: 'tests/shot-grid.png' });
check((await page.textContent('#grid .tile:nth-child(1) .who')) === 'N:', 'Kürzel der Person vor den Sternen');
const fns = await page.$$eval('#grid .tile .fn', x => x.map(e => e.textContent));
check(fns.some(x => x.startsWith('…\\')) && fns.every(x => x.length > 0), 'Dateiname unten rechts, langer Ordner als …\\: ' + fns.slice(0, 3).join(' | '));
await page.$eval('#fSize', e => { e.value = 420; e.dispatchEvent(new Event('input')); });
await page.waitForTimeout(200);
check((await page.textContent('#grid .tile:nth-child(1) .fn')) === '2025\\Kroatien\\IMG_0001.jpg', 'große Kacheln: ganzer Pfad');
await page.screenshot({ path: 'tests/shot-grid-big.png' });
await page.$eval('#fSize', e => { e.value = 180; e.dispatchEvent(new Event('input')); });

console.log('3) Bewerten und Taggen');
await page.click('#grid .tile:nth-child(1)');
await page.keyboard.press('4');
await page.keyboard.press('ArrowRight');
await page.keyboard.press('5');
await page.keyboard.press('t');
await page.fill('#newTag', 'Urlaub Kroatien 2025');
await page.press('#newTag', 'Enter');
await page.click('#dlgFoot button');
await page.waitForTimeout(1500);
let data = await page.evaluate(() => __readJson('pictureselector.json'));
check(data.images['2025/Kroatien/IMG_0001.jpg']?.stars.Nico === 4, 'Sterne gespeichert (4)');
check(data.images['2025/Kroatien/IMG_0042.heic']?.stars.Nico === 5, 'HEIC bewertet (5)');
check(data.images['2025/Kroatien/IMG_0042.heic']?.tags.includes('Urlaub Kroatien 2025'), 'Tag gespeichert');
check(data.images['2025/Kroatien/IMG_0042.heic']?.id?.exif === '2025-08-14T10:22:31.45|Apple|iPhone 13|800x600', 'EXIF-Fingerabdruck: ' + data.images['2025/Kroatien/IMG_0042.heic']?.id?.exif);
check(/^\d+\|[0-9a-f]{8}$/.test(data.images['2025/Kroatien/IMG_0001.jpg']?.id?.quick || ''), 'Schnell-Hash vorhanden');
// zweites Speichern erzeugt Sicherung
await page.keyboard.press('3'); await page.waitForTimeout(1500);
check(await page.evaluate(() => __exists('pictureselector.bak.json')), 'Sicherung pictureselector.bak.json geschrieben');
let logs = await page.evaluate(() => __list('_Protokoll'));
check(logs.length === 1 && /^\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.json$/.test(logs[0]), 'Protokoll: eine Datei für diese Sitzung: ' + logs.join(', '));
let log = await page.evaluate(n => __readJson('_Protokoll/' + n), logs[0]);
const c42 = log.changes.filter(c => c.path === '2025/Kroatien/IMG_0042.heic');
check(c42.some(c => c.what === 'stars' && c.person === 'Nico' && c.from === 0 && c.to === 3) && c42.some(c => c.what === 'tagAdded' && c.tag === 'Urlaub Kroatien 2025'), 'Protokoll: Sterne (0→3) und Tag mit Person und Zeit: ' + JSON.stringify(c42));
check(log.changes.every(c => c.time) && log.data.images['2025/Kroatien/IMG_0042.heic']?.stars.Nico === 3 && log.person === 'Nico', 'Protokoll: Zeitpunkte und vollständiger Stand wie pictureselector.json');
await page.keyboard.press('5'); await page.waitForTimeout(1200);

// Klick auf Stern im Raster
await page.click('#grid .tile[title^="2025/Handy/serie_1.jpg"] .stars span[data-s="3"]');
await page.waitForTimeout(1200);
data = await page.evaluate(() => __readJson('pictureselector.json'));
check(data.images['2025/Handy/serie_1.jpg']?.stars.Nico === 3, 'Stern im Raster angeklickt (3)');
await page.click('#grid .tile[title^="2025/Handy/serie_1.jpg"] .stars span[data-s="3"]');
await page.waitForTimeout(1200);
data = await page.evaluate(() => __readJson('pictureselector.json'));
check(!data.images['2025/Handy/serie_1.jpg']?.stars.Nico, 'gleicher Stern nochmal = entfernt');
await page.click('#grid .tile:nth-child(2)');

console.log('4) Einzelansicht');
await page.keyboard.press('Enter');
await page.waitForSelector('#viewer:not(.hidden)');
await page.waitForFunction(() => document.querySelector('#vImg').naturalWidth > 0);
check(await page.$eval('#vImg', i => i.naturalWidth) === 800, 'HEIC in voller Größe angezeigt');
await page.keyboard.press('ArrowRight');
await page.keyboard.press('2');
await page.waitForTimeout(300);
await page.screenshot({ path: 'tests/shot-viewer.png' });
check((await page.$$eval('#vStrip .it', x => x.length)) === (await page.$$eval('#grid .tile', x => x.length)) && await page.$eval('#vStrip .it.cur', x => [...x.parentNode.children].indexOf(x)) === 2, 'Leiste rechts zeigt alle Bilder, aktuelles (3.) markiert');
check((await page.textContent('#vStrip .it.cur .st')) === 'N:★★', 'Leiste zeigt Sterne des aktuellen Bildes');
await page.waitForFunction(() => document.querySelectorAll('#vStrip .it img').length >= 2);
check(true, 'Leiste lädt Vorschaubilder');
const meta0 = await page.textContent('#vMeta');
await page.click('#vStrip .it:last-child');
await page.waitForTimeout(200);
check((await page.textContent('#vMeta')) !== meta0, 'Klick in der Leiste springt zum Bild');
await page.screenshot({ path: 'tests/shot-strip.png' });
await page.keyboard.press('l');
check(await page.$eval('#vStrip', x => getComputedStyle(x).display) === 'none', 'Taste L blendet die Leiste aus');
await page.keyboard.press('l');
check(await page.$eval('#vStrip', x => getComputedStyle(x).display) !== 'none', 'Taste L blendet sie wieder ein');
await page.keyboard.press('Escape');

console.log('5) Filter');
await page.selectOption('#fStars label:has-text("Nico") select', '4');
names = await tileNames();
check(names.length === 2, 'Filter Nico ≥ 4: ' + names.length);
await page.selectOption('#fStars label:has-text("Nico") select', 'any');
await page.click('#tagFilter .chip:has-text("Urlaub")');
check((await tileNames()).length === 1, 'Tag-Filter');
await page.click('#tagFilter .chip:has-text("Urlaub")');

console.log('5b) Sterne-Übersicht');
const stat = v => page.$eval(`#stats .chip[data-v="${v}"] b`, b => +b.textContent);
const sc = { all: await stat('any'), none: await stat('none'), s1: await stat('e1'), s2: await stat('e2'), s3: await stat('e3'), s4: await stat('e4'), s5: await stat('5') };
console.log('     ', JSON.stringify(sc));
check(sc.all === 9 && sc.none + sc.s1 + sc.s2 + sc.s3 + sc.s4 + sc.s5 === 9, 'Übersicht: Summe stimmt mit Gesamtzahl überein');
check(sc.s4 === 1 && sc.s5 === 1 && sc.s2 === 1, 'Übersicht zählt 1× ★★, 1× ★★★★, 1× ★★★★★');
await page.click('#stats .chip[data-v="e4"]');
check((await tileNames()).length === 1 && await page.$eval('#fStars label:has-text("Nico") select', s => s.value) === 'e4', 'Klick auf ★★★★ filtert genau 4 Sterne');
check(await stat('none') === sc.none, 'Übersicht bleibt beim Filtern vollständig');
await page.click('#stats .chip[data-v="none"]');
check((await tileNames()).length === sc.none, 'Klick auf „ohne ★“ zeigt unbewertete');
await page.click('#grid .tile:nth-child(1)'); await page.keyboard.press('1'); await page.waitForTimeout(100);
check(await stat('none') === sc.none - 1 && await stat('e1') === sc.s1 + 1, 'Übersicht aktualisiert sich beim Bewerten');
await page.keyboard.press('0'); await page.keyboard.press('Escape');
await page.screenshot({ path: 'tests/shot-stats.png' });
await page.click('#stats .chip[data-v="none"]');
check(await page.$eval('#fStars label:has-text("Nico") select', s => s.value) === 'any', 'zweiter Klick hebt Filter auf');

console.log('6) Verschieben mit Namenskollision');
// IMG_0001.jpg aus Handy und aus Kroatien in denselben neuen Ordner
await page.click('#grid .tile[title^="2025/Kroatien/IMG_0001.jpg"]');
await page.click('#grid .tile[title^="2025/Handy/IMG_0001.jpg"]', { modifiers: ['Control'] });
await page.keyboard.press('m');
await page.fill('#newDir', 'Auswahl');
await page.click('#dlgFoot button.primary');
await page.waitForTimeout(1500);
check(await page.evaluate(() => __exists('Auswahl/IMG_0001.jpg')) && await page.evaluate(() => __exists('Auswahl/IMG_0001_1.jpg')), 'beide verschoben, zweite als IMG_0001_1.jpg');
check(!(await page.evaluate(() => __exists('2025/Kroatien/IMG_0001.jpg'))), 'Original ist weg');
data = await page.evaluate(() => __readJson('pictureselector.json'));
check(data.images['Auswahl/IMG_0001.jpg']?.stars.Nico === 4, 'Bewertung ist mitgewandert');

console.log('7) Papierkorb und Wiederherstellen');
await page.click('#grid .tile[title^="WhatsApp/"]');
await page.keyboard.press('Delete');
await page.waitForTimeout(800);
check(await page.evaluate(() => __exists('_Papierkorb/WhatsApp/IMG-20250901-WA0001.jpg')), 'in _Papierkorb mit Ursprungspfad');
check((await tileNames()).length === 8, 'aus der Ansicht verschwunden');
await page.click('#btnTrashView');
check((await tileNames()).length === 1, 'Papierkorb-Ansicht zeigt 1 Bild');
await page.click('#grid .tile');
await page.click('#sRestore');
await page.waitForTimeout(800);
check(await page.evaluate(() => __exists('WhatsApp/IMG-20250901-WA0001.jpg')), 'wiederhergestellt');
await page.click('#btnTrashView');

console.log('8) Export');
await page.click('#btnExport');
await page.click('#dlgFoot button.primary');
await page.waitForTimeout(800);
const exp = await page.evaluate(() => __readJson('__export.json'));
const expName = await page.evaluate(() => window.__exportName);
check(/^bewertungen-nico-\d{4}-\d{2}-\d{2}\.json$/.test(expName), 'Dateiname ' + expName);
check(exp.person === 'Nico' && exp.images.length >= 3 && exp.images.every(i => i.id), 'Export enthält Nicos Sterne mit Fingerabdruck');

console.log('9) Wiedererkennung nach Umbenennen außerhalb des Tools');
await page.evaluate(async () => {
  const r = await __root(); const d = await (await r.getDirectoryHandle('2025')).getDirectoryHandle('Kroatien');
  const h = await d.getFileHandle('IMG_0042.heic'); await h.move('20250814_102231.heic');
});
await openApp();
await page.waitForSelector('#dlg[open] .persons button');
await page.click('#dlg .persons button:has-text("Nico")');
await page.waitForTimeout(1800);
data = await page.evaluate(() => __readJson('pictureselector.json'));
check(data.images['2025/Kroatien/20250814_102231.heic']?.stars.Nico === 5 && !data.images['2025/Kroatien/IMG_0042.heic'], 'Bewertung dem umbenannten Bild zugeordnet');
logs = await page.evaluate(() => __list('_Protokoll'));
check(logs.length === 2, 'Protokoll: neue Sitzung = neue Datei, alte bleibt: ' + logs.join(', '));
log = await page.evaluate(n => __readJson('_Protokoll/' + n), logs[1]);
check(log.changes.length === 1 && log.changes[0].what === 'moved' && log.changes[0].from === '2025/Kroatien/IMG_0042.heic' && log.changes[0].to === '2025/Kroatien/20250814_102231.heic', 'Protokoll: Umbenennen als „moved“ ohne falsche Sternänderung: ' + JSON.stringify(log.changes));
check(!(await page.$$eval('#fFolder option', o => o.map(x => x.value))).includes('_Protokoll'), 'Protokoll-Ordner erscheint nicht als Bilderordner');

console.log('10) Import von Simone (andere Ordnerstruktur)');
const heicId = data.images['2025/Kroatien/20250814_102231.heic'].id;
const a2 = (await page.evaluate(() => __readJson('pictureselector.json')));
const simone = { type: 'pictureselector-export', version: 1, person: 'Simone', tags: ['Familie'], images: [
  { path: 'Urlaub/irgendwas.heic', id: { exif: heicId.exif }, stars: 3, tags: ['Familie'] },
  { path: 'gibtsnicht.jpg', id: { quick: '1|deadbeef' }, stars: 5 },
] };
fs.writeFileSync('/tmp/claude-0/simone.json', JSON.stringify(simone));
void a2;
await page.setInputFiles('#importFile', '/tmp/claude-0/simone.json');
await page.waitForSelector('#dlg[open]');
const rep = await page.$eval('#dlgBody', b => b.textContent);
check(rep.includes('1 Bilder zugeordnet') && rep.includes('1 nicht gefunden'), 'Bericht: ' + rep.slice(0, 80));
await page.click('#dlgFoot button');
await page.waitForTimeout(1500);
data = await page.evaluate(() => __readJson('pictureselector.json'));
const e = data.images['2025/Kroatien/20250814_102231.heic'];
check(e.stars.Simone === 3 && e.stars.Nico === 5, 'Simones Sterne ergänzt, Nicos unverändert');
check(e.tags.includes('Familie') && e.tags.includes('Urlaub Kroatien 2025'), 'Tags zusammengeführt');
check(data.people.includes('Simone'), 'Simone in Personenliste');
const orow = page.locator('#grid .tile[title^="2025/Kroatien/20250814_102231.heic"] .orow');
check((await orow.count()) === 1 && (await orow.locator('.who').textContent()) === 'S:' && (await orow.locator('.ostars span.on').count()) === 3, 'Simones Sterne unter Nicos Zeile (S: ★★★)');
await page.locator('#grid .tile[title^="2025/Kroatien/20250814_102231.heic"]').screenshot({ path: 'tests/shot-tile.png' });
await page.screenshot({ path: 'tests/shot-grid2.png' });
await page.dblclick('#grid .tile[title^="2025/Kroatien/20250814_102231.heic"]');
await page.waitForSelector('#viewer:not(.hidden)');
check((await page.$$eval('#vStrip .it.cur .st', x => x.map(y => y.textContent))).join(' ') === 'N:★★★★★ S:★★★', 'Leiste zeigt beide Bewertungen (N: ★★★★★, S: ★★★)');
await page.waitForTimeout(400);
await page.screenshot({ path: 'tests/shot-strip2.png' });
await page.keyboard.press('Escape');

console.log('11) Zeitkorrektur und Englisch');
await page.click('#btnSettings');
const camInput = page.locator('#setCams .it:has-text("Canon EOS 250D") input');
await camInput.fill('-3'); await camInput.dispatchEvent('change');
await page.selectOption('#setLang', 'en');
await page.click('#dlgFoot button');
names = await tileNames();
check(names[0] === 'Auswahl/IMG_0001.jpg' && names[1] === '2025/Kroatien/IMG_0002.jpg', 'Canon -3h: 11:00 → 08:00 rutscht vor die iPhone-Bilder: ' + names.slice(0, 3).join(', '));
check((await page.textContent('#btnExport')) === 'Export', 'Oberfläche auf Englisch');
await page.screenshot({ path: 'tests/shot-en.png' });

console.log('10b) Übersicht für andere Person (Simone)');
await page.selectOption('#statsPerson', 'Simone');
const ss = { all: await stat('any'), none: await stat('none'), s1: await stat('e1'), s2: await stat('e2'), s3: await stat('e3'), s4: await stat('e4'), s5: await stat('5') };
console.log('     ', JSON.stringify(ss));
check(ss.all > 0 && ss.none + ss.s1 + ss.s2 + ss.s3 + ss.s4 + ss.s5 === ss.all && ss.none < ss.all, 'Übersicht zählt Simones Sterne');
const lvl = ['e1', 'e2', 'e3', 'e4', '5'].find(v => ss[{ e1: 's1', e2: 's2', e3: 's3', e4: 's4', 5: 's5' }[v]] > 0);
await page.click(`#stats .chip[data-v="${lvl}"]`);
check(await page.$eval('#fStars label:has-text("Simone") select', s => s.value) === lvl && await page.$eval('#fStars label:has-text("Nico") select', s => s.value) === 'any', 'Klick filtert nach Simones Sternen, Nicos Filter bleibt');
check(await page.inputValue('#statsPerson') === 'Simone', 'Auswahl Simone bleibt nach dem Filtern');
await page.screenshot({ path: 'tests/shot-stats-simone.png' });
await page.click(`#stats .chip[data-v="${lvl}"]`);
await page.selectOption('#statsPerson', 'Nico');

console.log('11b) Ordneranzeige in der Kopfzeile');
check((await page.$$eval('#crumb button.part', x => x.length)) === 1 && /\d/.test(await page.textContent('#crumb .cnt')), 'Kopfzeile zeigt Hauptordner und Anzahl');
check((await page.title()).includes('Picture Selector') && !(await page.title()).startsWith('Picture Selector'), 'Ordnername im Browser-Tab');
await page.selectOption('#fFolder', '2025/Kroatien');
check((await page.$$eval('#crumb button.part', x => x.map(b => b.textContent))).join('/').endsWith('2025/Kroatien'), 'Unterordner erscheint als Pfad');
await page.screenshot({ path: 'tests/shot-crumb.png' });
await page.click('#crumb button.part >> nth=1');
check(await page.inputValue('#fFolder') === '2025', 'Klick auf Pfadteil springt zurück');
await page.click('#crumb button.part >> nth=0');
check(await page.inputValue('#fFolder') === '', 'Klick auf Hauptordner zeigt alle');

console.log('12) Umbenennen nach Aufnahmezeit');
await page.selectOption('#fFolder', '2025/Handy');
await page.click('#grid .tile[title^="2025/Handy/serie_2.jpg"]');
await page.keyboard.press('2');
await page.keyboard.press('Control+a');
await page.keyboard.press('r');
await page.waitForSelector('#renList');
await page.screenshot({ path: 'tests/shot-rename.png' });
check((await page.$$eval('#renList .it', x => x.length)) === 3 && (await page.textContent('#renList')).includes('20250816_120000_1.jpg'), 'Vorschau zeigt 3 Umbenennungen inkl. _1');
await page.click('#dlgFoot button.primary');
await page.waitForTimeout(1500);
check(await page.evaluate(() => __exists('2025/Handy/20250815_080000.jpg')), 'hochkant.jpg → 20250815_080000.jpg');
check(await page.evaluate(() => __exists('2025/Handy/20250816_120000.jpg')) && await page.evaluate(() => __exists('2025/Handy/20250816_120000_1.jpg')), 'gleiche Sekunde → _1');
check(!(await page.evaluate(() => __exists('2025/Handy/serie_1.jpg'))) && !(await page.evaluate(() => __exists('2025/Handy/serie_2.jpg'))), 'alte Namen sind weg');
data = await page.evaluate(() => __readJson('pictureselector.json'));
check(data.images['2025/Handy/20250816_120000_1.jpg']?.stars.Nico === 2 && !data.images['2025/Handy/serie_2.jpg'], 'Sterne sind mitgewandert');
await page.selectOption('#fFolder', '');
await page.click('#grid .tile:nth-child(1)');
await page.keyboard.press('Control+a');
await page.keyboard.press('r');
await page.waitForSelector('#renList');
const dlgText = await page.textContent('#dlg');
check(/2 without capture time/.test(dlgText), 'Bilder ohne EXIF werden übersprungen');
await page.click('#dlgFoot button.primary');
await page.waitForTimeout(1500);
check(await page.evaluate(() => __exists('2025/Kroatien/20250814_080000.jpg')), 'Zeitkorrektur der Kamera (-3h) im Namen berücksichtigt');
check(await page.evaluate(() => __exists('WhatsApp/IMG-20250901-WA0001.jpg')) && await page.evaluate(() => __exists('Screens/screenshot.png')), 'Bilder ohne EXIF unverändert');
await page.click('#grid .tile:nth-child(1)');
await page.keyboard.press('Control+a');
await page.keyboard.press('r');
await page.waitForSelector('#dlg:not(.hidden)');
check(!(await page.$('#renList')) && (await page.$$eval('#dlgFoot button', x => x.length)) === 1, 'zweiter Durchlauf: nichts mehr umzubenennen');
await page.keyboard.press('Escape');

console.log('13) Drehen und Spiegeln');
const tileSel = p => `#grid .tile[title^="${p}"]`;
const fileOri = p => page.evaluate(async (p) => { let d = await __root(); const parts = p.split('/'); for (const x of parts.slice(0, -1)) d = await d.getDirectoryHandle(x); const f = await (await d.getFileHandle(parts.at(-1))).getFile(); const r = findJpegOrientation(await f.slice(0, 131072).arrayBuffer()); return r && !r.noExif ? r.value : null; }, p);
const fileSize = p => page.evaluate(async (p) => { let d = await __root(); const parts = p.split('/'); for (const x of parts.slice(0, -1)) d = await d.getDirectoryHandle(x); return (await (await d.getFileHandle(parts.at(-1))).getFile()).size; }, p);
const imgDims = p => page.evaluate(async (p) => { let d = await __root(); const parts = p.split('/'); for (const x of parts.slice(0, -1)) d = await d.getDirectoryHandle(x); const b = await createImageBitmap(await (await d.getFileHandle(parts.at(-1))).getFile()); return b.width + 'x' + b.height; }, p);
const HK = '2025/Handy/20250815_080000.jpg';
const sz0 = await fileSize(HK);
await page.click(tileSel(HK)); await page.keyboard.press('Control+ArrowRight'); await page.waitForTimeout(400);
check(await fileOri(HK) === 3 && await fileSize(HK) === sz0, 'JPG rechts drehen: EXIF 6 → 3, Dateigröße gleich (verlustfrei)');
await page.keyboard.press('h'); await page.waitForTimeout(400);
check(await fileOri(HK) === 4, 'JPG horizontal spiegeln: 3 → 4');
const WA = 'WhatsApp/IMG-20250901-WA0001.jpg';
await page.click(tileSel(WA)); await page.keyboard.press('Control+ArrowRight'); await page.waitForTimeout(1200);
check(await fileOri(WA) === 6, 'JPG ohne EXIF (WhatsApp): Orientation eingefügt');
check(await imgDims(WA) === '600x800', 'WhatsApp-Bild wird hochkant angezeigt: ' + await imgDims(WA));
const waThumb = await page.$eval(tileSel(WA) + ' img', i => i.naturalWidth + 'x' + i.naturalHeight).catch(() => 'keins');
check(waThumb === '315x420', 'Vorschau neu erzeugt: ' + waThumb);
const PNG = 'Screens/screenshot.png';
await page.click(tileSel(PNG)); await page.keyboard.press('Control+ArrowLeft'); await page.waitForTimeout(1200);
check(await imgDims(PNG) === '600x800', 'PNG links gedreht (Pixel): ' + await imgDims(PNG));
const HE = '2025/Kroatien/20250814_102231.heic';
await page.click(tileSel(HE)); await page.keyboard.press('v'); await page.waitForTimeout(1300);
data = await page.evaluate(() => __readJson('pictureselector.json'));
check(data.images[HE]?.orient === 4 && data.images[HE]?.stars.Nico === 5, 'HEIC: nur Anzeige, in pictureselector.json gemerkt (4), Sterne bleiben');
check(/rotate\(180deg\) scaleX\(-1\)/.test(await page.$eval(tileSel(HE) + ' img', i => i.style.transform)), 'HEIC-Vorschau per Anzeige gedreht');
await page.keyboard.press('Enter'); await page.waitForSelector('#viewer:not(.hidden)'); await page.waitForTimeout(500);
check(/rotate\(180deg\)/.test(await page.$eval('#vImg', i => i.style.transform)), 'Einzelansicht zeigt HEIC gedreht');
await page.click('#viewer .xf button[data-xf="v"]'); await page.waitForTimeout(1300);
data = await page.evaluate(() => __readJson('pictureselector.json'));
check(!data.images[HE]?.orient && (await page.$eval('#vImg', i => i.style.transform)) === '', 'Knopf in der Einzelansicht: zurückgespiegelt');
await page.screenshot({ path: 'tests/shot-rotate-viewer.png' });
await page.keyboard.press('Escape');
const CA = '2025/Kroatien/20250814_080000.jpg';
await page.click(tileSel(CA)); await page.click('#selbar .xf button[data-xf="right"]'); await page.waitForTimeout(1300);
data = await page.evaluate(() => __readJson('pictureselector.json'));
check(data.images[CA]?.orient === 6 && await fileOri(CA) === null, 'JPG mit EXIF ohne Dreh-Feld: nur Anzeige (6)');
await page.screenshot({ path: 'tests/shot-rotate.png' });

console.log('14) Ort: GPS, Karte, Ortsnamen');
// Kartenkacheln und Ortsdienst im Test nicht wirklich abfragen
const PNG1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
let tileReq = 0; const nomReq = [];
await page.route(/tile\.openstreetmap\.org|arcgisonline\.com/, r => { tileReq++; r.fulfill({ status: 200, contentType: 'image/png', body: PNG1 }); });
await page.route('https://nominatim.openstreetmap.org/**', r => {
  const u = new URL(r.request().url()); nomReq.push(u.searchParams.get('lat') + ',' + u.searchParams.get('lon'));
  const lat = +u.searchParams.get('lat');
  const a = lat > 43 ? { city: 'Split', state: 'Splitsko-dalmatinska', country: 'Kroatien', country_code: 'hr' }
    : lat > 42 ? { town: 'Dubrovnik', country: 'Kroatien', country_code: 'hr' } : { city: 'Sydney', state: 'NSW', country: 'Australien', country_code: 'au' };
  r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ address: a, name: a.city || a.town }) });
});
const geoN = await page.evaluate(() => S.files.filter(hasGeo).map(f => f.path).sort());
console.log('     ' + geoN.join(', '));
check(geoN.length === 5, '5 Bilder mit GPS erkannt: ' + geoN.length);
check(geoN.includes(HE), 'GPS auch aus HEIC gelesen');
const sy = await page.evaluate(() => { const f = S.files.find(f => f.meta.lat < 0); return f && [f.meta.lat, f.meta.lon]; });
check(sy && sy[0] === -33.8568 && sy[1] === 151.2153, 'Südhalbkugel richtig (S = minus): ' + sy);
await page.click(tileSel(HE)); await page.keyboard.press('Enter'); await page.waitForSelector('#viewer:not(.hidden)');
const vg = await page.textContent('#vGeo');
check(/43\.50810° N, 16\.44020° E/.test(vg), 'Einzelansicht zeigt Koordinaten: ' + vg);
check(/mlat=43\.5081&mlon=16\.4402/.test(await page.$eval('#vGeo a', a => a.href)), 'Link zu OpenStreetMap');
await page.keyboard.press('k');
await page.waitForSelector('#mapPane:not(.hidden) .psPin, #mapPane:not(.hidden) .marker-cluster', { timeout: 10000 });
await page.waitForTimeout(600);
check(await page.isHidden('#viewer'), 'K in der Einzelansicht: Karte geöffnet');
let gn = await tileNames();
check(gn.length >= 1 && gn.length <= 3 && gn.includes(HE) && !gn.includes('2025/Handy/20250816_120000.jpg') && !gn.includes('Auswahl/20250814_103000.jpg'), 'Raster zeigt nur Bilder im Kartenausschnitt (Split): ' + gn.length);
check(tileReq > 0, 'Kartenkacheln angefragt: ' + tileReq);
await page.click('#mapClose'); await page.waitForTimeout(300);
check((await tileNames()).length === 9 && await page.isHidden('#mapPane'), 'Karte schließen hebt den Filter auf');
await page.click('#main'); await page.keyboard.press('k');
await page.waitForSelector('#mapPane:not(.hidden)'); await page.waitForTimeout(800);
gn = await tileNames();
check(gn.length === 5, 'Ganze Karte: Raster zeigt die 5 Bilder mit Ort: ' + gn.length);
check(/5 of 9/.test(await page.textContent('#mapInfo')), 'Hinweis: ' + await page.textContent('#mapInfo'));
await page.screenshot({ path: 'tests/shot-map.png' });
const clusters = await page.$$('.marker-cluster');
check(clusters.length >= 1, 'Bilder werden zu Haufen zusammengefasst: ' + clusters.length);
await page.evaluate(() => M.map.setView([43.5083, 16.4406], 12, { animate: false })); await page.waitForTimeout(500);
gn = await tileNames();
check(gn.length === 3, 'Ausschnitt Split: 3 Bilder: ' + gn.length);
await page.click('#mapKeep'); await page.waitForTimeout(300);
check(await page.isHidden('#mapPane') && (await tileNames()).length === 3 && await page.isVisible('#geoChip'), 'Nur Ausschnitt zeigen: Karte zu, Filter bleibt als Chip');
await page.click('#geoChip b'); await page.waitForTimeout(200);
check((await tileNames()).length === 9, 'Chip ✕ hebt Filter auf');

// Ortsnamen nur auf Knopfdruck
check(nomReq.length === 0, 'ohne Knopfdruck keine Anfrage an den Ortsdienst');
await page.click('#main'); await page.keyboard.press('k'); await page.waitForSelector('#mapPane:not(.hidden)');
await page.click('#mapPlaces'); await page.waitForSelector('#dlg[open]');
const pt = await page.textContent('#dlgBody');
check(/For 5 pictures, 3 places/.test(pt), 'Dialog nennt Anzahl und Datenschutz: ' + pt.slice(0, 60));
const t0 = Date.now();
await page.click('#dlgFoot button.primary');
await page.waitForFunction(() => document.querySelector('#progress').classList.contains('hidden') && S.data.places && Object.keys(S.data.places).length === 3, null, { timeout: 15000 });
const dt = Date.now() - t0;
check(nomReq.length === 3 && dt >= 2000, `3 Anfragen, höchstens 1 pro Sekunde (${dt} ms): ${nomReq.join(' ')}`);
check(nomReq.every(x => /^-?\d+\.\d{2},-?\d+\.\d{2}$/.test(x)), 'nur gerundete Koordinaten gesendet');
await page.waitForTimeout(1200);
data = await page.evaluate(() => __readJson('pictureselector.json'));
check(data.places && data.places['43.51,16.44']?.city === 'Split' && data.places['42.65,18.09']?.city === 'Dubrovnik', 'Ortsnamen in pictureselector.json gespeichert');
await page.click('#mapClose');
const opts = await page.$$eval('#fPlace option', o => o.map(x => x.textContent.trim()));
check(opts.includes('Kroatien (4)') && opts.includes('Split (3)') && opts.includes('Sydney (1)'), 'Filter „Ort“: ' + opts.join(' | '));
await page.selectOption('#fPlace', 'p:Kroatien|Split'); await page.waitForTimeout(200);
check((await tileNames()).length === 3, 'Filter Split: 3 Bilder');
await page.selectOption('#fPlace', 'none'); await page.waitForTimeout(200);
check((await tileNames()).length === 4, 'Filter ohne Ortsname: 4 Bilder');
await page.selectOption('#fPlace', 'p:Kroatien|Split'); await page.waitForTimeout(200);
await page.click('#main'); await page.keyboard.press('Control+a'); await page.keyboard.press('t'); await page.waitForSelector('#dlg[open] #tagSugg');
const sg = await page.$$eval('#tagSugg .chip', x => x.map(c => c.textContent));
check(sg.join() === '+ Split,+ Kroatien', 'Tag-Vorschläge aus dem Ort: ' + sg.join());
await page.click('#tagSugg .chip:has-text("Split")'); await page.waitForTimeout(1200);
data = await page.evaluate(() => __readJson('pictureselector.json'));
check(Object.values(data.images).filter(e => e.tags.includes('Split')).length === 3, 'Tag „Split“ für 3 Bilder gesetzt');
await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
await page.selectOption('#fPlace', '');
await page.click(tileSel(HE)); await page.keyboard.press('Enter'); await page.waitForSelector('#viewer:not(.hidden)');
check(/Split, Kroatien/.test(await page.textContent('#vGeo')), 'Einzelansicht zeigt Ortsnamen');
await page.screenshot({ path: 'tests/shot-geo-viewer.png' });
await page.keyboard.press('Escape');
await page.click('#main'); await page.keyboard.press('k'); await page.waitForSelector('#mapPane:not(.hidden)');
await page.click('#mapPlaces'); await page.waitForSelector('#dlg[open]');
check(/already have a place name/.test(await page.textContent('#dlgBody')) && nomReq.length === 3, 'zweites Mal: alles schon bekannt, keine neue Anfrage');
await page.keyboard.press('Escape'); await page.click('#mapClose');

console.log('15) Robustheit: unlesbare Datei, fehlender Ordner, Tag löschen mit Drehung');
// I-003: Tag löschen darf eine gemerkte Drehung nicht entfernen
await page.evaluate(() => { S.data.images['2025/Kroatien/IMG_0042.heic'] = { stars: {}, tags: ['Weg'], orient: 6, id: {} }; S.data.tags.push('Weg'); S.data.images['2025/Kroatien/IMG_0042.heic'].tags = ['Weg']; });
await page.click('#btnSettings'); await page.waitForSelector('#dlg[open]');
await page.click('#setTagList .it:has-text("Weg") button.danger'); // confirm wird vom Test akzeptiert
await page.waitForTimeout(200);
check(await page.evaluate(() => S.data.images['2025/Kroatien/IMG_0042.heic']?.orient === 6), 'I-003: Drehung bleibt beim Tag-Löschen erhalten');
await page.keyboard.press('Escape');
// I-002: fehlender Ordner aus der Liste: Meldung, Startseite bleibt sichtbar
await page.goto(URL_);
const goneOk = await page.evaluate(async () => {
  const opfs = await navigator.storage.getDirectory(); const gone = await opfs.getDirectoryHandle('Weg', { create: true }); await opfs.removeEntry('Weg');
  try { await openRoot(gone); return 'ok'; } catch (e) { return 'FEHLER ' + e.name + ' ' + e.message; }
});
check(goneOk === 'ok' && await page.isVisible('#start') && /cannot be reached|nicht erreichbar/.test(await page.textContent('#toast')), 'I-002: fehlender Ordner zeigt Meldung, Startseite bleibt ' + goneOk + ' / ' + await page.textContent('#toast'));
// I-001: eine unlesbare Datei darf den Ordner nicht blockieren
await page.goto(URL_); await page.evaluate(() => {
  const orig = FileSystemFileHandle.prototype.getFile;
  FileSystemFileHandle.prototype.getFile = function () { if (this.name === '20250816_120000.jpg') return Promise.reject(new DOMException('gesperrt', 'NotReadableError')); return orig.call(this); };
});
await page.click('#btnOpen'); await page.waitForSelector('#dlg[open] .persons button'); await page.click('#dlg .persons button:has-text("Nico")');
await page.waitForSelector('#grid .tile', { timeout: 20000 }).catch(() => console.log('kein Raster')); await page.waitForTimeout(500);
check((await tileNames()).length === 8 && await page.isHidden('#progress'), 'I-001: unlesbare Datei übersprungen, übrige 8 Bilder erscheinen: ' + (await tileNames()).length);
check(/übersprungen|skipped/.test(await page.textContent('#toast')), 'I-001: Hinweis zeigt Anzahl');

console.log('16) Kopieren nach … (im Hauptordner und außerhalb)');
await page.selectOption('#fPlace', 'p:Kroatien|Split'); await page.waitForTimeout(300);
const cpSrc = await tileNames(); const totalBefore = await page.evaluate(() => S.files.length);
await page.click('#main'); await page.keyboard.press('Control+a'); await page.keyboard.press('c'); await page.waitForSelector('#dlg[open] #dirList');
await page.click('#dirList .it:first-child'); // Hauptordner
await page.fill('#newDir', 'Fotobuch');
await page.click('#dlgFoot button.primary'); await page.waitForTimeout(1500);
const fb = await page.evaluate(() => __list('Fotobuch'));
check(cpSrc.length > 0 && fb.length === cpSrc.length, `${cpSrc.length} Bilder nach Fotobuch kopiert: ` + fb.join(', '));
check((await Promise.all(cpSrc.map(p => page.evaluate(x => __exists(x), p)))).every(Boolean), 'Originale sind noch da');
data = await page.evaluate(() => __readJson('pictureselector.json'));
const cp0 = cpSrc[0], cpN = 'Fotobuch/' + cp0.split('/').at(-1);
check(JSON.stringify(data.images[cpN]?.stars) === JSON.stringify(data.images[cp0]?.stars) && data.images[cpN]?.tags.includes('Split'), 'Kopie im Hauptordner hat Sterne und Tags: ' + JSON.stringify(data.images[cpN]));
check(await page.evaluate(() => S.files.length) === totalBefore + cpSrc.length, 'Kopien erscheinen im Raster');
logs = await page.evaluate(() => __list('_Protokoll'));
log = await page.evaluate(n => __readJson('_Protokoll/' + n), logs.at(-1));
const cpLog = log.changes.filter(c => c.what === 'copied');
check(cpLog.length === cpSrc.length && log.changes.every(c => c.what !== 'tagAdded' || !c.path.startsWith('Fotobuch/')), 'Protokoll: Kopien als „copied“ ohne falsche Tag-Änderungen');
// Ordner außerhalb: Dateien ohne Bewertungen, Namenskollision → _1
await page.evaluate(() => { window.__pick = window.showDirectoryPicker; window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('Extern', { create: true }); });
await page.selectOption('#fPlace', 'p:Kroatien|Split'); await page.waitForTimeout(300);
const n2 = (await tileNames()).length;
await page.click('#main'); await page.keyboard.press('Control+a'); await page.click('#sCopy'); await page.waitForSelector('#dlg[open] #copyPick');
await page.click('#copyPick'); await page.waitForSelector('#extList .it.on'); await page.screenshot({ path: 'tests/shot-copy.png' });
await page.click('#dlgFoot button.primary'); await page.waitForTimeout(1500);
const ext = await page.evaluate(async () => { const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('Extern'); const r = []; for await (const k of d.keys()) r.push(k); return r.sort(); });
check(n2 === cpSrc.length * 2 && ext.length === n2 && ext.some(x => /_1\.\w+$/.test(x)) && !ext.includes('pictureselector.json'), `${n2} Dateien nach außen kopiert, gleiche Namen mit _1, keine JSON: ` + ext.join(', '));
check(await page.evaluate(() => S.files.length) === totalBefore + cpSrc.length, 'Kopie nach außen ändert das Raster nicht');
await page.evaluate(() => { window.showDirectoryPicker = window.__pick; });

await browser.close(); server.close();
console.log(failed ? `\n${failed} FEHLER` : '\nAlle Tests bestanden');
process.exit(failed ? 1 : 0);
