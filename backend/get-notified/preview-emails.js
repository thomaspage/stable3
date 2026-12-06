#!/usr/bin/env node
/**
 * LOCAL EMAIL PREVIEW — renders the emails from Code.gs into HTML files and
 * opens them in your browser. Nothing is sent, nothing goes online.
 *
 *   npm run preview:emails                 uses the first listing in Contentful
 *   npm run preview:emails -- <listingId>  uses a specific listing
 *   npm run preview:emails -- --no-open    just writes the files
 *
 * Reads the Contentful keys from .env.local (same ones the website uses).
 * Output: backend/get-notified/previews/ (git-ignored).
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { exec } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const OUT_DIR = path.join(__dirname, 'previews');
const args = process.argv.slice(2);
const listingIdArg = args.find((a) => !a.startsWith('--'));
const shouldOpen = !args.includes('--no-open');

function readEnv() {
  const file = path.join(ROOT, '.env.local');
  if (!fs.existsSync(file)) return {};
  return Object.fromEntries(
    fs.readFileSync(file, 'utf8').split(/\r?\n/)
      .filter((l) => /^\s*[A-Z0-9_]+\s*=/.test(l))
      .map((l) => {
        const i = l.indexOf('=');
        return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, '')];
      })
  );
}

const SAMPLE_LISTING = {
  sys: { id: 'sample-listing' },
  title: 'Sample Unit — 123 Example Street, Unit #1',
  price: 1650,
  bedrooms: 2,
  bathrooms: 1,
  squareFootage: 950,
  city: 'Gatineau',
  rented: false,
  availableDate: null,
  shortKeyDescription: 'Bright corner unit, 5 appliances included',
  imagesCollection: { items: [] },
};

const LISTING_FIELDS =
  'sys { id } title price bedrooms bathrooms squareFootage city rented availableDate shortKeyDescription ' +
  'imagesCollection(limit: 1) { items { url } }';

async function loadListing(env) {
  const space = env.REACT_APP_CONTENTFUL_SPACE_ID;
  const token = env.REACT_APP_CONTENTFUL_TOKEN;
  if (!space || !token) {
    console.log('No Contentful keys in .env.local: using a sample listing.');
    return SAMPLE_LISTING;
  }
  const url = `https://graphql.contentful.com/content/v1/spaces/${space}/environments/${env.REACT_APP_CONTENTFUL_ENVIRONMENT || 'master'}`;
  const query = listingIdArg
    ? `query($id: String!) { listing(id: $id) { ${LISTING_FIELDS} } }`
    : `{ listingCollection(limit: 1, order: [sys_publishedAt_DESC]) { items { ${LISTING_FIELDS} } } }`;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ query, variables: listingIdArg ? { id: listingIdArg } : {} }),
    });
    const json = await res.json();
    const listing = listingIdArg ? json.data?.listing : json.data?.listingCollection?.items?.[0];
    if (listing) return listing;
    console.log('Listing not found in Contentful: using a sample listing.', json.errors ? JSON.stringify(json.errors).slice(0, 200) : '');
  } catch (err) {
    console.log('Could not reach Contentful (' + err.message + '): using a sample listing.');
  }
  return SAMPLE_LISTING;
}

// Minimal stand-ins for the Google services the email code uses.
function makeContext(captured) {
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const props = {
    MAILING_ADDRESS: '[Your mailing address — MAILING_ADDRESS]',
    WEB_APP_URL: 'https://script.google.com/macros/s/PREVIEW/exec',
  };
  const ctx = {
    console,
    PropertiesService: {
      getScriptProperties: () => ({
        getProperties: () => ({ ...props }),
        getProperty: (k) => props[k] ?? null,
        setProperty: (k, v) => { props[k] = v; },
      }),
    },
    MailApp: { getRemainingDailyQuota: () => 100, sendEmail: (msg) => captured.push(msg) },
    GmailApp: { sendEmail: (to, subject, body, opts) => captured.push({ to, subject, body, ...opts }) },
    Utilities: {
      getUuid: () => '00000000-0000-0000-0000-000000000000',
      formatDate: (d, _tz, pattern) =>
        pattern === 'MMMM d, yyyy'
          ? `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`
          : d.toISOString().slice(0, 10),
    },
    ScriptApp: { getService: () => ({ getUrl: () => props.WEB_APP_URL }) },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'you@example.com' }) },
  };
  return vm.createContext(ctx);
}

const escapeHtml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

(async () => {
  const listing = await loadListing(readEnv());
  // Preview it as a just-available unit, whatever its real state is.
  listing.rented = false;

  const captured = [];
  const ctx = makeContext(captured);
  vm.runInContext(fs.readFileSync(path.join(__dirname, 'Code.gs'), 'utf8'), ctx, { filename: 'Code.gs' });

  const subscriber = { Email: 'you@example.com', Token: '00000000-0000-0000-0000-000000000000' };
  const emails = [
    { file: 'alert.html', label: 'Unit available alert', send: () => ctx.sendListingEmail_(subscriber, listing) },
    { file: 'welcome.html', label: '“You’re on the list” welcome email', send: () => ctx.sendWelcomeEmail_(subscriber) },
    {
      file: 'shared.html',
      label: '“A friend shared a unit with you” email',
      send: () => ctx.sendShareEmail_('friend@example.com', subscriber.Token, listing, 'Marie Tremblay',
        'Saw this and thought of you, it is close to your work!'),
    },
  ];

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const cards = [];
  for (const e of emails) {
    const before = captured.length;
    e.send();
    const msg = captured[before];
    if (!msg) throw new Error(`${e.label}: no email was produced`);
    fs.writeFileSync(path.join(OUT_DIR, e.file), msg.htmlBody || `<pre>${escapeHtml(msg.body)}</pre>`);
    cards.push(
      `<section><h2>${escapeHtml(e.label)}</h2>` +
      `<p><b>From:</b> ${escapeHtml(msg.name || 'STABL3')} &nbsp; <b>Reply-to:</b> ${escapeHtml(msg.replyTo || '')}<br>` +
      `<b>Subject:</b> ${escapeHtml(msg.subject)}</p>` +
      `<iframe src="${e.file}" title="${escapeHtml(e.label)}"></iframe>` +
      `<details><summary>Plain-text version</summary><pre>${escapeHtml(msg.body)}</pre></details></section>`
    );
  }

  const index =
    '<!DOCTYPE html><html><head><meta charset="utf-8"><title>STABL3 email previews (local)</title><style>' +
    'body{font-family:Arial,Helvetica,sans-serif;margin:0;padding:24px;background:#e9e9e9;color:#222}' +
    'h1{margin:0 0 4px}.note{color:#555;margin:0 0 20px}.grid{display:flex;flex-wrap:wrap;gap:24px}' +
    'section{flex:1 1 460px;background:#fff;border-radius:12px;padding:16px;box-shadow:0 4px 14px rgba(0,0,0,.08)}' +
    'h2{margin:0 0 8px;font-size:18px}p{font-size:14px;line-height:1.5}' +
    'iframe{width:100%;height:900px;border:1px solid #ddd;border-radius:8px;background:#fff}' +
    'pre{white-space:pre-wrap;background:#f6f6f6;padding:12px;border-radius:8px;font-size:13px}</style></head><body>' +
    '<h1>STABL3 email previews</h1>' +
    `<p class="note">Local preview only, nothing was sent. Listing: <b>${escapeHtml(listing.title)}</b> ` +
    `(${escapeHtml(listing.sys.id)}). Generated ${escapeHtml(new Date().toLocaleString())} from backend/get-notified/Code.gs. ` +
    'The mailing address and links are placeholders until the script runs on Google.</p>' +
    `<div class="grid">${cards.join('')}</div></body></html>`;
  const indexPath = path.join(OUT_DIR, 'index.html');
  fs.writeFileSync(indexPath, index);

  console.log(`Email previews written to ${indexPath}`);
  if (shouldOpen) {
    const cmd = process.platform === 'win32' ? `start "" "${indexPath}"` : process.platform === 'darwin' ? `open "${indexPath}"` : `xdg-open "${indexPath}"`;
    exec(cmd);
  }
})().catch((err) => {
  console.error('Preview failed:', err.message);
  process.exit(1);
});
