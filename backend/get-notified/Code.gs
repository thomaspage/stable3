/**
 * STABL3 — "Get Notified" backend (Google Apps Script, bound to a Google Sheet)
 *
 * What it does
 *   1. Website sign-ups  → POST {action:"subscribe", email, ...}  → "Subscribers" tab
 *   2. Contentful webhook → POST ?action=contentful&key=…          → "Listings" tab
 *      When a listing is published as NOT rented, and it is new or was rented
 *      before, every active subscriber is queued in the "Outbox" tab.
 *   3. processOutbox() runs every 10 minutes (time trigger), sends the queued
 *      emails through the owner's Gmail, within the daily sending quota.
 *      Anything over quota is simply sent on a later run.
 *   4. Every email has an unsubscribe link → GET ?action=unsubscribe&token=…
 *
 * Setup: see README.md next to this file.
 *
 * Script Properties (Project Settings → Script Properties)
 *   CONTENTFUL_SPACE_ID   required  same value as REACT_APP_CONTENTFUL_SPACE_ID
 *   CONTENTFUL_TOKEN      required  same value as REACT_APP_CONTENTFUL_TOKEN (Delivery API)
 *   MAILING_ADDRESS       required  postal address shown in every email (Canada's anti-spam law, CASL)
 *   WEB_APP_URL           required  the deployed web app URL (ends in /exec)
 *   WEBHOOK_KEY           auto      created by setup(); keeps strangers from faking webhooks
 *   SPREADSHEET_ID        optional  the Sheet's ID; needed only if the script is not bound to the Sheet
 *   SITE_URL              optional  default https://stabl3.ca
 *   SENDER_NAME           optional  default STABL3
 *   REPLY_TO              optional  default stabl3.rental@gmail.com
 *   CONTENTFUL_ENVIRONMENT optional default master
 *   CONTENTFUL_CONTENT_TYPE optional default listing
 *   SEND_WELCOME_EMAIL    optional  "false" to skip the "you're on the list" email
 */

// Keep in sync with CONSENT_TEXT in src/components/GetNotified/GetNotified.tsx
var CONSENT_TEXT =
  'I agree to receive emails from STABL3 when a unit becomes available. I can unsubscribe at any time.';

var SUBSCRIBERS = {
  name: 'Subscribers',
  headers: ['Email', 'Status', 'Subscribed At', 'Source', 'Language', 'Consent', 'Unsubscribed At', 'Token'],
};
var LISTINGS = {
  name: 'Listings',
  headers: ['Listing ID', 'Title', 'Rented', 'Last Updated', 'Last Announced'],
};
var OUTBOX = {
  name: 'Outbox',
  headers: ['Queued At', 'Email', 'Listing ID', 'Listing Title', 'Result', 'Processed At'],
};

var EMAIL_RE = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]+$/;
var TOKEN_RE = /^[0-9a-f-]{36}$/i;

// ─────────────────────────────────────────────────────────────────────────────
// Web app entry points
// ─────────────────────────────────────────────────────────────────────────────

function doPost(e) {
  var action = (e && e.parameter && e.parameter.action) || '';
  try {
    if (action === 'contentful') return json_(handleContentfulWebhook_(e));
    var body = parseBody_(e);
    if (body && body.action === 'subscribe') return json_(handleSubscribe_(body));
    return json_({ ok: false, error: 'unknown_action' });
  } catch (err) {
    console.error((err && err.stack) || err);
    return json_({ ok: false, error: 'server_error' });
  }
}

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.action === 'unsubscribe') return unsubscribePage_(String(p.token || ''));
  return ContentService.createTextOutput('STABL3 notifications service is running.');
}

// ─────────────────────────────────────────────────────────────────────────────
// Sign-ups
// ─────────────────────────────────────────────────────────────────────────────

