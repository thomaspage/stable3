#!/usr/bin/env node
/**
 * Runs automatically after `npm run build` (and so before `npm run deploy`).
 *
 * Why: the site is hosted on GitHub Pages, which only serves real files. With
 * clean URLs (stabl3.ca/listings/abc instead of stabl3.ca/#/listings/abc) a
 * deep link has no file behind it, so this script creates them:
 *
 *   build/404.html                    copy of the app: any unknown path still loads the site
 *   build/listings.html               → stabl3.ca/listings
 *   build/listings/<id>.html          → stabl3.ca/listings/<id>       (one per unit)
 *   build/listings/<id>/book.html     → stabl3.ca/listings/<id>/book
 *
 * Each unit page carries that unit's own link-preview tags (photo, address,
 * price, availability), so sharing a unit on Facebook, Messenger, WhatsApp,
 * iMessage, etc. shows a proper preview. Units added later still work through
 * 404.html; they get their own preview after the next deploy.
 *
 * Reads the Contentful keys from the environment or .env.local (same as the site).
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const BUILD = path.join(ROOT, 'build');
const SITE_URL = 'https://stabl3.ca';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function readEnv() {
  const env = { ...process.env };
  const file = path.join(ROOT, '.env.local');
  if (fs.existsSync(file)) {
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !env[m[1]]) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
  return env;
}

const escAttr = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Replaces the content of <meta property|name="key" content="…"> (adds the tag if missing). */
function setMeta(html, attr, key, value) {
  const re = new RegExp(`<meta\\s+${attr}="${key}"\\s+content="[^"]*"\\s*/?>`, 'i');
  const tag = `<meta ${attr}="${key}" content="${escAttr(value)}"/>`;
  return re.test(html) ? html.replace(re, tag) : html.replace('</head>', `${tag}</head>`);
}

// "1st", "2nd", "3rd", "4th"… (same long dates as on the site: "February 1st, 2027").
function ordinal(n) {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  return `${n}${{ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'}`;
}

function availability(dateStr) {
  const d = dateStr ? new Date(dateStr) : null;
  if (!d || isNaN(d) || d <= new Date()) return 'Available now';
  return `Available ${MONTHS[d.getUTCMonth()]} ${ordinal(d.getUTCDate())}, ${d.getUTCFullYear()}`;
}

function unitPage(template, l) {
  const url = `${SITE_URL}/listings/${l.sys.id}`;
  const title = l.title || 'STABL3 unit';
  const facts = [
    l.bedrooms ? `${l.bedrooms} bed` : '',
    l.bathrooms ? `${l.bathrooms} bath` : '',
    l.price ? `$${Math.round(l.price).toLocaleString('en-US')}/month` : '',
    l.rented ? 'Rented' : availability(l.availableDate),
  ].filter(Boolean).join(' · ');
  const description = [facts, l.shortKeyDescription].filter(Boolean).join(' — ');
  const img = l.imagesCollection?.items?.[0]?.url;
  const image = img ? `${img.startsWith('//') ? 'https:' + img : img}?w=1200&h=630&fit=fill&fm=jpg&q=80` : null;

  // Same browser-tab title as the site shows (src/hooks/usePageTitle.ts).
  let html = template.replace(/<title>[^<]*<\/title>/i, `<title>${escAttr(title)} | STABL3 Gatineau</title>`);
  html = setMeta(html, 'name', 'description', description);
  html = setMeta(html, 'property', 'og:title', title);
  html = setMeta(html, 'property', 'og:description', description);
  html = setMeta(html, 'property', 'og:url', url);
  html = setMeta(html, 'property', 'og:site_name', 'STABL3');
  html = setMeta(html, 'name', 'twitter:title', title);
  html = setMeta(html, 'name', 'twitter:description', description);
  if (image) {
    html = setMeta(html, 'property', 'og:image', image);
    html = setMeta(html, 'property', 'og:image:width', '1200');
    html = setMeta(html, 'property', 'og:image:height', '630');
    html = setMeta(html, 'name', 'twitter:image', image);
  }
  return html;
}

function write(rel, html) {
  const file = path.join(BUILD, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html);
}

(async () => {
  const indexFile = path.join(BUILD, 'index.html');
  if (!fs.existsSync(indexFile)) {
    console.error('postbuild: build/index.html not found — run the build first.');
    process.exit(1);
  }
  const template = fs.readFileSync(indexFile, 'utf8');
  write('404.html', template);
  write('listings.html', template);

  const env = readEnv();
  const space = env.REACT_APP_CONTENTFUL_SPACE_ID;
  const token = env.REACT_APP_CONTENTFUL_TOKEN;
  if (!space || !token) {
    console.warn('postbuild: no Contentful keys, so no per-unit pages (links still work through 404.html).');
    return;
  }
  const query = '{ listingCollection(limit: 500) { items { sys { id } title price bedrooms bathrooms rented availableDate shortKeyDescription imagesCollection(limit: 1) { items { url } } } } }';
  let items = [];
  try {
    const res = await fetch(
      `https://graphql.contentful.com/content/v1/spaces/${space}/environments/${env.REACT_APP_CONTENTFUL_ENVIRONMENT || 'master'}`,
      { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ query }) }
    );
    const json = await res.json();
    items = json.data?.listingCollection?.items?.filter((l) => l?.sys?.id) || [];
    if (!items.length && json.errors) console.warn('postbuild: Contentful error:', JSON.stringify(json.errors).slice(0, 300));
  } catch (err) {
    console.warn(`postbuild: could not reach Contentful (${err.message}); unit pages skipped, links still work through 404.html.`);
    return;
  }

  for (const l of items) {
    if (!/^[A-Za-z0-9_-]+$/.test(l.sys.id)) continue;
    const html = unitPage(template, l);
    write(path.join('listings', `${l.sys.id}.html`), html);
    write(path.join('listings', l.sys.id, 'book.html'), html);
  }
  console.log(`postbuild: 404.html + listings.html + ${items.length} unit pages written (with link previews).`);
})();
