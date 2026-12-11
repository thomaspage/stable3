/**
 * Claude Code's side of the automatic French for listings (uses your Claude subscription, no
 * API key). Claude Code runs it on your computer when you say you published a unit:
 *
 *   node backend/get-notified/translate-sync.js todo
 *       What needs French: { instructions, listings: [{ listingId, title, available, fields:
 *       { field: English }, english: { field: fingerprint } }], reviews } as JSON.
 *       "instructions" are the translation rules (TRANSLATE_SYSTEM_ in Code.gs).
 *
 *   node backend/get-notified/translate-sync.js save <file.json>
 *       Saves French in Contentful (published, unless you have unpublished changes). The file:
 *       { "<listingId>": { "english": { ...fingerprints from todo }, "fr": { field: French } } }
 *
 * Talks to the backend (NOTIFY_API in src/constants.ts) with NOTIFY_SELFTEST_KEY from
 * .env.local, the same key as the self-tests; the key is never printed.
 */
const fs = require('fs');
const path = require('path');
const { readEnv } = require('./render-emails');

const ROOT = path.resolve(__dirname, '..', '..');
const key = readEnv().NOTIFY_SELFTEST_KEY;
const api = (fs.readFileSync(path.join(ROOT, 'src/constants.ts'), 'utf8').match(/NOTIFY_API:\s*"([^"]+)"/) || [])[1];

async function call(body) {
  const res = await fetch(api, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(Object.assign({ action: 'translations', key }, body)),
  });
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return { ok: false, error: `Backend answered HTTP ${res.status} (not JSON): ${text.slice(0, 200)}` };
  }
}

(async () => {
  if (!key) throw new Error('NOTIFY_SELFTEST_KEY is missing in .env.local');
  if (!api) throw new Error('NOTIFY_API not found in src/constants.ts');
  const [op, file] = process.argv.slice(2);

  if (op === 'todo') {
    const r = await call({ op: 'todo' });
    if (!r.ok) throw new Error(r.error === 'unknown_action' ? 'The backend is an older version (publish the new one).' : r.error);
    console.log(JSON.stringify({ instructions: r.instructions, listings: r.listings, reviews: r.reviews }, null, 1));
    const chars = r.listings.reduce((n, l) => n + Object.values(l.fields).join('').length, 0);
    console.error(`${r.listings.length} listing(s) need French (${chars} characters of English); ${r.reviews.length} to review.`);
    return;
  }

  if (op === 'save') {
    if (!file) throw new Error('Usage: node translate-sync.js save <file.json>');
    const todo = JSON.parse(fs.readFileSync(file, 'utf8'));
    let saved = 0;
    for (const [listingId, item] of Object.entries(todo)) {
      const r = await call({ op: 'save', listingId, english: item.english || {}, fr: item.fr || {} });
      if (!r.ok) {
        console.log(`${listingId}: FAILED ${r.error}`);
        continue;
      }
      saved += r.saved.length;
      const skipped = Object.entries(r.skipped || {}).map(([f, why]) => `${f} skipped (${why})`);
      console.log(`${r.title}: ${r.saved.length ? 'saved ' + r.saved.join(', ') + (r.published ? ', published' : ', saved as a draft (you have unpublished changes)') : 'nothing saved'}` +
        (skipped.length ? '; ' + skipped.join('; ') : ''));
    }
    console.log(`${saved} field(s) saved.`);
    return;
  }

  throw new Error('Usage: node translate-sync.js todo | save <file.json>');
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