function handleSubscribe_(body) {
  if (body.website) return { ok: true }; // honeypot filled → bot; pretend success

  var email = String(body.email || '').trim().toLowerCase();
  if (email.length > 254 || !EMAIL_RE.test(email)) return { ok: false, error: 'invalid_email' };
  if (body.consent !== true) return { ok: false, error: 'consent_required' };

  var source = String(body.source || 'website').replace(/[^a-z0-9-]/gi, '').slice(0, 40) || 'website';
  var language = body.language === 'fr' ? 'fr' : 'en';

  // Ignore rapid repeat submissions of the same address.
  var cache = CacheService.getScriptCache();
  if (cache.get('sub:' + email)) return { ok: true };

  var welcome = null;
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var t = readTable_(SUBSCRIBERS);
    var existing = t.rows.filter(function (r) {
      return String(r['Email']).toLowerCase() === email;
    })[0];
    var now = new Date();

    if (existing && existing['Status'] === 'subscribed') {
      // Already on the list: nothing to do.
    } else if (existing) {
      // Re-subscribing after an unsubscribe.
      var token = TOKEN_RE.test(String(existing['Token'])) ? existing['Token'] : Utilities.getUuid();
      updateRow_(t, existing, {
        'Status': 'subscribed',
        'Subscribed At': now,
        'Source': source,
        'Language': language,
        'Consent': CONSENT_TEXT,
        'Unsubscribed At': '',
        'Token': token,
      });
      welcome = { Email: email, Token: token };
    } else {
      var newToken = Utilities.getUuid();
      appendRows_(t, [{
        'Email': email,
        'Status': 'subscribed',
        'Subscribed At': now,
        'Source': source,
        'Language': language,
        'Consent': CONSENT_TEXT,
        'Token': newToken,
      }]);
      welcome = { Email: email, Token: newToken };
    }
  } finally {
    lock.releaseLock();
  }

  cache.put('sub:' + email, '1', 600);

  if (welcome && cfg_().sendWelcome) {
    try {
      if (MailApp.getRemainingDailyQuota() > 1) sendWelcomeEmail_(welcome);
    } catch (err) {
      console.error('Welcome email failed for ' + email + ': ' + err);
    }
  }
  return { ok: true };
}

// ─────────────────────────────────────────────────────────────────────────────
// Unsubscribe (two steps, so email link-scanners can't unsubscribe people)
// ─────────────────────────────────────────────────────────────────────────────

