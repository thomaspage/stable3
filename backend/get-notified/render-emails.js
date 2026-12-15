/**
 * Builds the Get Notified emails from Code.gs on this computer, without sending anything.
 * Used by `npm run preview:emails` (writes files) and by the dev server's email previews
 * (src/setupProxy.js, shown in /preview.html → Emails). Code.gs is read fresh on
 * every call, so an edit shows up on the next refresh.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..', '..');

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

// The same fields as Code.gs's LISTING_QUERY, so the previews show what the real emails do
// (the French short description, the first photo that exists).
const LISTING_FIELDS =
  'sys { id } title: title(locale: "en") price bedrooms bathrooms squareFootage city rented availableDate ' +
  'shortKeyDescription(locale: "en") shortKeyDescriptionFr: shortKeyDescription(locale: "fr") ' +
  'location { lat lon } imagesCollection(limit: 10) { items { url } }';

/** A listing from Contentful (the given one, or the newest), or a sample if that fails. */
async function loadListing(listingId) {
  const env = readEnv();
  const space = env.REACT_APP_CONTENTFUL_SPACE_ID;
  const token = env.REACT_APP_CONTENTFUL_TOKEN;
  if (!space || !token) return { listing: SAMPLE_LISTING, note: 'No Contentful keys in .env.local: sample listing.' };
  const url = `https://graphql.contentful.com/content/v1/spaces/${space}/environments/${env.REACT_APP_CONTENTFUL_ENVIRONMENT || 'master'}`;
  const query = listingId
    ? `query($id: String!) { listing(id: $id) { ${LISTING_FIELDS} } }`
    : `{ listingCollection(limit: 1, order: [sys_publishedAt_DESC]) { items { ${LISTING_FIELDS} } } }`;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ query, variables: listingId ? { id: listingId } : {} }),
    });
    const json = await res.json();
    const listing = listingId ? json.data?.listing : json.data?.listingCollection?.items?.[0];
    if (listing) return { listing, note: '' };
    return { listing: SAMPLE_LISTING, note: 'Listing not found in Contentful: sample listing.' };
  } catch (err) {
    return { listing: SAMPLE_LISTING, note: `Could not reach Contentful (${err.message}): sample listing.` };
  }
}

// Minimal stand-ins for the Google services the email code uses.
function makeContext(captured) {
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const props = {
    MAILING_ADDRESS: '[Your mailing address — MAILING_ADDRESS]',
    WEB_APP_URL: 'https://script.google.com/macros/s/PREVIEW/exec',
    // Previewed as sent through Resend (the normal route): nothing goes out, the request is
    // caught by the UrlFetchApp stand-in below.
    RESEND_API_KEY: 'preview',
    RESEND_FROM: 'rentals@stabl3.ca',
    REPLY_TO: 'rentals@stabl3.ca',
  };
  return vm.createContext({
    // The preview has no spreadsheet, so the Email Log can't be written: not worth a warning.
    console: { ...console, warn: (...a) => { if (!/Email Log not written/.test(String(a[0]))) console.warn(...a); } },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperties: () => ({ ...props }),
        getProperty: (k) => props[k] ?? null,
        setProperty: (k, v) => { props[k] = v; },
      }),
    },
    MailApp: { getRemainingDailyQuota: () => 100, sendEmail: (msg) => captured.push(msg) },
    // Catches the Resend request instead of sending it.
    UrlFetchApp: {
      fetch: (url, o) => {
        const p = JSON.parse((o && o.payload) || '{}');
        if (/\/emails$/.test(url)) {
          captured.push({
            to: (p.to || [])[0], subject: p.subject, htmlBody: p.html, body: p.text, replyTo: p.reply_to,
            name: String(p.from || '').replace(/^"?([^"<]*)"?\s*<.*$/, '$1').trim(), headers: p.headers,
          });
        }
        return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ id: 'preview' }) };
      },
    },
    GmailApp: { sendEmail: (to, subject, body, opts) => captured.push({ to, subject, body, ...opts }) },
    Utilities: {
      sleep() {},
      getUuid: () => '00000000-0000-0000-0000-000000000000',
      formatDate: (d, _tz, pattern) =>
        pattern === 'MMMM d, yyyy'
          ? `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`
          : d.toISOString().slice(0, 10),
    },
    ScriptApp: { getService: () => ({ getUrl: () => props.WEB_APP_URL }) },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'you@example.com' }) },
  });
}

/**
 * A made-up visit request, shaped like the website sends it. lang 'fr': sent from the French
 * website (the website sends the answers in English and in French; both emails use the French ones).
 */
