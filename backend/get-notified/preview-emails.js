#!/usr/bin/env node
/**
 * LOCAL EMAIL PREVIEW — renders the emails from Code.gs into HTML files and
 * opens them in your browser. Nothing is sent, nothing goes online.
 *
 *   npm run preview:emails                 uses the newest listing in Contentful
 *   npm run preview:emails -- <listingId>  uses a specific listing
 *   npm run preview:emails -- --no-open    just writes the files
 *
 * Easier while `npm start` is running: /loading-devices.html → Emails shows the same emails
 * in phone, tablet and computer frames, light or dark (see src/setupProxy.js).
 *
 * Reads the Contentful keys from .env.local (same ones the website uses).
 * Output: backend/get-notified/previews/ (git-ignored).
 */
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const { loadListing, renderEmails } = require('./render-emails');

const OUT_DIR = path.join(__dirname, 'previews');
const args = process.argv.slice(2);
const listingIdArg = args.find((a) => !a.startsWith('--'));
const shouldOpen = !args.includes('--no-open');

const escapeHtml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

(async () => {
  const { listing, note } = await loadListing(listingIdArg);
  if (note) console.log(note);
  const emails = renderEmails(listing);

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const cards = emails.map((e) => {
    fs.writeFileSync(path.join(OUT_DIR, `${e.key}.html`), e.html || `<pre>${escapeHtml(e.text)}</pre>`);
    fs.writeFileSync(path.join(OUT_DIR, `${e.key}-dark.html`), e.darkHtml || `<pre>${escapeHtml(e.text)}</pre>`);
    return (
      `<section><h2>${escapeHtml(e.label)}</h2>` +
      `<p><b>From:</b> ${escapeHtml(e.name)} &nbsp; <b>Reply-to:</b> ${escapeHtml(e.replyTo)}<br>` +
      `<b>Subject:</b> ${escapeHtml(e.subject)}<br><a href="${e.key}-dark.html">Dark mode version</a></p>` +
      `<iframe src="${e.key}.html" title="${escapeHtml(e.label)}"></iframe>` +
      `<details><summary>Plain-text version</summary><pre>${escapeHtml(e.text)}</pre></details></section>`
    );
  });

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