function unsubscribePage_(token) {
  var c = cfg_();
  var valid = TOKEN_RE.test(token);
  var html =
    '<!DOCTYPE html><html><head><base target="_top"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<style>body{font-family:Arial,Helvetica,sans-serif;background:#f4f4f4;margin:0;padding:40px 16px;color:#222}' +
    '.card{max-width:460px;margin:0 auto;background:#fff;border-radius:16px;border-top:6px solid #d4842f;padding:32px;text-align:center;box-shadow:0 10px 30px rgba(0,0,0,.12)}' +
    'button{background:#d4842f;color:#fff;border:0;border-radius:999px;padding:12px 28px;font-size:16px;font-weight:bold;cursor:pointer}' +
    'button[disabled]{opacity:.6}a{color:#d4842f}</style></head><body><div class="card" id="card">' +
    (valid
      ? '<h2>Unsubscribe from STABL3 availability alerts?</h2>' +
        '<p>You will no longer receive emails when a unit becomes available.</p>' +
        '<button id="btn" onclick="go()">Unsubscribe</button>'
      : '<h2>This unsubscribe link is not valid.</h2><p>Please email us at <a href="mailto:' +
        esc_(c.replyTo) + '">' + esc_(c.replyTo) + '</a> and we will remove you right away.</p>') +
    '<p style="margin-top:24px"><a href="' + esc_(c.siteUrl) + '/listings">Back to stabl3.ca</a></p>' +
    '</div>' +
    // The script embeds the token, so only include it once the token is known to be safe.
    (valid
      ? '<script>' +
        'function go(){var b=document.getElementById("btn");b.disabled=true;b.textContent="Unsubscribing…";' +
        'google.script.run.withSuccessHandler(function(ok){document.getElementById("card").innerHTML=ok?' +
        '"<h2>You have been unsubscribed.</h2><p>You will no longer receive availability alerts from STABL3.</p>":' +
        '"<h2>We could not find that subscription.</h2><p>You may already be unsubscribed.</p>";})' +
        '.withFailureHandler(function(){b.disabled=false;b.textContent="Try again";})' +
        '.confirmUnsubscribe(' + JSON.stringify(token) + ');}' +
        '</script>'
      : '') +
    '</body></html>';
  return HtmlService.createHtmlOutput(html)
    .setTitle('STABL3 — Unsubscribe')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** Called from the unsubscribe page's button (google.script.run). */
function confirmUnsubscribe(token) {
  token = String(token || '');
  if (!TOKEN_RE.test(token)) return false;
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var t = readTable_(SUBSCRIBERS);
    var row = t.rows.filter(function (r) { return String(r['Token']) === token; })[0];
    if (!row) return false;
    if (row['Status'] !== 'unsubscribed') {
      updateRow_(t, row, { 'Status': 'unsubscribed', 'Unsubscribed At': new Date() });
    }
    return true;
  } finally {
    lock.releaseLock();
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Contentful webhook → detect newly available units → queue emails
// ─────────────────────────────────────────────────────────────────────────────

function handleContentfulWebhook_(e) {
  var c = cfg_();
  if (!c.webhookKey || e.parameter.key !== c.webhookKey) return { ok: false, error: 'unauthorized' };

  var payload = parseBody_(e);
  var sys = payload && payload.sys;
  // Published entries arrive as type "Entry"; unpublish/delete as "DeletedEntry".
  if (!sys || sys.type !== 'Entry') return { ok: true, ignored: 'not_a_published_entry' };
  var contentType = sys.contentType && sys.contentType.sys && sys.contentType.sys.id;
  if (contentType !== c.contentTypeId) return { ok: true, ignored: 'other_content_type' };

  var fields = payload.fields || {};
  var rented = firstLocaleValue_(fields.rented) === true;
  var title = String(firstLocaleValue_(fields.title) || sys.id);
  return recordListingState_(sys.id, title, rented, true);
}

/**
 * Saves a listing's rented state. When allowAnnounce is true and the listing
 * just became available (new, or previously rented), queues an email to every
 * active subscriber. Safe to call repeatedly with the same data.
 */
function recordListingState_(id, title, rented, allowAnnounce) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var t = readTable_(LISTINGS);
    var row = t.rows.filter(function (r) { return String(r['Listing ID']) === id; })[0];
    var wasRented = row ? row['Rented'] === true : null;
    var now = new Date();
    var announce = allowAnnounce && !rented && (row === undefined || wasRented === true);

    var values = { 'Listing ID': id, 'Title': safeCell_(title), 'Rented': rented, 'Last Updated': now };
    if (announce) values['Last Announced'] = now;
    if (row) updateRow_(t, row, values);
    else appendRows_(t, [values]);

    var queued = announce ? queueAnnouncement_(id, title) : 0;
    return { ok: true, announced: announce, queued: queued };
  } finally {
    lock.releaseLock();
  }
}

function queueAnnouncement_(listingId, title) {
  var subs = readTable_(SUBSCRIBERS).rows.filter(function (r) { return r['Status'] === 'subscribed'; });
  var outbox = readTable_(OUTBOX);
  var pending = {};
  outbox.rows.forEach(function (r) {
    if (!r['Result']) pending[String(r['Email']).toLowerCase() + '|' + r['Listing ID']] = true;
  });
  var now = new Date();
  var rows = subs
    .filter(function (s) { return !pending[String(s['Email']).toLowerCase() + '|' + listingId]; })
    .map(function (s) {
      return { 'Queued At': now, 'Email': s['Email'], 'Listing ID': listingId, 'Listing Title': safeCell_(title) };
    });
  appendRows_(outbox, rows);
  return rows.length;
}

// ─────────────────────────────────────────────────────────────────────────────
// Sending (time-triggered every 10 minutes by setup())
// ─────────────────────────────────────────────────────────────────────────────

