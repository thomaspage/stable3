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
 *   5. Share by email (website Share → Email) → POST {action:"share", ...} → "Shares" tab
 *      Sends the friend a one-time "<name> shared a unit with you" email.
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
 *   MAPBOX_TOKEN          optional  same value as REACT_APP_MAPBOX_TOKEN; adds a small map of the unit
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
var SHARES = {
  name: 'Shares',
  headers: ['Sent At', 'From Name', 'To Email', 'Listing ID', 'Listing Title', 'Message', 'Result', 'Token'],
};
// Share-by-email limits (it sends from your Gmail, ~100 emails/day in total).
var SHARE_MAX_PER_HOUR_ = 20;   // all visitors together
var SHARE_KEEP_FOR_ALERTS_ = 10; // never use the last 10 emails of the day: those are for alerts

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
    if (body && body.action === 'share') return json_(handleShare_(body));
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
      ? '<h2>Stop emails from STABL3?</h2>' +
        '<p>You will no longer receive availability alerts from STABL3.</p>' +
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
        '"<h2>You have been unsubscribed.</h2><p>You will no longer receive emails from STABL3.</p>":' +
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
// Share by email (website: Share → Email)
// ─────────────────────────────────────────────────────────────────────────────

function handleShare_(body) {
  if (body.website) return { ok: true }; // honeypot filled → bot; pretend success

  var to = String(body.toEmail || '').trim().toLowerCase();
  var fromName = String(body.fromName || '').replace(/[\r\n<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  var note = String(body.message || '').replace(/\r/g, '').trim().slice(0, 500);
  var listingId = String(body.listingId || '');
  if (to.length > 254 || !EMAIL_RE.test(to)) return { ok: false, error: 'invalid_email' };
  if (!fromName) return { ok: false, error: 'name_required' };
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(listingId)) return { ok: false, error: 'invalid_listing' };

  var cache = CacheService.getScriptCache();
  var hourKey = 'share:h:' + Math.floor(Date.now() / 3600000);
  var repeatKey = 'share:r:' + to + ':' + listingId;
  if (cache.get(repeatKey)) return { ok: true }; // this unit was just sent to this person
  var sentThisHour = Number(cache.get(hourKey) || 0);
  if (sentThisHour >= SHARE_MAX_PER_HOUR_) return { ok: false, error: 'rate_limited' };
  if (MailApp.getRemainingDailyQuota() <= SHARE_KEEP_FOR_ALERTS_) return { ok: false, error: 'rate_limited' };

  var listing = fetchListing_(listingId);
  if (!listing) return { ok: false, error: 'invalid_listing' };
  if (listing.rented) return { ok: false, error: 'not_available' };

  var blocked = readTable_(SUBSCRIBERS).rows.some(function (r) {
    return String(r['Email']).toLowerCase() === to && r['Status'] === 'unsubscribed';
  });
  var token = Utilities.getUuid();
  var result = 'skipped: unsubscribed';
  if (!blocked) {
    try {
      sendShareEmail_(to, token, listing, fromName, note);
      result = 'sent';
    } catch (err) {
      result = 'error: ' + String((err && err.message) || err).slice(0, 200);
    }
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    appendRows_(readTable_(SHARES), [{
      'Sent At': new Date(),
      'From Name': safeCell_(fromName),
      'To Email': to,
      'Listing ID': listingId,
      'Listing Title': safeCell_(listing.title || listingId),
      'Message': safeCell_(note),
      'Result': result,
      'Token': token,
    }]);
  } finally {
    lock.releaseLock();
  }
  cache.put(repeatKey, '1', 21600); // 6 h
  cache.put(hourKey, String(sentThisHour + 1), 3600);
  if (result.indexOf('error') === 0) return { ok: false, error: 'server_error' };
  return { ok: true }; // also when blocked: never reveal who opted out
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
  'availableDate shortKeyDescription location { lat lon } imagesCollection(limit: 1) { items { url } } } }';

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
 * Images used in the emails, served by the website (public/email/ in the website repo).
 * Bump ASSET_VERSION_ when an image changes: email apps cache images by their address.
 */
var ASSET_VERSION_ = '7';
function asset_(name) {
  return cfg_().siteUrl + '/email/' + name + '?v=' + ASSET_VERSION_;
}

/**
 * "Unit available" alert. The subject puts the deciding facts first, short enough for a phone:
 *   "🏠 2 bed · $1,525 · Buckingham · Move-in Ready"   or   "… · For March 1st"
 * The full address goes in the preview line (the grey text shown next to the subject).
 * opts.dark: test only, sends a "what it looks like in dark mode" preview (see darkPreview_).
 */
function sendListingEmail_(sub, listing, opts) {
  var c = cfg_();
  var u = unitParts_(listing);
  var facts = [
    listing.bedrooms ? listing.bedrooms + ' bed' : '',
    listing.price ? formatPrice_(listing.price) : '',
    listing.city || '',
  ].filter(Boolean).join(' · ') || u.title;
  var subject = '🏠 ' + facts + ' · ' + (u.when.now ? 'Move-in Ready' : 'For ' + u.when.short);
  var preview = [u.title, listing.squareFootage ? listing.squareFootage + ' sqft' : '', 'Book a visit'].filter(Boolean).join(' · ');
  var heading = u.when.now ? 'A new unit just became available!' : 'A new unit will soon be available!';
  var intro = u.when.now
    ? 'It\'s ready to move in. Book a visit soon, good units go fast.'
    : 'Book a visit now to secure it before anyone else.';
  var introHtml = esc_(intro);

  var html = layout_(headerRow_(heading, introHtml) + u.rows, subscriberFooter_(sub), preview);
  var dark = opts && opts.dark;
  MailApp.sendEmail({
    to: sub['Email'],
    subject: (dark ? '[Dark mode preview] ' : '') + subject,
    htmlBody: dark ? darkPreview_(html) : html,
    body: heading + '\n' + intro + '\n\n' + u.text + footerText_(sub),
    name: c.senderName,
    replyTo: c.replyTo,
  });
}

/**
 * "A friend shared this unit with you" email, sent when a visitor uses Share → Email on the
 * website. Same look as the alert; the sender's name appears in the From line and the title
 * (their note, if any, right under). One-time: the recipient is not subscribed to anything
 * (people who unsubscribed from alerts never get these).
 */
function sendShareEmail_(to, token, listing, fromName, note) {
  var c = cfg_();
  var u = unitParts_(listing);
  var subject = fromName + ' shared a unit with you: ' + u.title;
  var heading = fromName + ' thought you might like this place!';

  // Their note as a chat bubble (orange top edge like the website's pop-ups, little tail
  // at the bottom left).
  var noteRow = note
    ? '<tr><td align="center" style="padding:18px 24px 0">' +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">' +
      '<tr><td style="background:#fbe8d4;border-top:4px solid ' + BRAND_COLOR_ + ';border-radius:14px;padding:14px 18px;' +
      'text-align:left;font-family:' + FONT_ + ';font-size:15px;line-height:1.5;color:#333">' +
      '“' + esc_(note).replace(/\n/g, '<br>') + '”' +
      '</td></tr>' +
      '<tr><td style="padding:0 0 0 30px;font-size:0;line-height:0;text-align:left">' +
      '<div style="width:0;height:0;border-top:14px solid #fbe8d4;border-right:18px solid transparent"></div>' +
      '</td></tr>' +
      '</table></td></tr>'
    : '';

  // Same "Get Notified" (bell) button as on the website; ?notify=1 opens the sign-up window.
  var notifyUrl = c.siteUrl + '/listings?notify=1';
  var notifyRow =
    '<tr><td align="center" style="padding:0 24px 30px;font-family:' + FONT_ + '">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>' +
    '<td align="center" style="border-top:1px solid #eeeeee;padding-top:22px;font-family:' + FONT_ + '">' +
    '<p style="margin:0 0 4px;font-size:16px;font-weight:bold;color:#222">Not quite what you\'re looking for?</p>' +
    '<p style="margin:0 0 14px;font-size:14px;color:#555">Get notified as soon as new units become available.</p>' +
    button_(notifyUrl, 'Get Notified', false, asset_('bell.png')) +
    '</td></tr></table>' +
    '</td></tr>';

  var footer =
    'You received this one-time email because ' + esc_(fromName) + ' shared this unit with you on ' +
    '<a href="' + esc_(c.siteUrl) + '" style="color:#777">' + esc_(c.siteUrl.replace(/^https?:\/\//, '')) + '</a>. ' +
    'We won\'t email you again unless you sign up.<br><br>' +
    senderLine_();

  var text = [heading]
    .concat(note ? ['', '"' + note + '"'] : [])
    .concat(['', u.text, '', 'Not quite what you\'re looking for? Get notified as soon as new units become available: ' + notifyUrl,
      '', '--', 'You received this one-time email because ' + fromName + ' shared this unit with you on ' + c.siteUrl + '.',
      c.senderName + ' · ' + c.replyTo])
    .join('\n');

  MailApp.sendEmail({
    to: to,
    subject: subject,
    htmlBody: layout_(headerRow_(heading, '') + noteRow + u.rows + notifyRow, footer),
    body: text,
    name: fromName + ' via ' + c.senderName,
    replyTo: c.replyTo,
  });
}

/**
 * Title block at the top of the card: the full STABL3 logo (transparent, its grey reads on
 * light and dark backgrounds), heading and optional intro (HTML).
 */
function headerRow_(heading, introHtml) {
  return (
    '<tr><td align="center" style="padding:22px 24px 0;font-family:' + FONT_ + '">' +
    '<img src="' + esc_(asset_('stabl3-logo.png')) + '" width="278" height="109" alt="Gestion STABL3 Management" ' +
    'style="display:block;margin:0 auto 24px;border:0">' +
    '<h1 style="margin:0;font-size:24px;line-height:1.3;color:#222">' + esc_(heading) + '</h1>' +
    (introHtml ? '<p style="margin:10px 0 0;font-size:15px;line-height:1.5;color:#555">' + introHtml + '</p>' : '') +
    '</td></tr>'
  );
}

/**
 * The unit (photo, map, details, buttons, inside an orange frame) and the share row, plus
 * the plain-text version.
 */
function unitParts_(listing) {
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
  var map = staticMap_(listing);
  var availabilityLine = when.now ? 'Currently Available' : 'Available as of ' + when.date;

  var rows =
    // The unit inside an orange frame
    '<tr><td align="center" style="padding:22px 24px 0">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" ' +
    'style="border:2px solid ' + BRAND_COLOR_ + ';border-radius:14px">' +
    // Photo
    (imgUrl
      ? '<tr><td align="center" style="padding:12px 12px 0">' +
        '<a href="' + esc_(url) + '" style="display:block"><img src="' + esc_(imgUrl) + '" alt="' + esc_(title) +
        '" width="524" style="display:block;margin:0 auto;width:100%;max-width:524px;height:auto;border:0;border-radius:10px"></a>' +
        '</td></tr>'
      : '') +
    // Map (tap → Google Maps)
    (map
      ? '<tr><td align="center" style="padding:8px 12px 0">' +
        '<a href="' + esc_(map.link) + '" style="display:block"><img src="' + esc_(map.url) + '" alt="Map of ' + esc_(title) +
        '" width="524" style="display:block;margin:0 auto;width:100%;max-width:524px;height:auto;border:0;border-radius:10px"></a>' +
        '</td></tr>'
      : '') +
    // Details + main buttons
    // Availability, title, description, facts, price: evenly spaced (8 px between lines).
    '<tr><td align="center" style="padding:20px 16px 20px;font-family:' + FONT_ + ';font-size:15px;line-height:1.4;color:#333">' +
    '<p style="margin:0 0 8px;font-size:20px;line-height:1.3;font-weight:bold;color:' + BRAND_COLOR_ + '">' +
    esc_(availabilityLine) + '</p>' +
    '<h2 style="margin:0 0 8px;font-size:20px;line-height:1.3;color:#222">' + esc_(title) + '</h2>' +
    (listing.shortKeyDescription
      ? '<p style="margin:0 0 8px;color:#555">' + esc_(listing.shortKeyDescription) + '</p>'
      : '') +
    (facts ? '<p style="margin:0 0 8px;color:#555">' + esc_(facts) + '</p>' : '') +
    (price ? '<p style="margin:0 0 18px;color:#222;font-weight:bold">' + esc_(price) + '</p>' : '') +
    button_(url, 'View full details') + button_(url + '/book', 'Book a visit', true) +
    '</td></tr>' +
    '</table>' +
    '</td></tr>' +
    shareRow_(url, title, when);

  var text = [title]
    .concat([availabilityLine, listing.shortKeyDescription, facts, price].filter(Boolean))
    .concat(['', 'View full details: ' + url, 'Book a visit: ' + url + '/book', '',
      'Know someone looking for a place? Share this unit with them: ' + url])
    .join('\n');

  return { url: url, title: title, when: when, rows: rows, text: text, hasMap: !!map };
}

/**
 * Small map of the unit: a Mapbox static image (same light style as the website), shown
 * like any other picture in the email (not attached). Needs the MAPBOX_TOKEN script
 * property, a public "pk." key like the website's; without it the email has no map.
 */
function staticMap_(listing) {
  var loc = listing.location;
  var token = cfg_().mapboxToken;
  if (!loc || loc.lat == null || loc.lon == null || !token) return null;
  return {
    url: 'https://api.mapbox.com/styles/v1/mapbox/light-v11/static/pin-l-home+' + BRAND_COLOR_.slice(1) +
      '(' + loc.lon + ',' + loc.lat + ')/' + loc.lon + ',' + loc.lat + ',14,0/524x200@2x' +
      '?attribution=false&logo=false&access_token=' + encodeURIComponent(token),
    link: 'https://www.google.com/maps/search/?api=1&query=' + loc.lat + ',' + loc.lon,
  };
}

/**
 * "Know someone looking?" block: the unit's link to copy first (selectable text + a Copy
 * button that opens the unit page's share window on "Copy link"), then the apps to share
 * directly with.
 * Messenger, Instagram and Email open the unit page's share window (those can't be shared
 * straight from an email); SMS, WhatsApp and Facebook work directly.
 */
function shareRow_(url, title, when) {
  var message = 'Check out this unit for rent: ' + title + (when.now ? ' (available now)' : ' (available ' + when.month + ')');
  var enc = encodeURIComponent;
  var items = [
    ['email', 'Email', url + '?share=email'],
    ['messenger', 'Messenger', url + '?share=messenger'],
    ['sms', 'SMS', 'sms:?&body=' + enc(message + ' ' + url)],
    ['instagram', 'Instagram', url + '?share=instagram'],
    ['whatsapp', 'WhatsApp', 'https://wa.me/?text=' + enc(message + ' ' + url)],
    ['facebook', 'Facebook', 'https://www.facebook.com/sharer/sharer.php?u=' + enc(url)],
  ];
  return (
    '<tr><td align="center" style="padding:28px 24px 22px;font-family:' + FONT_ + '">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>' +
    '<td align="center" style="border-top:1px solid #eeeeee;padding-top:22px;font-family:' + FONT_ + '">' +
    '<p style="margin:0 0 4px;font-size:16px;font-weight:bold;color:#222">Know someone looking for a place?</p>' +
    '<p style="margin:0 0 14px;font-size:14px;color:#555">Share this unit with a friend or family member:</p>' +
    // The link as plain text you can select (not a link; split at the dot so email apps don't
    // turn it into one), with a Copy button that opens the page's share window on "Copy link".
    '<p style="margin:0 0 6px;font-size:13px;color:#777">Copy this link:</p>' +
    '<p style="margin:0 0 14px;font-size:0">' +
    '<span style="display:inline-block;vertical-align:middle;padding:7px 12px;background:#f6f6f6;border:1px solid #e5e5e5;' +
    'border-radius:8px 0 0 8px;color:#333;font-size:13px;line-height:18px;word-break:break-all;-webkit-user-select:all;' +
    'user-select:all;cursor:text">' + plainUrl_(url) + '</span>' +
    '<a href="' + esc_(url + '?share=copy') + '" style="display:inline-block;vertical-align:middle;padding:7px 14px;' +
    'background:' + BRAND_COLOR_ + ';border:1px solid ' + BRAND_COLOR_ + ';border-radius:0 8px 8px 0;color:#ffffff;' +
    'font-size:13px;line-height:18px;font-weight:bold;text-decoration:none">Copy</a></p>' +
    '<p style="margin:0 0 8px;font-size:13px;color:#777">or share directly:</p>' +
    '<div style="font-size:0;line-height:0">' +
    items.map(function (i) {
      return '<a href="' + esc_(i[2]) + '" title="' + esc_(i[1]) + '" style="display:inline-block;margin:0 3px 6px;text-decoration:none">' +
        '<img src="' + esc_(asset_('share-' + i[0] + '.png')) + '" width="36" height="36" alt="' + esc_(i[1]) + '" ' +
        'style="display:block;border:0;border-radius:50%"></a>';
    }).join('') +
    '</div>' +
    '</td></tr></table>' +
    '</td></tr>'
  );
}

/** Footer for subscribers (alerts and welcome email). */
function subscriberFooter_(sub) {
  var c = cfg_();
  return 'You are receiving this email because you signed up for availability alerts on ' +
    '<a href="' + esc_(c.siteUrl) + '" style="color:#777">' + esc_(c.siteUrl.replace(/^https?:\/\//, '')) + '</a>.<br>' +
    '<a href="' + esc_(unsubscribeUrl_(sub['Token'])) + '" style="color:#777">Unsubscribe</a><br><br>' +
    senderLine_();
}

function senderLine_() {
  var c = cfg_();
  return esc_(c.senderName) + (c.mailingAddress ? ' · ' + esc_(c.mailingAddress) : '') + ' · ' +
    '<a href="mailto:' + esc_(c.replyTo) + '" style="color:#777">' + esc_(c.replyTo) + '</a>';
}

/**
 * The unit's address as text (no https://), split into separate pieces at the first dot so
 * email apps don't turn it into a link; it still copies as one normal address.
 */
function plainUrl_(url) {
  var text = url.replace(/^https?:\/\//, '');
  var dot = text.indexOf('.');
  if (dot < 0) return esc_(text);
  return '<span>' + esc_(text.slice(0, dot)) + '</span><span>.</span><span>' + esc_(text.slice(dot + 1)) + '</span>';
}

function sendWelcomeEmail_(sub) {
  var c = cfg_();
  var rows =
    headerRow_("You're on the list!", 'Thanks for signing up. We\'ll email you as soon as a STABL3 unit becomes ' +
      'available, so you can be among the first to book a visit.') +
    '<tr><td align="center" style="padding:22px 24px 32px;font-family:' + FONT_ + '">' +
    button_(c.siteUrl + '/listings', 'Browse our listings') +
    '</td></tr>';
  MailApp.sendEmail({
    to: sub['Email'],
    subject: "You're on the STABL3 availability list",
    htmlBody: layout_(rows, subscriberFooter_(sub)),
    body: "You're on the list!\n\nThanks for signing up. We'll email you as soon as a STABL3 unit becomes " +
      'available.\n\nBrowse our listings: ' + c.siteUrl + '/listings' + footerText_(sub),
    name: c.senderName,
    replyTo: c.replyTo,
  });
}

/**
 * Wraps table rows (<tr>…</tr>) in the centered white card + footer. The card has the
 * STABL3 logo repeated very faintly in the background (apps that don't show background
 * images, like Outlook on Windows, simply show white).
 */
function layout_(rows, footerHtml, preview) {
  var pattern = asset_('pattern.png');
  return (
    // Dark mode: ask the apps that honour it (Apple Mail, Outlook) to keep the light design.
    // Gmail's apps darken emails anyway; the design copes with that (transparent pattern,
    // grey logo that reads on light and dark, explicit text colours).
    '<meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only">' +
    // Preview line: hidden text that inboxes show next to the subject. The filler after it
    // stops the inbox from adding the start of the email after it.
    (preview
      ? '<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:#f4f4f4;opacity:0">' +
        esc_(preview) + new Array(40).join('&#847;&zwnj;&nbsp;') + '</div>'
      : '') +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f4f4f4;color-scheme:light only">' +
    '<tr><td align="center" style="padding:24px 12px">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" align="center" ' +
    'background="' + esc_(pattern) + '" bgcolor="#ffffff" ' +
    'style="max-width:600px;background-color:#ffffff;background-image:url(\'' + esc_(pattern) + '\');background-repeat:repeat;' +
    'background-size:180px 180px;border-radius:16px;border-top:6px solid ' + BRAND_COLOR_ + ';text-align:center">' +
    rows +
    '</table>' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" align="center" style="max-width:600px">' +
    '<tr><td align="center" style="padding:16px 12px 0;font-family:' + FONT_ + ';font-size:12px;line-height:1.5;color:#777">' +
    footerHtml +
    '</td></tr></table>' +
    '</td></tr></table>'
  );
}

/**
 * TEST ONLY: approximates how Gmail's phone apps show the email in dark mode (backgrounds
 * darkened, text lightened, photos and logos untouched), so you can check it from any inbox.
 */
function darkPreview_(html) {
  return html
    .replace('content="light only"><meta name="supported-color-schemes" content="light only">', 'content="dark">')
    .replace(/background:#f4f4f4/g, 'background:#121212')
    .replace(/bgcolor="#ffffff"/g, 'bgcolor="#1f1f1f"')
    .replace(/background-color:#ffffff/g, 'background-color:#1f1f1f')
    .replace(/background:#ffffff/g, 'background:#1f1f1f')
    .replace(/background:#f6f6f6/g, 'background:#2b2b2b')
    .replace(/#fbe8d4/g, '#3a2c1f')
    .replace(/#e5e5e5/g, '#444444')
    .replace(/#eeeeee/g, '#3a3a3a')
    .replace(/color:#222/g, 'color:#f1f1f1')
    .replace(/color:#333/g, 'color:#e3e3e3')
    .replace(/color:#555/g, 'color:#c4c4c4')
    .replace(/color:#777/g, 'color:#a0a0a0');
}

function footerText_(sub) {
  var c = cfg_();
  return '\n\n--\nYou are receiving this email because you signed up for availability alerts on ' + c.siteUrl +
    '.\nUnsubscribe: ' + unsubscribeUrl_(sub['Token']) +
    '\n' + c.senderName + (c.mailingAddress ? ' · ' + c.mailingAddress : '') + ' · ' + c.replyTo;
}

/** Pill button. All buttons share one size; iconUrl adds a small white icon (the Get Notified bell). */
function button_(href, label, outlined, iconUrl) {
  var style = outlined
    ? 'color:#d4842f;border:2px solid #d4842f;background:#ffffff'
    : 'color:#ffffff;border:2px solid #d4842f;background:#d4842f';
  return '<a href="' + esc_(href) + '" style="display:inline-block;width:176px;margin:4px 3px;padding:11px 0;border-radius:999px;' +
    'font-family:' + FONT_ + ';font-size:15px;font-weight:bold;line-height:20px;text-align:center;text-decoration:none;' +
    style + '">' +
    (iconUrl
      ? '<img src="' + esc_(iconUrl) + '" width="18" height="18" alt="" ' +
        'style="display:inline-block;vertical-align:middle;border:0;margin:0 8px 3px 0">'
      : '') +
    esc_(label) + '</a>';
}

function unsubscribeUrl_(token) {
  return cfg_().webAppUrl + '?action=unsubscribe&token=' + encodeURIComponent(token || '');
}

// ─────────────────────────────────────────────────────────────────────────────
// One-time setup & maintenance (run these from the Apps Script editor)
// ─────────────────────────────────────────────────────────────────────────────

/** Run once after pasting the code and setting the Script Properties. Safe to re-run. */
function setup() {
  [SUBSCRIBERS, LISTINGS, OUTBOX, SHARES].forEach(getSheet_);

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

/**
 * Emails you three sample alerts for the same unit: "available now", available in 3 months,
 * and a dark-mode preview of the second one.
 */
function sendTestEmails() {
  var items = (contentfulQuery_(ALL_LISTINGS_QUERY).listingCollection || {}).items || [];
  var pick = items.filter(function (l) { return l && !l.rented; })[0] || items[0];
  if (!pick) throw new Error('No listings found in Contentful.');
  var listing = fetchListing_(pick.sys.id);
  var me = Session.getEffectiveUser().getEmail();
  var sub = { Email: me, Token: '00000000-0000-0000-0000-000000000000' };
  var later = new Date();
  later = new Date(Date.UTC(later.getUTCFullYear(), later.getUTCMonth() + 3, 1));
  sendListingEmail_(sub, Object.assign({}, listing, { availableDate: null }));
  sendListingEmail_(sub, Object.assign({}, listing, { availableDate: later.toISOString() }));
  sendListingEmail_(sub, Object.assign({}, listing, { availableDate: later.toISOString() }), { dark: true });
  console.log('Sent "available now", "available ' + later.toISOString().slice(0, 7) + '" and a dark-mode preview for "' +
    pick.title + '" to ' + me + (cfg_().mapboxToken ? '' : ' (no map: add the MAPBOX_TOKEN script property)'));
}

/** Emails you (the script owner) a sample "a friend shared a unit with you" email. */
function sendTestShareEmail() {
  var items = (contentfulQuery_(ALL_LISTINGS_QUERY).listingCollection || {}).items || [];
  var pick = items.filter(function (l) { return l && !l.rented; })[0] || items[0];
  if (!pick) throw new Error('No listings found in Contentful.');
  var me = Session.getEffectiveUser().getEmail();
  sendShareEmail_(me, '00000000-0000-0000-0000-000000000000', fetchListing_(pick.sys.id), 'Marie Tremblay',
    'Saw this and thought of you, it is close to your work!');
  console.log('Sent a sample shared-unit email for "' + pick.title + '" to ' + me);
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
    mapboxToken: p.MAPBOX_TOKEN || '',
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
 * move-in month ("March 2027"), the full date ("March 1st, 2027") and the short date for the
 * subject ("March 1st", with the year only when it's ~10+ months away). Dates are UTC = the
 * date picked in Contentful.
 */
function availability_(dateStr) {
  var d = dateStr ? new Date(dateStr) : null;
  if (!d || isNaN(d.getTime()) || d <= new Date()) return { now: true, month: '', date: '', short: '' };
  var day = d.getUTCDate();
  var suffix = day % 10 === 1 && day !== 11 ? 'st' : day % 10 === 2 && day !== 12 ? 'nd' : day % 10 === 3 && day !== 13 ? 'rd' : 'th';
  var dayMonth = MONTHS_[d.getUTCMonth()] + ' ' + day + suffix;
  return {
    now: false,
    month: MONTHS_[d.getUTCMonth()] + ' ' + d.getUTCFullYear(),
    date: dayMonth + ', ' + d.getUTCFullYear(),
    short: dayMonth + (d - new Date() > 300 * 86400000 ? ', ' + d.getUTCFullYear() : ''),
  };
}