function sampleVisit(listing, lang) {
  return {
    id: 'preview', listingId: listing.sys.id, listingTitle: listing.title, email: 'applicant@example.com', phone: '819-555-0123', name: 'Alex Martin',
    moveIn: '2027-02-01', moveInText: 'Monday, February 1, 2027', language: lang === 'fr' ? 'fr' : 'en', test: false,
    visitorFields: lang === 'fr' ? {
      'Logement': listing.title,
      'Emplacement': 'https://maps.google.com/?q=45.50,-75.64',
      'Courriel': 'applicant@example.com',
      'Téléphone': '819-555-0123',
      "Date d'emménagement souhaitée": 'lundi 1er février 2027',
      'Raison du déménagement': 'Plus proche du travail',
      "Nombre d'occupants": '2',
      'Occupants': '\n  - Moi-même : 1\n  - Conjoint(e) : 1',
      'Signataires du bail': '\n  1. Locataire : Alex Martin\n     Emploi : Emploi à temps plein\n     Revenu annuel : 55 000 $ – 64 999 $',
      'Animaux': 'Aucun',
      'Fumeurs?': 'Non',
      'Disponibilités et précisions': 'En semaine sur mon heure de dîner (midi à 13 h), c\'est l\'idéal.',
      'Envoyée le': '9 déc. 2026, 21 h 30',
    } : null,
    fields: {
      'Listing': listing.title,
      'Location': 'https://maps.google.com/?q=45.50,-75.64',
      'Applicant Email': 'applicant@example.com',
      'Applicant Phone': '819-555-0123',
      'Requested Move-In': 'Monday, February 1, 2027',
      'Reason for the Move': 'Closer to work',
      'Total Occupants': '2',
      'Occupants': '\n  - Myself: 1\n  - Spouse/Partner: 1',
      'Lease Holders': '\n  1. Tenant: Alex Martin\n     Occupation: Employed full-time\n     Yearly income: $55,000 – $64,999',
      'Animals': 'None',
      'Any Smokers?': 'No',
      'Availability & Notes': 'Weekdays on my lunch break (12 to 1 p.m.) work best.',
      'Submitted At': 'Dec 9, 2026, 9:30 p.m.',
    },
  };
}

/**
 * Every email, as { key, label, name, replyTo, subject, preheader, html, darkHtml, text }.
 * darkHtml is Code.gs's darkPreview_: roughly how a mail app in dark mode shows it.
 */
function renderEmails(listing) {
  listing = { ...listing, rented: false }; // preview it as a just-available unit
  const captured = [];
  const ctx = makeContext(captured);
  vm.runInContext(fs.readFileSync(path.join(__dirname, 'Code.gs'), 'utf8'), ctx, { filename: 'Code.gs' });

  const subscriber = { Email: 'you@example.com', Token: '00000000-0000-0000-0000-000000000000', Language: 'en' };
  const subscriberFr = { ...subscriber, Language: 'fr' };
  const emails = [
    { key: 'alert', label: 'Unit available', send: () => ctx.sendListingEmail_(subscriber, listing) },
    {
      key: 'shared',
      label: 'Shared by a friend',
      send: () => ctx.sendShareEmail_('friend@example.com', subscriber.Token, listing, 'Marie Tremblay',
        'Saw this and thought of you, it is close to your work!'),
    },
    { key: 'welcome', label: 'Welcome (first sign-up)', send: () => ctx.sendWelcomeEmail_(subscriber) },
    { key: 'visit', label: 'Visit request (to you)', send: () => ctx.sendVisitOwnerEmail_(sampleVisit(listing)) },
    {
      key: 'visit-confirm',
      label: 'Visit confirmation (to applicant)',
      send: () => ctx.sendVisitConfirmation_(sampleVisit(listing)),
    },
    // French: for people who use the website in French (their sign-up, share or visit request).
    { key: 'alert-fr', label: 'FR · Unit available', send: () => ctx.sendListingEmail_(subscriberFr, listing) },
    {
      key: 'shared-fr',
      label: 'FR · Shared by a friend',
      send: () => ctx.sendShareEmail_('friend@example.com', subscriber.Token, listing, 'Marie Tremblay',
        "J'ai vu ça et j'ai pensé à toi, c'est proche de ta job!", { lang: 'fr' }),
    },
    { key: 'welcome-fr', label: 'FR · Welcome (first sign-up)', send: () => ctx.sendWelcomeEmail_(subscriberFr) },
    {
      key: 'visit-fr',
      label: 'FR · Visit request (to you)',
      send: () => ctx.sendVisitOwnerEmail_(sampleVisit(listing, 'fr')),
    },
    {
      key: 'visit-confirm-fr',
      label: 'FR · Visit confirmation (to applicant)',
      send: () => ctx.sendVisitConfirmation_(sampleVisit(listing, 'fr')),
    },
  ];
  return emails.map((e) => {
    const before = captured.length;
    e.send();
    const msg = captured[before];
    if (!msg) throw new Error(`${e.label}: no email was produced`);
    const html = msg.htmlBody || '';
    // The grey preview line the inbox shows after the subject (a hidden div at the top).
    const hidden = html.match(/<div style="display:none;max-height:0[^>]*>([^<]*?)(?:&#847;|<)/);
    const preheader = hidden
      ? hidden[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim()
      : '';
    return {
      key: e.key,
      label: e.label,
      name: msg.name || 'STABL3',
      replyTo: msg.replyTo || '',
      subject: msg.subject,
      preheader,
      html,
      darkHtml: html && typeof ctx.darkPreview_ === 'function' ? ctx.darkPreview_(html) : html,
      text: msg.body || '',
    };
  });
}

module.exports = { loadListing, renderEmails, readEnv };