function processOutbox() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return; // another run is busy
  try {
    var outbox = readTable_(OUTBOX);
    var pending = outbox.rows.filter(function (r) { return !r['Result']; });
    if (!pending.length) return;

    var subsByEmail = {};
    readTable_(SUBSCRIBERS).rows.forEach(function (r) { subsByEmail[String(r['Email']).toLowerCase()] = r; });

    var listings = {}; // listing id → data from Contentful (null if not found)
    var quota = MailApp.getRemainingDailyQuota();

    for (var i = 0; i < pending.length; i++) {
      if (quota < 1) break; // over today's Gmail quota: the rest go out on a later run
      var item = pending[i];
      var sub = subsByEmail[String(item['Email']).toLowerCase()];
      var id = String(item['Listing ID']);
      var result;

      if (!sub || sub['Status'] !== 'subscribed') {
        result = 'skipped: unsubscribed';
      } else {
        // Network/API errors throw out of the loop on purpose: this run stops
        // and the remaining rows are retried on the next run.
        if (!(id in listings)) listings[id] = fetchListing_(id);
        var listing = listings[id];
        if (!listing) {
          result = 'skipped: listing not found / unpublished';
        } else if (listing.rented) {
          result = 'skipped: rented again before sending';
        } else {
          try {
            sendListingEmail_(sub, listing);
            quota--;
            result = 'sent';
          } catch (err) {
            result = 'error: ' + String((err && err.message) || err).slice(0, 200);
          }
        }
      }
      updateRow_(outbox, item, { 'Result': result, 'Processed At': new Date() });
    }
  } finally {
    lock.releaseLock();
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Contentful (Delivery API, GraphQL — same API the website uses)
// ─────────────────────────────────────────────────────────────────────────────

var LISTING_QUERY =
  'query($id: String!) { listing(id: $id) { sys { id } title price bedrooms bathrooms squareFootage city rented ' +
  'availableDate shortKeyDescription imagesCollection(limit: 1) { items { url } } } }';

var ALL_LISTINGS_QUERY = '{ listingCollection(limit: 500) { items { sys { id } title rented } } }';

function contentfulQuery_(query, variables) {
  var c = cfg_();
  if (!c.spaceId || !c.cdaToken) {
    throw new Error('Set CONTENTFUL_SPACE_ID and CONTENTFUL_TOKEN in Project Settings → Script Properties.');
  }
  var res = UrlFetchApp.fetch(
    'https://graphql.contentful.com/content/v1/spaces/' + c.spaceId + '/environments/' + c.environment,
    {
      method: 'post',
      contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + c.cdaToken },
      payload: JSON.stringify({ query: query, variables: variables || {} }),
      muteHttpExceptions: true,
    }
  );
  if (res.getResponseCode() !== 200) {
    throw new Error('Contentful ' + res.getResponseCode() + ': ' + res.getContentText().slice(0, 300));
  }
  return JSON.parse(res.getContentText()).data || {};
}

function fetchListing_(id) {
  return contentfulQuery_(LISTING_QUERY, { id: id }).listing || null;
}

/** Records every current listing's state WITHOUT emailing anyone (used by setup). */
function seedListings_() {
  var items = (contentfulQuery_(ALL_LISTINGS_QUERY).listingCollection || {}).items || [];
  items.forEach(function (l) {
    if (l && l.sys) recordListingState_(l.sys.id, l.title || l.sys.id, l.rented === true, false);
  });
  return items.length;
}

// ─────────────────────────────────────────────────────────────────────────────
// Emails
// ─────────────────────────────────────────────────────────────────────────────

var BRAND_COLOR_ = '#d4842f';
var FONT_ = 'Arial,Helvetica,sans-serif';

/**
 * "Unit available" alert. Units are often announced ahead of their move-in date, so the
 * subject and title say the month ("Available in March 2027") unless it is available now.
 * Built with tables + align="center" so it stays centered in Gmail, Outlook and phones.
 */
