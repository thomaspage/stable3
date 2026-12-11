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

/** A <script type="application/ld+json"> block (data for search engines; nothing visible). */
function jsonLdTag(data) {
  // "<" escaped so the JSON can never close the <script> early.
  return `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
}

/**
 * Structured data for a unit: tells search engines this page is an apartment for rent, with its
 * rent, rooms, size, area and map position (schema.org RealEstateListing + Apartment).
 */
function unitJsonLd(l, url, image, description) {
  const apartment = {
    '@type': 'Apartment',
    name: l.title,
    ...(l.bedrooms ? { numberOfBedrooms: l.bedrooms } : {}),
    ...(l.bathrooms ? { numberOfBathroomsTotal: l.bathrooms } : {}),
    ...(l.squareFootage ? { floorSize: { '@type': 'QuantitativeValue', value: l.squareFootage, unitCode: 'FTK' } } : {}),
    address: { '@type': 'PostalAddress', addressLocality: l.city || 'Gatineau', addressRegion: 'QC', addressCountry: 'CA' },
    ...(l.location?.lat != null && l.location?.lon != null
      ? { geo: { '@type': 'GeoCoordinates', latitude: l.location.lat, longitude: l.location.lon } }
      : {}),
  };
  const available = l.availableDate ? new Date(l.availableDate) : null;
  return {
    '@context': 'https://schema.org',
    '@type': 'RealEstateListing',
    name: l.title,
    url,
    description,
    ...(image ? { image } : {}),
    ...(l.sys.publishedAt ? { datePosted: l.sys.publishedAt.slice(0, 10) } : {}),
    about: apartment,
    ...(l.price
      ? {
          offers: {
            '@type': 'Offer',
            price: l.price,
            priceCurrency: 'CAD',
            priceSpecification: { '@type': 'UnitPriceSpecification', price: l.price, priceCurrency: 'CAD', unitText: 'MONTH' },
            availability: 'https://schema.org/InStock',
            ...(available && !isNaN(available) && available > new Date() ? { availabilityStarts: l.availableDate.slice(0, 10) } : {}),
            seller: { '@type': 'Organization', name: 'Gestion STABL3 Management', url: SITE_URL },
          },
        }
      : {}),
  };
}

/** Who runs the site, for the listings page (search engines show it as the business). */
const ORGANIZATION_JSON_LD = {
  '@context': 'https://schema.org',
  '@type': 'RealEstateAgent',
  name: 'Gestion STABL3 Management',
  alternateName: 'STABL3',
  url: SITE_URL,
  logo: `${SITE_URL}/email/stabl3-logo.png`,
  image: `${SITE_URL}/og-image.png`,
  areaServed: { '@type': 'City', name: 'Gatineau' },
  address: { '@type': 'PostalAddress', addressLocality: 'Gatineau', addressRegion: 'QC', addressCountry: 'CA' },
};

/** sitemap.xml: the pages search engines should know about (the listings page + units for rent). */
function sitemap(items) {
  const today = new Date().toISOString().slice(0, 10);
  const urls = [
    { loc: `${SITE_URL}/listings`, lastmod: today, priority: '1.0' },
    ...items
      .filter((l) => !l.rented)
      .map((l) => ({ loc: `${SITE_URL}/listings/${l.sys.id}`, lastmod: (l.sys.publishedAt || today).slice(0, 10), priority: '0.8' })),
  ];
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls.map((u) => `  <url><loc>${u.loc}</loc><lastmod>${u.lastmod}</lastmod><priority>${u.priority}</priority></url>`).join('\n') +
    '\n</urlset>\n'
  );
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
  // First photo that exists (a link to an unpublished photo comes back empty).
  const img = l.imagesCollection?.items?.find(Boolean)?.url;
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
  // Search engines: which page is the original (no duplicates), and the unit's details.
  html = html.replace('</head>', `<link rel="canonical" href="${escAttr(url)}"/></head>`);
  if (!l.rented) html = html.replace('</head>', `${jsonLdTag(unitJsonLd(l, url, image, description))}</head>`);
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
  write(
    'listings.html',
    template
      .replace('</head>', `<link rel="canonical" href="${SITE_URL}/listings"/></head>`)
      .replace('</head>', `${jsonLdTag(ORGANIZATION_JSON_LD)}</head>`)
  );

  const env = readEnv();
  const space = env.REACT_APP_CONTENTFUL_SPACE_ID;
  const token = env.REACT_APP_CONTENTFUL_TOKEN;
  if (!space || !token) {
    console.warn('postbuild: no Contentful keys, so no per-unit pages (links still work through 404.html).');
    return;
  }
  const query =
    '{ listingCollection(limit: 500) { items { sys { id publishedAt } title price bedrooms bathrooms squareFootage city ' +
    'location { lat lon } rented availableDate shortKeyDescription imagesCollection(limit: 10) { items { url } } } } }';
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

  items = items.filter((l) => /^[A-Za-z0-9_-]+$/.test(l.sys.id));
  for (const l of items) {
    const html = unitPage(template, l);
    write(path.join('listings', `${l.sys.id}.html`), html);
    write(path.join('listings', l.sys.id, 'book.html'), html);
  }
  write('sitemap.xml', sitemap(items));
  console.log(
    `postbuild: 404.html + listings.html + ${items.length} unit pages written (with link previews), ` +
      `sitemap.xml with ${items.filter((l) => !l.rented).length + 1} pages.`
  );
})();