function sendListingEmail_(sub, listing) {
  var c = cfg_();
  var url = c.siteUrl + '/listings/' + listing.sys.id;
  var img = listing.imagesCollection && listing.imagesCollection.items && listing.imagesCollection.items[0];
  var imgUrl = img && img.url ? (img.url.indexOf('//') === 0 ? 'https:' + img.url : img.url) + '?w=1200&fm=jpg&q=80' : '';

  var facts = [
    listing.bedrooms ? listing.bedrooms + ' bed' : '',
    listing.bathrooms ? listing.bathrooms + ' bath' : '',
    listing.squareFootage ? listing.squareFootage + ' sqft' : '',
    listing.city || '',
  ].filter(Boolean).join(' · ');
  var price = listing.price ? formatPrice_(listing.price) + ' / month' : '';
  var when = availability_(listing.availableDate);
  var title = listing.title || 'A STABL3 unit';

  var subject = (when.now ? 'A New Unit is Available Now: ' : 'A New Unit is Available in ' + when.month + ': ') + title;
  var heading = when.now ? 'A new unit is available now!' : 'A new unit is available in ' + when.month + '!';
  var intro = when.now
    ? 'It is ready to move in. Book a visit soon, good units go fast.'
    : 'Move-in date: ' + when.date + '. Book a visit now to secure it before anyone else.';

  var rows =
    // Title
    '<tr><td align="center" style="padding:28px 24px 0;font-family:' + FONT_ + '">' +
    '<p style="margin:0 0 8px;font-size:13px;font-weight:bold;letter-spacing:3px;color:' + BRAND_COLOR_ + '">STABL3</p>' +
    '<h1 style="margin:0;font-size:26px;line-height:1.25;color:#222">' + esc_(heading) + '</h1>' +
    '<p style="margin:10px 0 0;font-size:15px;line-height:1.5;color:#555">' + esc_(intro) + '</p>' +
    '</td></tr>' +
    // Photo (centered)
    (imgUrl
      ? '<tr><td align="center" style="padding:22px 24px 0">' +
        '<a href="' + esc_(url) + '" style="display:block"><img src="' + esc_(imgUrl) + '" alt="' + esc_(title) +
        '" width="552" style="display:block;margin:0 auto;width:100%;max-width:552px;height:auto;border:0;border-radius:12px"></a>' +
        '</td></tr>'
      : '') +
    // Unit details + main buttons
    '<tr><td align="center" style="padding:22px 24px 8px;font-family:' + FONT_ + '">' +
    '<p style="margin:0 0 6px;color:' + BRAND_COLOR_ + ';font-weight:bold;font-size:13px;text-transform:uppercase;letter-spacing:.5px">' +
    esc_(when.label) + '</p>' +
    '<h2 style="margin:0 0 8px;font-size:22px;line-height:1.3;color:#222">' + esc_(title) + '</h2>' +
    (listing.shortKeyDescription
      ? '<p style="margin:0 0 8px;font-style:italic;color:#555">' + esc_(listing.shortKeyDescription) + '</p>'
      : '') +
    (facts ? '<p style="margin:0 0 4px;color:#333">' + esc_(facts) + '</p>' : '') +
    (price ? '<p style="margin:0 0 18px;color:#333;font-weight:bold;font-size:16px">' + esc_(price) + '</p>' : '') +
    button_(url, 'View listing') + ' &nbsp; ' + button_(url + '/book', 'Book a visit', true) +
    '</td></tr>' +
    // Share with friends / family
    shareRow_(url, title, when);

  var text = [heading, intro, '', title]
    .concat([listing.shortKeyDescription, facts, price, when.label].filter(Boolean))
    .concat(['', 'View listing: ' + url, 'Book a visit: ' + url + '/book', '',
      'Know someone looking for a place? Share this unit with them: ' + url])
    .join('\n');

  MailApp.sendEmail({
    to: sub['Email'],
    subject: subject,
    htmlBody: layout_(rows, sub),
    body: text + footerText_(sub),
    name: c.senderName,
    replyTo: c.replyTo,
  });
}

/** "Know someone looking?" block: one-tap share links (emails can't run a share pop-up). */
function shareRow_(url, title, when) {
  var message = 'Check out this unit for rent: ' + title + (when.now ? ' (available now)' : ' (available ' + when.month + ')');
  var enc = encodeURIComponent;
  var links = [
    ['Facebook', 'https://www.facebook.com/sharer/sharer.php?u=' + enc(url), '#1877f2', '#ffffff'],
    ['WhatsApp', 'https://wa.me/?text=' + enc(message + ' ' + url), '#25d366', '#ffffff'],
    ['Text message', 'sms:?&body=' + enc(message + ' ' + url), '#f1f1f1', '#222222'],
    ['Email', 'mailto:?subject=' + enc(title) + '&body=' + enc(message + '\n\n' + url), '#f1f1f1', '#222222'],
    ['X', 'https://twitter.com/intent/tweet?text=' + enc(message) + '&url=' + enc(url), '#000000', '#ffffff'],
  ];
  return (
    '<tr><td align="center" style="padding:14px 24px 28px;font-family:' + FONT_ + '">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>' +
    '<td align="center" style="border-top:1px solid #eeeeee;padding-top:20px;font-family:' + FONT_ + '">' +
    '<p style="margin:0 0 4px;font-size:16px;font-weight:bold;color:#222">Know someone looking for a place?</p>' +
    '<p style="margin:0 0 12px;font-size:14px;color:#555">Share this unit with a friend or family member:</p>' +
    links.map(function (l) {
      return '<a href="' + esc_(l[1]) + '" style="display:inline-block;margin:4px 3px;padding:8px 16px;border-radius:999px;' +
        'background:' + l[2] + ';color:' + l[3] + ';font-size:13px;font-weight:bold;text-decoration:none">' + esc_(l[0]) + '</a>';
    }).join('') +
    '<p style="margin:12px 0 0;font-size:13px"><a href="' + esc_(url + '?share=1') + '" style="color:' + BRAND_COLOR_ +
    ';font-weight:bold">More ways to share (Messenger, Instagram, copy link…)</a></p>' +
    '</td></tr></table>' +
    '</td></tr>'
  );
}

function sendWelcomeEmail_(sub) {
  var c = cfg_();
  var rows =
    '<tr><td align="center" style="padding:32px 24px;font-family:' + FONT_ + '">' +
    '<p style="margin:0 0 8px;font-size:13px;font-weight:bold;letter-spacing:3px;color:' + BRAND_COLOR_ + '">STABL3</p>' +
    '<h1 style="margin:0 0 12px;font-size:26px;color:#222">You\'re on the list!</h1>' +
    '<p style="margin:0 0 22px;color:#333;font-size:15px;line-height:1.5">Thanks for signing up. We\'ll email you as soon as a ' +
    'STABL3 unit becomes available, so you can be among the first to book a visit.</p>' +
    button_(c.siteUrl + '/listings', 'Browse our listings') +
    '</td></tr>';
  MailApp.sendEmail({
    to: sub['Email'],
    subject: "You're on the STABL3 availability list",
    htmlBody: layout_(rows, sub),
    body: "You're on the list!\n\nThanks for signing up. We'll email you as soon as a STABL3 unit becomes " +
      'available.\n\nBrowse our listings: ' + c.siteUrl + '/listings' + footerText_(sub),
    name: c.senderName,
    replyTo: c.replyTo,
  });
}

/** Wraps table rows (<tr>…</tr>) in the centered white card + footer. */
function layout_(rows, sub) {
  var c = cfg_();
  return (
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f4f4f4">' +
    '<tr><td align="center" style="padding:24px 12px">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" align="center" ' +
    'style="max-width:600px;background:#ffffff;border-radius:16px;border-top:6px solid ' + BRAND_COLOR_ + ';text-align:center">' +
    rows +
    '</table>' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" align="center" style="max-width:600px">' +
    '<tr><td align="center" style="padding:16px 12px 0;font-family:' + FONT_ + ';font-size:12px;line-height:1.5;color:#777">' +
    'You are receiving this email because you signed up for availability alerts on ' +
    '<a href="' + esc_(c.siteUrl) + '" style="color:#777">' + esc_(c.siteUrl.replace(/^https?:\/\//, '')) + '</a>.<br>' +
    '<a href="' + esc_(unsubscribeUrl_(sub['Token'])) + '" style="color:#777">Unsubscribe</a><br><br>' +
    esc_(c.senderName) + (c.mailingAddress ? ' · ' + esc_(c.mailingAddress) : '') + ' · ' +
    '<a href="mailto:' + esc_(c.replyTo) + '" style="color:#777">' + esc_(c.replyTo) + '</a>' +
    '</td></tr></table>' +
    '</td></tr></table>'
  );
}

function footerText_(sub) {
  var c = cfg_();
  return '\n\n--\nYou are receiving this email because you signed up for availability alerts on ' + c.siteUrl +
    '.\nUnsubscribe: ' + unsubscribeUrl_(sub['Token']) +
    '\n' + c.senderName + (c.mailingAddress ? ' · ' + c.mailingAddress : '') + ' · ' + c.replyTo;
}

function button_(href, label, outlined) {
  var style = outlined
    ? 'color:#d4842f;border:2px solid #d4842f;background:#ffffff'
    : 'color:#ffffff;border:2px solid #d4842f;background:#d4842f';
  return '<a href="' + esc_(href) + '" style="display:inline-block;margin:4px 0;padding:10px 22px;border-radius:999px;' +
    'font-weight:bold;text-decoration:none;' + style + '">' + esc_(label) + '</a>';
}

function unsubscribeUrl_(token) {
  return cfg_().webAppUrl + '?action=unsubscribe&token=' + encodeURIComponent(token || '');
}

// ─────────────────────────────────────────────────────────────────────────────
// One-time setup & maintenance (run these from the Apps Script editor)
// ─────────────────────────────────────────────────────────────────────────────

/** Run once after pasting the code and setting the Script Properties. Safe to re-run. */
function setup() {
  [SUBSCRIBERS, LISTINGS, OUTBOX].forEach(getSheet_);

  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('WEBHOOK_KEY')) {
    props.setProperty('WEBHOOK_KEY', Utilities.getUuid().replace(/-/g, ''));
    CFG_CACHE_ = null;
  }

  var count = seedListings_();
  console.log('Recorded ' + count + ' existing listings (nobody was emailed).');

  var hasTrigger = ScriptApp.getProjectTriggers().some(function (t) {
    return t.getHandlerFunction() === 'processOutbox';
  });
  if (!hasTrigger) ScriptApp.newTrigger('processOutbox').timeBased().everyMinutes(10).create();
  console.log('Email sender runs every 10 minutes.');

  if (!cfg_().mailingAddress) console.warn('MAILING_ADDRESS is not set — add it before going live (required by CASL).');
  showWebhookUrl();
}

/** Prints the URL to paste into Contentful → Settings → Webhooks. */
function showWebhookUrl() {
  var c = cfg_();
  if (!PropertiesService.getScriptProperties().getProperty('WEB_APP_URL')) {
    console.warn('WEB_APP_URL is not set yet. Deploy the web app first, then add WEB_APP_URL and run showWebhookUrl again.');
    return;
  }
  console.log('Contentful webhook URL (POST):\n' + c.webAppUrl + '?action=contentful&key=' + c.webhookKey);
}

/** Emails you (the script owner) a sample alert for the first available listing. */
function sendTestEmail() {
  var items = (contentfulQuery_(ALL_LISTINGS_QUERY).listingCollection || {}).items || [];
  var pick = items.filter(function (l) { return l && !l.rented; })[0] || items[0];
  if (!pick) throw new Error('No listings found in Contentful.');
  var me = Session.getEffectiveUser().getEmail();
  sendListingEmail_({ Email: me, Token: '00000000-0000-0000-0000-000000000000' }, fetchListing_(pick.sys.id));
  console.log('Sent a sample alert for "' + pick.title + '" to ' + me);
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

var CFG_CACHE_ = null; // Script Properties, read once per execution

function cfg_() {
  if (CFG_CACHE_) return CFG_CACHE_;
  var p = PropertiesService.getScriptProperties().getProperties();
  CFG_CACHE_ = {
    siteUrl: String(p.SITE_URL || 'https://stabl3.ca').replace(/\/+$/, ''),
    webAppUrl: p.WEB_APP_URL || ScriptApp.getService().getUrl(),
    webhookKey: p.WEBHOOK_KEY || '',
    spaceId: p.CONTENTFUL_SPACE_ID || '',
    cdaToken: p.CONTENTFUL_TOKEN || '',
    environment: p.CONTENTFUL_ENVIRONMENT || 'master',
    contentTypeId: p.CONTENTFUL_CONTENT_TYPE || 'listing',
    senderName: p.SENDER_NAME || 'STABL3',
    replyTo: p.REPLY_TO || 'stabl3.rental@gmail.com',
    mailingAddress: p.MAILING_ADDRESS || '',
    sendWelcome: String(p.SEND_WELCOME_EMAIL || 'true').toLowerCase() !== 'false',
  };
  return CFG_CACHE_;
}

/**
 * The Sheet that holds the tabs. A script bound to the Sheet finds it by itself;
 * a standalone script (created at script.google.com, e.g. when Extensions → Apps Script
 * fails with several Google accounts signed in) uses the SPREADSHEET_ID property.
 */
function spreadsheet_() {
  var id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (id) return SpreadsheetApp.openById(id);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Set SPREADSHEET_ID in Project Settings → Script Properties (the long ID in the Sheet URL).');
  return ss;
}

function getSheet_(def) {
  var ss = spreadsheet_();
  var sh = ss.getSheetByName(def.name) || ss.insertSheet(def.name);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, def.headers.length).setValues([def.headers]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

/** Reads a tab into objects keyed by header; each row remembers its sheet row number. */
function readTable_(def) {
  var sheet = getSheet_(def);
  var values = sheet.getDataRange().getValues();
  var headers = values[0].map(String);
  var rows = values.slice(1).map(function (r, i) {
    var o = { _row: i + 2 };
    headers.forEach(function (h, j) { o[h] = r[j]; });
    return o;
  });
  return { sheet: sheet, headers: headers, rows: rows };
}

function updateRow_(table, row, values) {
  Object.keys(values).forEach(function (h) {
    var col = table.headers.indexOf(h);
    if (col >= 0) table.sheet.getRange(row._row, col + 1).setValue(values[h]);
  });
}

function appendRows_(table, objs) {
  if (!objs.length) return;
  var data = objs.map(function (o) {
    return table.headers.map(function (h) { return o[h] === undefined ? '' : o[h]; });
  });
  table.sheet.getRange(table.sheet.getLastRow() + 1, 1, data.length, table.headers.length).setValues(data);
}

function parseBody_(e) {
  try {
    return JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return null;
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/** Contentful webhook fields look like { "en-US": value }; take the first locale's value. */
function firstLocaleValue_(field) {
  if (!field || typeof field !== 'object') return undefined;
  var keys = Object.keys(field);
  return keys.length ? field[keys[0]] : undefined;
}

/** Stops text from Contentful being treated as a spreadsheet formula. */
function safeCell_(text) {
  text = String(text == null ? '' : text);
  return /^[=+\-@]/.test(text) ? "'" + text : text;
}

function esc_(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function formatPrice_(amount) {
  return '$' + String(Math.round(Number(amount))).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

var MONTHS_ = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September',
  'October', 'November', 'December'];

/**
 * Matches the website: a past/missing date means available now. Otherwise returns the
 * move-in month ("March 2027") for the subject/title and the full date for the details.
 */
function availability_(dateStr) {
  var d = dateStr ? new Date(dateStr) : null;
  if (!d || isNaN(d.getTime()) || d <= new Date()) return { now: true, month: '', date: '', label: 'Available now' };
  var date = MONTHS_[d.getUTCMonth()] + ' ' + d.getUTCDate() + ', ' + d.getUTCFullYear(); // UTC = the date picked in Contentful
  return { now: false, month: MONTHS_[d.getUTCMonth()] + ' ' + d.getUTCFullYear(), date: date, label: 'Available ' + date };
}
