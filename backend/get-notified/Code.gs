/**
 * STABL3 — "Get Notified" backend (Google Apps Script, bound to a Google Sheet)
 *
 * What it does
 *   1. Website sign-ups  → POST {action:"subscribe", email, ...}  → "Subscribers" tab
 *   2. Contentful webhook → POST ?action=contentful&key=…          → "Listings" tab
 *      When a listing is published as NOT rented, and it is new or was rented
 *      before, every active subscriber is queued in the "Outbox" tab.
 *   3. processOutbox() runs every 10 minutes (time trigger), sends the queued
 *      emails within the day's sending allowance. Anything over it is simply
 *      sent on a later run.
 *   4. Every email has an unsubscribe link → GET ?action=unsubscribe&token=…
 *   5. Share by email (website Share → Email) → POST {action:"share", ...} → "Shares" tab
 *      Sends the friend a one-time "<name> shared a unit with you" email.
 *   6. Sending (sendMail_): through Resend first (from your @stabl3.ca address, 100 a day /
 *      3,000 a month free) and through this Gmail account when Resend is full or refuses
 *      (100 a day). Every email is written to the "Email Log" tab.
 *   7. emailHealthCheck() runs every hour: delivery results from Resend, Gmail's "could not
 *      deliver" replies, alerts waiting too long, a daily delivery check through the whole
 *      path (Resend → stabl3.ca → ImprovMX → Gmail, and not in Spam). Emails you when it finds
 *      a problem, plus a report every Monday.
 *   8. Self-tests from the website's /test page on your computer: POST {action:"selftest"}
 *      with the key from .env.local (only its fingerprint is in this file).
 *   9. Visit requests (website Book a Visit) → POST {action:"visit", ...} → "Visit Requests"
 *      tab, then an email to you (reply goes to the applicant) and a confirmation to the
 *      applicant. The website falls back to Formbold if this fails.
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
 *   RESEND_API_KEY        optional  Resend → API Keys (sending access). Without it, Gmail only.
 *   RESEND_FROM           optional  the address emails come from through Resend, e.g. rentals@stabl3.ca
 *   CANARY_TO             optional  address on your domain that forwards to this Gmail, for the
 *                                   daily delivery check, e.g. canary@stabl3.ca
 *   REPORT_TO             optional  where health alerts and the Monday report go; default: this
 *                                   script owner's Gmail
 *   VISITS_TO             optional  where visit requests go; default: REPORT_TO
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
var EMAIL_LOG = {
  name: 'Email Log',
  headers: ['Time', 'Kind', 'To', 'Subject', 'Channel', 'Result', 'Resend ID', 'Delivery', 'Note'],
};
var VISITS = {
  name: 'Visit Requests',
  headers: ['Received At', 'Listing', 'Listing ID', 'Applicant Email', 'Move-In', 'Details', 'Owner Email',
    'Confirmation', 'Language', 'ID', 'Applicant Name'],
};
// Visit requests (all visitors together, and per applicant address).
var VISIT_MAX_PER_HOUR_ = 30;
var VISIT_CONFIRM_MAX_PER_ADDRESS_ = 3; // confirmations per address per hour
// Share-by-email limit (all visitors together).
var SHARE_MAX_PER_HOUR_ = 20;

// Daily allowances: Resend's free plan (100 a day, 3,000 a month) and Gmail's (100 a day,
// read live from Google). A little under Resend's real limits, to stay clear of them.
var RESEND_DAILY_LIMIT_ = 95;
var RESEND_MONTHLY_LIMIT_ = 2950;
// How many emails each kind must leave unused on each channel, so the more important ones
// still go out on a busy day: visit requests and your health alerts first, then welcome
// emails, then unit alerts, then shares. (Alerts leave 10 on each channel: about 20 a day
// stay free for visit requests, 2 emails each.)
var KEEP_ = { health: 0, test: 0, visit: 0, welcome: 4, alert: 10, share: 20 };
// Kinds that go through Gmail first instead of Resend. Empty: everything goes Resend first
// (rentals@stabl3.ca). Tried for alerts and shares on 2026-12-10: Gmail still filed them under
// Promotions and Outlook put them in Junk (a gmail.com sender replying to another domain), so
// back to Resend.
var GMAIL_FIRST_ = {};

// Self-tests (website /test page, on your computer only): SHA-256 fingerprint of the key in
// .env.local (NOTIFY_SELFTEST_KEY). The key itself is never in this file.
var SELFTEST_KEY_SHA256_ = '347bcb8776257255bd7bfb989abc388143617a82fce8b9ebacc8497dee734034';
var SELFTEST_MAX_PER_DAY_ = 40;

var EMAIL_RE = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]+$/;
var TOKEN_RE = /^[0-9a-f-]{36}$/i;

// ─────────────────────────────────────────────────────────────────────────────
// Web app entry points
// ─────────────────────────────────────────────────────────────────────────────

function doPost(e) {
  var action = (e && e.parameter && e.parameter.action) || '';
  try {
    // One-click unsubscribe (the "Unsubscribe" button Gmail, Yahoo… show at the top of the
    // email, from the List-Unsubscribe header). Mail apps POST here; link scanners only
    // ever GET, which still shows the confirm page (doGet).
    if (action === 'unsubscribe') {
      return ContentService.createTextOutput(confirmUnsubscribe(e.parameter.token) ? 'Unsubscribed.' : 'Unknown link.');
    }
    if (action === 'contentful') return json_(handleContentfulWebhook_(e));
    var body = parseBody_(e);
    if (body && body.action === 'subscribe') return json_(handleSubscribe_(body));
    if (body && body.action === 'share') return json_(handleShare_(body));
    if (body && body.action === 'visit') return json_(handleVisit_(body));
    if (body && body.action === 'selftest') return json_(handleSelfTest_(body));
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

  // A sign-up is always saved. The guard only stops a second welcome email to the same
  // address within a minute (double click); it never drops the sign-up itself, so someone
  // removed from the sheet can sign up again right away.
  var cache = CacheService.getScriptCache();
  var welcomedRecently = !!cache.get('sub:' + email);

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

  if (welcome && cfg_().sendWelcome && !welcomedRecently) {
    cache.put('sub:' + email, '1', 60);
    try {
      if (canSend_('welcome')) sendWelcomeEmail_(welcome);
      else logEmail_('welcome', { to: email, subject: 'Welcome email' }, '', 'not sent: no email allowance left today', '', '');
    } catch (err) {
      console.error('Welcome email failed for ' + email + ': ' + err); // also in the Email Log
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
      : '<h2>This unsubscribe link is not valid.</h2><p>Please <a href="mailto:' +
        esc_(c.replyTo) + '?subject=Unsubscribe">contact us</a> and we will remove you right away.</p>') +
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
  if (!canSend_('share')) return { ok: false, error: 'rate_limited' }; // keeps the rest for alerts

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
      result = 'sent via ' + sendShareEmail_(to, token, listing, fromName, note).channel;
    } catch (err) {
      result = (err && err.noCapacity ? 'not sent: no email allowance left' : 'error: ' +
        String((err && err.message) || err).slice(0, 200));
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
  if (result.indexOf('not sent') === 0) return { ok: false, error: 'rate_limited' };
  if (result.indexOf('error') === 0) return { ok: false, error: 'server_error' };
  return { ok: true }; // also when blocked: never reveal who opted out
}

// ─────────────────────────────────────────────────────────────────────────────
// Visit requests (website: Book a Visit). Formbold is the website's backup if this fails.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * body: { listingId, listingTitle, email, moveIn ("2027-02-01"), language, fields: {label: value}, website }
 * Saved in the "Visit Requests" tab first (so it's never lost), then emailed to you (replies go
 * straight to the applicant) and a "we got your request" confirmation goes to the applicant.
 * An email that can't go out right away is retried by processOutbox. opts.test: self-test.
 */
function handleVisit_(body, opts) {
  opts = opts || {};
  if (body.website) return { ok: true }; // honeypot filled → bot; pretend success

  var email = String(body.email || '').trim().toLowerCase();
  var listingId = String(body.listingId || '');
  if (email.length > 254 || !EMAIL_RE.test(email)) return { ok: false, error: 'invalid_email' };
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(listingId)) return { ok: false, error: 'invalid_listing' };
  var fields = body.fields && typeof body.fields === 'object' ? body.fields : null;
  if (!fields) return { ok: false, error: 'missing_fields' };
  var clean = {};
  Object.keys(fields).slice(0, 30).forEach(function (k) {
    clean[String(k).slice(0, 60)] = String(fields[k] == null ? '' : fields[k]).replace(/\r/g, '').slice(0, 3000);
  });

  var cache = CacheService.getScriptCache();
  var hourKey = 'visit:h:' + Math.floor(Date.now() / 3600000);
  var addrKey = 'visit:a:' + email + ':' + Math.floor(Date.now() / 3600000);
  var thisHour = Number(cache.get(hourKey) || 0);
  if (!opts.test && thisHour >= VISIT_MAX_PER_HOUR_) return { ok: false, error: 'rate_limited' };
  var fromAddr = Number(cache.get(addrKey) || 0);
  cache.put(hourKey, String(thisHour + 1), 3600);
  cache.put(addrKey, String(fromAddr + 1), 3600);

  var visit = {
    id: Utilities.getUuid().slice(0, 8),
    listingId: listingId,
    listingTitle: String(body.listingTitle || clean['Listing'] || listingId).slice(0, 200),
    email: email,
    name: String(body.applicantName || '').replace(/["\\<>\r\n]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60),
    moveIn: /^\d{4}-\d{2}-\d{2}$/.test(String(body.moveIn)) ? String(body.moveIn) : '',
    moveInText: clean['Requested Move-In'] || '',
    language: body.language === 'fr' ? 'fr' : 'en',
    fields: clean,
    test: !!opts.test,
  };

  // 1. Saved first.
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  var row;
  try {
    var t = readTable_(VISITS);
    appendRows_(t, [{
      'Received At': new Date(),
      'Listing': safeCell_((visit.test ? '[Test] ' : '') + visit.listingTitle),
      'Listing ID': listingId,
      'Applicant Email': email,
      'Move-In': safeCell_(visit.moveInText || visit.moveIn),
      'Details': safeCell_(visitDetailsText_(clean)),
      'Owner Email': 'waiting',
      'Confirmation': fromAddr >= VISIT_CONFIRM_MAX_PER_ADDRESS_ ? 'skipped: too many from this address' : 'waiting',
      'Language': visit.language,
      'ID': visit.id,
      'Applicant Name': safeCell_(visit.name),
    }]);
    row = readTable_(VISITS).rows.filter(function (r) { return String(r['ID']) === visit.id; })[0];
  } finally {
    lock.releaseLock();
  }

  // 2. Emails (a failure here doesn't fail the request: it's saved, and retried later).
  var result = sendVisitEmails_(visit, row, opts);
  return { ok: true, id: visit.id, owner: result.owner, confirmation: result.confirmation };
}

/** Sends whatever is still "waiting" on a visit row. Returns what happened to each email. */
function sendVisitEmails_(visit, row, opts) {
  opts = opts || {};
  var out = { owner: row ? row['Owner Email'] : 'waiting', confirmation: row ? row['Confirmation'] : 'waiting' };
  var t = readTable_(VISITS);
  var fresh = row && t.rows.filter(function (r) { return String(r['ID']) === String(row['ID']); })[0];
  var updates = {};
  if (!fresh || fresh['Owner Email'] === 'waiting') {
    try {
      updates['Owner Email'] = out.owner = 'sent via ' + sendVisitOwnerEmail_(visit, opts).channel;
    } catch (err) {
      out.owner = err && err.noCapacity ? 'waiting' : 'error: ' + String((err && err.message) || err).slice(0, 150);
      if (out.owner !== 'waiting') updates['Owner Email'] = out.owner;
    }
  }
  if (!fresh || fresh['Confirmation'] === 'waiting') {
    try {
      updates['Confirmation'] = out.confirmation = 'sent via ' + sendVisitConfirmation_(visit, opts).channel;
    } catch (err) {
      out.confirmation = err && err.noCapacity ? 'waiting' : 'error: ' + String((err && err.message) || err).slice(0, 150);
      if (out.confirmation !== 'waiting') updates['Confirmation'] = out.confirmation;
    }
  }
  if (fresh && Object.keys(updates).length) updateRow_(t, fresh, updates);
  return out;
}

/** Visit rows whose emails couldn't go out yet (allowance used up): retried from processOutbox. */
function retryVisits_() {
  var t = readTable_(VISITS);
  t.rows.filter(function (r) { return r['Owner Email'] === 'waiting' || r['Confirmation'] === 'waiting'; })
    .slice(0, 20)
    .forEach(function (r) {
      sendVisitEmails_(visitFromRow_(r), r);
    });
}

function visitFromRow_(r) {
  var fields = {};
  // One "Label: value" per field; indented lines (occupants, lease holders) stay with their field.
  String(r['Details'] || '').replace(/^'/, '').split(/\n(?=[A-Za-z][^\n:]{0,59}: )/).forEach(function (line) {
    var i = line.indexOf(': ');
    if (i > 0) fields[line.slice(0, i)] = line.slice(i + 2);
  });
  return {
    id: String(r['ID']),
    listingId: String(r['Listing ID']),
    listingTitle: String(r['Listing']).replace(/^'/, '').replace(/^\[Test\] /, ''),
    email: String(r['Applicant Email']),
    name: String(r['Applicant Name'] || '').replace(/^'/, ''),
    moveIn: '',
    moveInText: String(r['Move-In']).replace(/^'/, ''),
    language: String(r['Language'] || 'en'),
    fields: fields,
    test: /^'?\[Test\]/.test(String(r['Listing'])),
  };
}

function visitDetailsText_(fields) {
  return Object.keys(fields).map(function (k) { return k + ': ' + String(fields[k]).replace(/^\n/, ''); }).join('\n');
}

/**
 * The answers as a two-column table (bold label | answer), the same in both visit emails.
 * Every other row is lightly shaded and the whole table sits in a thin rounded frame, so
 * each label stays lined up with its answer. skip: labels left out (the confirmation drops
 * the unit's details and repeated info).
 */
function visitTable_(fields, skip) {
  skip = skip || [];
  var rows = Object.keys(fields).filter(function (k) { return skip.indexOf(k) < 0; }).map(function (k, i) {
    // Multi-line answers (occupants, lease holders) start on their own line on the website.
    var v = String(fields[k]).replace(/^\n/, '').replace(/^ {2}/gm, '');
    var cell = /^https?:\/\/\S+$/.test(v)
      ? '<a href="' + esc_(v) + '" style="color:' + BRAND_COLOR_ + '">Open the map</a>'
      : esc_(v);
    var shade = i % 2 ? 'background:#f6f6f6;' : '';
    return '<tr><td style="' + shade + 'padding:12px 14px;color:#333;font-size:14px;font-weight:bold;line-height:1.5;' +
      'vertical-align:top;width:40%">' + esc_(k) + '</td>' +
      '<td style="' + shade + 'padding:12px 14px;color:#222;font-size:14px;line-height:1.5;' +
      'vertical-align:top;white-space:pre-wrap">' + cell + '</td></tr>';
  }).join('');
  return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" ' +
    'style="text-align:left;border:1px solid #eeeeee;border-radius:10px;border-collapse:separate;overflow:hidden">' +
    rows + '</table>';
}

/** "2027-02-01" → "Feb 1, 2027" (short, for subjects); falls back to the website's text. */
function shortMoveIn_(visit) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(visit.moveIn || '');
  if (!m) return visit.moveInText || '';
  return MONTHS_[Number(m[2]) - 1].slice(0, 3) + ' ' + Number(m[3]) + ', ' + m[1];
}

/**
 * "New visit request" email to you. The sender shows the applicant's name ("Alex Martin via
 * STABL3"), so requests are easy to tell apart in your inbox; replying writes to the applicant.
 */
function sendVisitOwnerEmail_(visit, opts) {
  opts = opts || {};
  var c = cfg_();
  var who = visit.name || visit.email;
  var url = c.siteUrl + '/listings/' + visit.listingId;
  var moveIn = shortMoveIn_(visit);
  var rows =
    headerRow_('New visit request', esc_(who) + (visit.name ? ' (' + esc_(visit.email) + ')' : '') +
      ' would like to visit ' + esc_(visit.listingTitle) + '.') +
    '<tr><td style="padding:22px 20px 0;font-family:' + FONT_ + '">' + visitTable_(visit.fields) + '</td></tr>' +
    sectionRow_('Reply to set up the visit', 'Replying to this email writes straight to ' + who + '.',
      button_(url, 'View the unit', true));
  // No link to the sheet: Gmail turns any Google Drive link into an attachment card.
  var footer = 'Sent by the Book a Visit form on ' +
    '<a href="' + esc_(c.siteUrl) + '" style="color:#777">' + esc_(c.siteUrl.replace(/^https?:\/\//, '')) + '</a>. ' +
    'Also saved in the Visit Requests tab of your notification sheet.';
  return sendMail_({
    to: c.visitsTo || reportTo_(),
    // Short: the sender already shows who it's from ("Alex Martin via STABL3").
    subject: (opts.subjectPrefix || (visit.test ? '[Test] ' : '')) + 'Visit Request: ' +
      visit.listingTitle + (moveIn ? ' - ' + moveIn : ''),
    htmlBody: layout_(rows, footer),
    body: 'New visit request from ' + who + (visit.name ? ' (' + visit.email + ')' : '') + ' for ' + visit.listingTitle +
      '\n\n' + visitDetailsText_(visit.fields) + '\n\nReply to this email to answer ' + who + ' directly.\n' + url,
    name: (visit.name ? visit.name + ' via ' : '') + c.senderName,
    replyTo: visit.email,
  }, 'visit', opts);
}

// What the applicant's copy leaves out: the unit's details and what they already know.
var VISIT_CONFIRMATION_SKIP_ = ['Listing', 'Location', 'Applicant Email', 'Submitted At'];

/** "We received your visit request" email to the applicant, with a summary of their answers. */
function sendVisitConfirmation_(visit, opts) {
  opts = opts || {};
  var c = cfg_();
  var url = c.siteUrl + '/listings/' + visit.listingId;
  var intro = 'We will reply to your email as soon as possible to set up a time to visit ' + visit.listingTitle + '.';
  var question = 'Questions or forgot to add something?';
  var summaryTitle = 'Here is what you sent to us';
  var rows =
    headerRow_('We received your visit request!', esc_(intro)) +
    '<tr><td align="center" style="padding:22px 24px 0;font-family:' + FONT_ + '">' +
    button_(url, 'View the unit') +
    '</td></tr>' +
    sectionRow_(summaryTitle) +
    '<tr><td style="padding:0 20px;font-family:' + FONT_ + '">' +
    visitTable_(visit.fields, VISIT_CONFIRMATION_SKIP_) + '</td></tr>' +
    '<tr><td align="center" style="padding:24px 24px 30px;font-family:' + FONT_ + '">' +
    '<p style="margin:0;font-size:16px;font-weight:bold;color:#222">Thank you!</p></td></tr>';
  var footer = 'You received this email because you requested a visit on ' +
    '<a href="' + esc_(c.siteUrl) + '" style="color:#777">' + esc_(c.siteUrl.replace(/^https?:\/\//, '')) + '</a>.<br><br>' +
    senderLine_(question);
  var summaryText = Object.keys(visit.fields)
    .filter(function (k) { return VISIT_CONFIRMATION_SKIP_.indexOf(k) < 0; })
    .map(function (k) { return k + ': ' + String(visit.fields[k]).replace(/^\n/, ''); }).join('\n');
  return sendMail_({
    to: visit.test ? reportTo_() : visit.email,
    subject: (opts.subjectPrefix || (visit.test ? '[Test] ' : '')) + 'We received your visit request: ' + visit.listingTitle,
    htmlBody: layout_(rows, footer),
    body: 'We received your visit request!\n\n' + intro + '\n\nView the unit: ' + url +
      '\n\n' + summaryTitle + ':\n' + summaryText + '\n\nThank you!' +
      '\n\n--\nYou received this email because you requested a visit on ' + c.siteUrl + '.\n\n' + senderText_(question),
    name: c.senderName,
    replyTo: c.replyTo,
  }, 'visit', opts);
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
    // Visit request emails that couldn't go out yet come first.
    try { retryVisits_(); } catch (err) { console.error('Visit retry failed: ' + err); }

    var outbox = readTable_(OUTBOX);
    var pending = outbox.rows.filter(function (r) { return !r['Result']; });
    if (!pending.length) return;

    var subsByEmail = {};
    readTable_(SUBSCRIBERS).rows.forEach(function (r) { subsByEmail[String(r['Email']).toLowerCase()] = r; });

    var listings = {}; // listing id → data from Contentful (null if not found)

    for (var i = 0; i < pending.length; i++) {
      // Today's allowance (Resend + Gmail) used up: the rest go out on a later run.
      if (!canSend_('alert')) break;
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
            result = 'sent via ' + sendListingEmail_(sub, listing).channel;
          } catch (err) {
            if (err && err.noCapacity) break; // nothing left today: this row waits for a later run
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
var ASSET_VERSION_ = '9';
function asset_(name) {
  return cfg_().siteUrl + '/email/' + name + '?v=' + ASSET_VERSION_;
}

/**
 * "Unit available" alert. The subject puts the deciding facts first, short enough for a phone:
 *   "🏠 2 bed · $1,525 · Buckingham · Move-in Ready"   or   "… · For March 1st"
 * The full address goes in the preview line (the grey text shown next to the subject).
 * opts.dark: test only, sends a "what it looks like in dark mode" preview (see darkPreview_).
 * opts.kind / opts.simulate / opts.subjectPrefix: self-tests (see sendMail_). Returns which
 * channel sent it.
 */
function sendListingEmail_(sub, listing, opts) {
  opts = opts || {};
  var c = cfg_();
  var u = unitParts_(listing);
  // "1 bed/1 bath · $1,100 · Gatineau"
  var rooms = [
    listing.bedrooms ? listing.bedrooms + ' bed' : '',
    listing.bathrooms ? listing.bathrooms + ' bath' : '',
  ].filter(Boolean).join('/');
  var facts = [
    rooms,
    listing.price ? formatPrice_(listing.price) : '',
    listing.city || '',
  ].filter(Boolean).join(' · ') || u.title;
  var subject = opts.plainSubject
    // Test only (self-test "alert-to" with subject "plain"): no emoji, no price.
    ? 'New unit available: ' + u.title + ' (' + (u.when.now ? 'ready now' : u.when.short) + ')'
    : '🏠 ' + facts + ' · ' + (u.when.now ? 'Move-in Ready' : 'For ' + u.when.short);
  var preview = [u.title, listing.squareFootage ? listing.squareFootage + ' sqft' : '', 'Book a visit'].filter(Boolean).join(' · ');
  var heading = u.when.now ? 'A new unit just became available!' : 'A new unit will soon be available!';
  var intro = u.when.now
    ? 'It\'s ready to move in. Book a visit soon, good units go fast.'
    : 'Book a visit now to secure it before anyone else.';
  var introHtml = esc_(intro);

  var html = layout_(headerRow_(heading, introHtml) + u.rows, subscriberFooter_(sub), preview);
  opts = opts || {};
  var dark = opts.dark;
  return sendMail_({
    to: sub['Email'],
    subject: (opts.subjectPrefix || '') + (dark ? '[Dark mode preview] ' : '') + subject,
    htmlBody: dark ? darkPreview_(html) : html,
    body: heading + '\n' + intro + '\n\n' + u.text + footerText_(sub),
    name: c.senderName,
    replyTo: c.replyTo,
    unsubscribeUrl: unsubscribeUrl_(sub['Token']),
  }, opts.kind || 'alert', opts);
}

/**
 * "A friend shared this unit with you" email, sent when a visitor uses Share → Email on the
 * website. Same look as the alert; the sender's name appears in the From line and the title
 * (their note, if any, right under). One-time: the recipient is not subscribed to anything
 * (people who unsubscribed from alerts never get these).
 */
function sendShareEmail_(to, token, listing, fromName, note, opts) {
  opts = opts || {};
  var c = cfg_();
  var u = unitParts_(listing);
  var subject = fromName + ' shared a unit with you: ' + u.title;
  var heading = fromName + ' thought you might like this place!';

  // Their note as a chat bubble in italics, signed with their first name (orange top edge
  // like the website's pop-ups, little tail at the bottom left).
  var firstName = String(fromName).trim().split(/\s+/)[0];
  var noteRow = note
    ? '<tr><td align="center" style="padding:18px 24px 0">' +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">' +
      '<tr><td style="background:#fbe8d4;border-top:4px solid ' + BRAND_COLOR_ + ';border-radius:14px;padding:14px 18px;' +
      'text-align:left;font-family:' + FONT_ + ';font-size:15px;line-height:1.5;font-style:italic;color:#333">' +
      '“' + esc_(note).replace(/\n/g, '<br>') + '” —' + esc_(firstName) +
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
    .concat(note ? ['', '"' + note + '" —' + firstName] : [])
    .concat(['', u.text, '', 'Not quite what you\'re looking for? Get notified as soon as new units become available: ' + notifyUrl,
      '', '--', 'You received this one-time email because ' + fromName + ' shared this unit with you on ' + c.siteUrl + '.',
      '', senderText_()])
    .join('\n');

  return sendMail_({
    to: to,
    subject: (opts.subjectPrefix || '') + subject,
    htmlBody: layout_(headerRow_(heading, '') + noteRow + u.rows + notifyRow, footer),
    body: text,
    name: fromName + ' via ' + c.senderName,
    replyTo: c.replyTo,
  }, opts.kind || 'share', opts);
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
    shareRow_(url);

  var text = [title]
    .concat([availabilityLine, listing.shortKeyDescription, facts, price].filter(Boolean))
    .concat(['', 'View full details: ' + url, 'Book a visit: ' + url + '/book', '',
      'Know someone looking for a place? Share this listing with them: ' + url + '?share=open'])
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
 * "Know someone looking?" block: two icons that open the unit page's share window, on the
 * email form or on the full list (Copy link, Messenger, SMS, the phone's share sheet…).
 * Sharing works much better on the website than from inside an email.
 */
function shareRow_(url) {
  var items = [
    ['email', 'Email', url + '?share=email'],
    ['link', 'Share', url + '?share=open'],
  ];
  return (
    '<tr><td align="center" style="padding:28px 24px 22px;font-family:' + FONT_ + '">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>' +
    '<td align="center" style="border-top:1px solid #eeeeee;padding-top:22px;font-family:' + FONT_ + '">' +
    '<p style="margin:0 0 4px;font-size:16px;font-weight:bold;color:#222">Know someone looking for a place?</p>' +
    '<p style="margin:0 0 14px;font-size:14px;color:#555">Share this listing with a friend or family member:</p>' +
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center"><tr>' +
    items.map(function (i) {
      return '<td align="center" style="padding:0 12px">' +
        '<a href="' + esc_(i[2]) + '" title="' + esc_(i[1]) + '" style="text-decoration:none;color:#555">' +
        '<img src="' + esc_(asset_('share-' + i[0] + '.png')) + '" width="48" height="48" alt="' + esc_(i[1]) + '" ' +
        'style="display:block;margin:0 auto 6px;border:0;border-radius:50%">' +
        '<span style="font-family:' + FONT_ + ';font-size:13px;color:#555">' + esc_(i[1]) + '</span></a></td>';
    }).join('') +
    '</tr></table>' +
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

/**
 * Last lines of every email: replies go to REPLY_TO, so no email address is shown.
 * "Questions?" / "Just reply to this email." on two lines (+ the mailing address if set). The
 * website is already linked in the line above in every footer.
 */
function senderLine_(question) {
  var c = cfg_();
  return '<strong style="color:#555">' + esc_(question || 'Questions?') + '</strong><br>Just reply to this email.' +
    (c.mailingAddress ? '<br><br>' + esc_(c.mailingAddress) : '');
}

/** Plain-text version of senderLine_. */
function senderText_(question) {
  var c = cfg_();
  return (question || 'Questions?') + '\nJust reply to this email.' + (c.mailingAddress ? '\n\n' + c.mailingAddress : '');
}

function sendWelcomeEmail_(sub, opts) {
  opts = opts || {};
  var c = cfg_();
  // One short tip, for any email service: contacts are what keeps alerts in the main inbox.
  // Same look as the "Know someone looking for a place?" section of the alerts.
  var tipTitle = '🔔 Don\'t miss an alert 🔔';
  // Same warning as the website's windows. Marking it "Safe" and a reply are the strongest
  // "I know this sender" signals mail apps have (stronger than contacts, which few people
  // add). Replies go to REPLY_TO (rentals@stabl3.ca → your Gmail). **…** is shown in bold.
  var tip = '⚠️ Unfortunately, our emails are likely to land in **junk or spam**.\n' +
    'If this one did, mark it as **“Safe”** and reply **“hi”** to this email\n' +
    'so our alerts reach your main inbox.';
  var rows =
    headerRow_("You're on the list!", 'Thanks for signing up. We\'ll email you as soon as a STABL3 unit becomes ' +
      'available, so you can be among the first to book a visit.') +
    '<tr><td align="center" style="padding:22px 24px 0;font-family:' + FONT_ + '">' +
    button_(c.siteUrl + '/listings', 'Browse our listings') +
    '</td></tr>' +
    sectionRow_(tipTitle, tip);
  return sendMail_({
    to: sub['Email'],
    subject: (opts.subjectPrefix || '') + "You're on the STABL3 availability list",
    htmlBody: layout_(rows, subscriberFooter_(sub)),
    body: "You're on the list!\n\nThanks for signing up. We'll email you as soon as a STABL3 unit becomes " +
      'available.\n\nBrowse our listings: ' + c.siteUrl + '/listings\n\n' + tipTitle + '\n' +
      tip.replace(/\*\*/g, '') + footerText_(sub),
    name: c.senderName,
    replyTo: c.replyTo,
    unsubscribeUrl: unsubscribeUrl_(sub['Token']),
  }, opts.kind || 'welcome', opts);
}

/**
 * A section under a thin separator line: bold title + one grey line (+ optional HTML below,
 * e.g. buttons). Same look as "Know someone looking for a place?". Without text, just the title.
 * A line break (\n) in text starts a new line; **words** are shown in bold.
 */
function sectionRow_(title, text, extraHtml) {
  return (
    '<tr><td align="center" style="padding:28px 24px ' + (text ? '26px' : '18px') + ';font-family:' + FONT_ + '">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>' +
    '<td align="center" style="border-top:1px solid #eeeeee;padding-top:22px;font-family:' + FONT_ + '">' +
    '<p style="margin:0' + (text ? ' 0 10px' : (extraHtml ? ' 0 14px' : '')) + ';font-size:16px;font-weight:bold;color:#222">' +
    esc_(title) + '</p>' +
    (text ? '<p style="margin:0' + (extraHtml ? ' 0 14px' : '') + ';font-size:14px;line-height:1.6;color:#555">' +
      esc_(text).replace(/\*\*(.+?)\*\*/g, '<strong style="color:#222">$1</strong>').replace(/\n/g, '<br>') + '</p>' : '') +
    (extraHtml || '') +
    '</td></tr></table>' +
    '</td></tr>'
  );
}

/** The address unit alerts come from (what the welcome email asks people to add to contacts). */
function fromAddress_() {
  var c = cfg_();
  if (GMAIL_FIRST_.alert || !(c.resendKey && c.resendFrom)) return Session.getEffectiveUser().getEmail();
  return c.resendFrom;
}

/**
 * Wraps table rows (<tr>…</tr>) in the centered white card + footer. The card has the
 * STABL3 logo repeated very faintly in the background (transparent image, marks outlined in
 * white; apps that don't show background images simply show white).
 * Dark mode: nothing forces light colours, so inboxes in dark mode (Gmail's apps, Outlook)
 * can darken the email their usual way. The grey logo reads on both light and dark.
 */
function layout_(rows, footerHtml, preview) {
  var pattern = asset_('pattern.png');
  var cardBg =
    'background="' + esc_(pattern) + '" bgcolor="#ffffff" style="max-width:600px;background-color:#ffffff;' +
    'background-image:url(\'' + esc_(pattern) + '\');background-repeat:repeat;background-size:180px 180px;';
  return (
    // Preview line: hidden text that inboxes show next to the subject. The filler after it
    // stops the inbox from adding the start of the email after it.
    (preview
      ? '<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:#f4f4f4;opacity:0">' +
        esc_(preview) + new Array(40).join('&#847;&zwnj;&nbsp;') + '</div>'
      : '') +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f4f4f4">' +
    '<tr><td align="center" style="padding:24px 12px">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" align="center" ' + cardBg +
    'border-radius:16px;border-top:6px solid ' + BRAND_COLOR_ + ';text-align:center">' +
    rows +
    '</table>' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" align="center" style="max-width:600px">' +
    '<tr><td align="center" style="padding:16px 12px 0;font-family:' + FONT_ + ';font-size:12px;line-height:1.5;color:#777">' +
    footerHtml +
    '</td></tr></table>' +
    '</td></tr></table>' +
    // Invisible, different in every email: if Gmail still groups two of our emails (e.g. sent
    // through Gmail, which can't add the X-Entity-Ref-ID header), the footer isn't identical,
    // so Gmail doesn't fold it away behind "•••".
    '<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;' +
    'color:#f4f4f4;opacity:0">' + esc_(Utilities.getUuid()) + '</div>'
  );
}

/**
 * TEST ONLY: approximates how Gmail's phone apps show the email in dark mode (backgrounds
 * darkened, text lightened, photos and logos untouched), so you can check it from any inbox.
 */
function darkPreview_(html) {
  return html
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
    '\n\n' + senderText_();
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
// Sending: Resend first (from your @stabl3.ca address), this Gmail second
// ─────────────────────────────────────────────────────────────────────────────

var RESEND_LAST_CALL_ = 0; // Resend accepts about 2 requests a second

/**
 * Sends one email ({ to, subject, htmlBody, body, name, replyTo }, same as MailApp).
 * kind: 'alert' | 'welcome' | 'share' | 'health' | 'test' — how much of each channel's daily
 * allowance it may use (KEEP_). Returns { channel: 'resend' | 'gmail', id, notes }.
 * Throws an Error with .noCapacity when neither channel can send right now (the caller
 * decides: alerts wait in the Outbox, a share is refused).
 * opts.prefer = 'gmail': Gmail first (your own health alerts, so they arrive even if your
 * domain's email is the thing that's broken). Alerts and shares are Gmail first anyway
 * (GMAIL_FIRST_); self-tests pass opts.route ('alert' / 'share') to follow the same order.
 * opts.simulate (self-tests only): { resendFull, gmailFull, resendError }.
 */
function sendMail_(msg, kind, opts) {
  opts = opts || {};
  var sim = opts.simulate || {};
  var c = cfg_();
  var keep = KEEP_[kind] || 0;
  var notes = [];
  var gmailFirst = opts.prefer === 'gmail' || !!GMAIL_FIRST_[opts.route || kind];
  var order = gmailFirst ? ['gmail', 'resend'] : ['resend', 'gmail'];

  for (var i = 0; i < order.length; i++) {
    if (order[i] === 'resend') {
      if (!c.resendKey || !c.resendFrom) continue; // not set up: Gmail only
      if (sim.resendFull) { notes.push('Resend full (test)'); continue; }
      if (resendLeft_() <= keep) { notes.push('Resend: today\'s allowance used'); continue; }
      var r = sendViaResend_(msg, sim.resendError);
      if (r.ok) {
        logEmail_(kind, msg, 'resend', 'sent', r.id, notes.join('; '));
        return { channel: 'resend', id: r.id, notes: notes };
      }
      notes.push('Resend refused: ' + r.error);
      if (r.full) markResendFull_();
    } else {
      var left = sim.gmailFull ? 0 : MailApp.getRemainingDailyQuota();
      if (left <= keep) { notes.push(sim.gmailFull ? 'Gmail full (test)' : 'Gmail: today\'s allowance used'); continue; }
      try {
        // Gmail can't add custom headers, so no one-click unsubscribe button through this
        // channel (the unsubscribe link in the footer is still there).
        var gmailMsg = {};
        Object.keys(msg).forEach(function (k) { if (k !== 'unsubscribeUrl') gmailMsg[k] = msg[k]; });
        MailApp.sendEmail(gmailMsg);
      } catch (err) {
        logEmail_(kind, msg, 'gmail', 'error', '', notes.concat([String((err && err.message) || err)]).join('; '));
        throw err;
      }
      logEmail_(kind, msg, 'gmail', 'sent', '', notes.join('; '));
      return { channel: 'gmail', id: '', notes: notes };
    }
  }
  var e = new Error('no_capacity: ' + (notes.join('; ') || 'no channel'));
  e.noCapacity = true;
  e.notes = notes;
  throw e;
}

/** True when at least one channel can still send this kind of email today. */
function canSend_(kind) {
  var c = cfg_();
  var keep = KEEP_[kind] || 0;
  if (c.resendKey && c.resendFrom && resendLeft_() > keep) return true;
  return MailApp.getRemainingDailyQuota() > keep;
}

function sendViaResend_(msg, simulateError) {
  var c = cfg_();
  if (simulateError) return { ok: false, error: 'HTTP 401 (test: pretending the key was refused)' };
  var payload = {
    from: '"' + String(msg.name || c.senderName).replace(/["\\<>\r\n]/g, '') + '" <' + c.resendFrom + '>',
    to: [msg.to],
    subject: msg.subject,
    html: msg.htmlBody,
    text: msg.body,
  };
  if (msg.replyTo) payload.reply_to = msg.replyTo;
  // A unique ID per email: Gmail then never groups two of our emails into one conversation
  // (which hides the repeated footer behind "•••").
  payload.headers = { 'X-Entity-Ref-ID': Utilities.getUuid() };
  if (msg.unsubscribeUrl) {
    // Shows an "Unsubscribe" button at the top in Gmail, Yahoo, Apple Mail…: people use it
    // instead of "Report spam", which protects stabl3.ca's reputation.
    payload.headers['List-Unsubscribe'] = '<' + msg.unsubscribeUrl + '>';
    payload.headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click';
  }
  var res = resendApi_('post', '/emails', payload);
  if (res.code === 429 && !/quota/i.test(res.body.name || '')) { // too fast: wait a second, try once more
    Utilities.sleep(1100);
    res = resendApi_('post', '/emails', payload);
  }
  if (res.ok && res.body.id) {
    countResend_();
    return { ok: true, id: res.body.id };
  }
  return {
    ok: false,
    full: res.code === 429,
    error: 'HTTP ' + res.code + ' ' + [res.body.name, res.body.message].filter(Boolean).join(': ').slice(0, 160),
  };
}

function resendApi_(method, path, payload) {
  var wait = RESEND_LAST_CALL_ + 550 - Date.now();
  if (wait > 0) Utilities.sleep(wait);
  var options = {
    method: method,
    headers: { Authorization: 'Bearer ' + cfg_().resendKey },
    muteHttpExceptions: true,
  };
  if (payload) {
    options.contentType = 'application/json';
    options.payload = JSON.stringify(payload);
  }
  var res = UrlFetchApp.fetch('https://api.resend.com' + path, options);
  RESEND_LAST_CALL_ = Date.now();
  var body = {};
  try { body = JSON.parse(res.getContentText() || '{}'); } catch (err) {}
  var code = res.getResponseCode();
  return { ok: code >= 200 && code < 300, code: code, body: body || {} };
}

// Resend usage, counted here (UTC days, like Resend's limits).
function resendUsage_() {
  var p = PropertiesService.getScriptProperties();
  var day = Utilities.formatDate(new Date(), 'UTC', 'yyyy-MM-dd');
  var month = day.slice(0, 7);
  var d = String(p.getProperty('RESEND_COUNT_DAY') || '').split('|');
  var m = String(p.getProperty('RESEND_COUNT_MONTH') || '').split('|');
  return {
    day: d[0] === day ? Number(d[1]) || 0 : 0,
    month: m[0] === month ? Number(m[1]) || 0 : 0,
    full: p.getProperty('RESEND_FULL_DAY') === day,
    dayKey: day,
    monthKey: month,
  };
}

function resendLeft_() {
  var u = resendUsage_();
  if (u.full) return 0;
  return Math.max(0, Math.min(RESEND_DAILY_LIMIT_ - u.day, RESEND_MONTHLY_LIMIT_ - u.month));
}

function countResend_() {
  var u = resendUsage_();
  var p = PropertiesService.getScriptProperties();
  p.setProperty('RESEND_COUNT_DAY', u.dayKey + '|' + (u.day + 1));
  p.setProperty('RESEND_COUNT_MONTH', u.monthKey + '|' + (u.month + 1));
}

/** Resend answered "over quota": stop trying it until tomorrow (UTC). */
function markResendFull_() {
  PropertiesService.getScriptProperties().setProperty('RESEND_FULL_DAY', resendUsage_().dayKey);
}

/** One row per email in the "Email Log" tab. Never stops an email from going out. */
function logEmail_(kind, msg, channel, result, resendId, note) {
  try {
    appendRows_(readTable_(EMAIL_LOG), [{
      'Time': new Date(),
      'Kind': kind,
      'To': msg.to,
      'Subject': safeCell_(String(msg.subject || '').slice(0, 200)),
      'Channel': channel,
      'Result': result,
      'Resend ID': resendId || '',
      'Note': safeCell_(String(note || '').slice(0, 300)),
    }]);
  } catch (err) {
    console.warn('Email Log not written: ' + err);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Email health check (every hour, set up by setup())
// ─────────────────────────────────────────────────────────────────────────────

var CHECK_LABEL_ = 'STABL3-checks'; // Gmail label for the delivery checks and handled bounces
var CANARY_SUBJECT_ = 'STABL3 delivery check ';
var CANARY_HOUR_ = 7;      // the daily delivery check goes out after 7 a.m.…
var CANARY_WAIT_MIN_ = 45; // …and must reach this Gmail within 45 minutes
var SUMMARY_DAY_ = 1;      // Monday report…
var SUMMARY_HOUR_ = 8;     // …after 8 a.m.

/** Hourly trigger. */
function emailHealthCheck() {
  runHealthCheck_(false);
}

/**
 * Looks for anything stopping emails from arriving and emails you (REPORT_TO) when it finds
 * a problem; each problem is reported once. Also sends the daily delivery check and the
 * Monday report. forceReport (test page): email the report now, problems or not.
 */
function runHealthCheck_(forceReport) {
  var props = PropertiesService.getScriptProperties();
  var now = new Date();
  var problems = [];
  var canary = { status: 'not run' };
  var steps = [
    function () { problems = problems.concat(checkResendDeliveries_()); },
    function () { canary = runCanary_(false); problems = problems.concat(canary.problems || []); },
    function () { problems = problems.concat(checkGmailBounces_()); },
    function () { problems = problems.concat(checkQueues_(props, now)); },
  ];
  steps.forEach(function (step) {
    try { step(); } catch (err) { problems.push('Part of the check could not run: ' + ((err && err.message) || err)); }
  });

  var cap = capacity_();
  if (cap.resend.configured && cap.resend.usedMonth >= RESEND_MONTHLY_LIMIT_ * 0.8 &&
      props.getProperty('RESEND_80_WARNED') !== cap.resend.monthKey) {
    props.setProperty('RESEND_80_WARNED', cap.resend.monthKey);
    problems.push('Resend: ' + cap.resend.usedMonth + ' of its 3,000 free emails used this month. After that, ' +
      'Gmail takes over (100 a day).');
  }
  props.setProperty('LAST_HEALTH_CHECK', now.toISOString());

  var weekly = summaryDue_(props, now);
  var sent = null;
  if (problems.length || weekly || forceReport) sent = sendHealthReport_(problems, canary, cap, weekly, forceReport);
  return { ok: true, problems: problems, canary: canary, capacity: cap, reportSent: !!sent, reportChannel: sent && sent.channel };
}

/** Emails sent through Resend: delivered, or bounced / marked as spam? */
function checkResendDeliveries_() {
  if (!cfg_().resendKey) return [];
  var t = readTable_(EMAIL_LOG);
  var problems = [];
  var checked = 0;
  var tooOld = Date.now() - 3 * 86400000;
  var tooNew = Date.now() - 5 * 60000;
  t.rows.forEach(function (r) {
    if (checked >= 60 || !r['Resend ID']) return;
    var was = String(r['Delivery'] || '');
    if (was && !/^(sent|queued|scheduled|delivery_delayed)$/.test(was)) return; // already final
    var time = new Date(r['Time']).getTime();
    if (!(time > tooOld && time < tooNew)) return;
    checked++;
    var res = resendApi_('get', '/emails/' + encodeURIComponent(r['Resend ID']));
    if (!res.ok) return;
    var ev = String(res.body.last_event || '');
    if (!ev || ev === was) return;
    if (/bounced|complained|failed/.test(ev)) {
      var removed = stopEmailing_(r['To'], ev, r['Kind']);
      problems.push('The ' + r['Kind'] + ' email to ' + r['To'] + ' ("' + r['Subject'] + '") ' +
        (ev === 'bounced' ? 'bounced: the address doesn\'t exist or refused it.'
          : ev === 'complained' ? 'was marked as spam by the person.' : 'could not be delivered (' + ev + ').') +
        (removed ? ' They were taken off the list.' : ''));
      updateRow_(t, r, { 'Delivery': ev + ' (reported)' });
    } else {
      updateRow_(t, r, { 'Delivery': ev });
    }
  });
  return problems;
}

/** A subscriber whose alert bounced or who marked it as spam is never emailed again. */
function stopEmailing_(email, ev, kind) {
  if (kind !== 'alert' && kind !== 'welcome') return false;
  var t = readTable_(SUBSCRIBERS);
  var row = t.rows.filter(function (r) {
    return String(r['Email']).toLowerCase() === String(email).toLowerCase() && r['Status'] === 'subscribed';
  })[0];
  if (!row) return false;
  updateRow_(t, row, { 'Status': ev === 'complained' ? 'unsubscribed' : 'bounced', 'Unsubscribed At': new Date() });
  return true;
}

/**
 * Daily delivery check, two emails from RESEND_FROM through Resend, then looked for in this
 * Gmail (Spam included) and filed away under the label STABL3-checks:
 *   direct     → straight to REPORT_TO: the same path as emails to subscribers and
 *                prospects. Landing in Spam here is a real warning.
 *   forwarded  → to CANARY_TO (an address on your domain): proves that mail sent to
 *                @stabl3.ca reaches you (GoDaddy settings → ImprovMX → Gmail). Your Gmail
 *                filter keeps @stabl3.ca mail out of Spam, so only "missing" matters here.
 * Each problem is reported once, when the check finishes. force: send a new one now.
 */
function runCanary_(force) {
  var c = cfg_();
  if (!c.resendKey || !c.resendFrom) return { status: 'not set up yet (needs RESEND_API_KEY and RESEND_FROM)', problems: [] };
  var props = PropertiesService.getScriptProperties();
  var st = JSON.parse(props.getProperty('CANARY_STATE') || '{}');
  if (st.result === 'pending' && !st.routes) st.result = 'replaced'; // one from before the two-route check
  var now = new Date();
  var tz = Session.getScriptTimeZone();
  var today = Utilities.formatDate(now, tz, 'yyyy-MM-dd');
  var problems = [];
  var sentAt = st.sentAt ? Utilities.formatDate(new Date(st.sentAt), tz, 'MMM d, h:mm a') : '';

  if (st.result === 'pending') {
    var minutes = Math.round((now - new Date(st.sentAt)) / 60000);
    Object.keys(st.routes).forEach(function (route) {
      if (st.routes[route] !== 'pending') return;
      var found = findCanary_(st.id, route);
      if (found) st.routes[route] = found.spam ? 'spam' : 'ok';
      else if (minutes > CANARY_WAIT_MIN_) st.routes[route] = 'missing';
      // Report the moment a route ends badly (so once).
      if (route === 'direct' && st.routes[route] === 'spam') {
        problems.push('The delivery check sent from ' + c.resendFrom + ' straight to this Gmail (' + sentAt +
          ') landed in Spam. Your emails to subscribers and prospects may be going to spam too.');
      } else if (route === 'direct' && st.routes[route] === 'missing') {
        problems.push('The delivery check sent from ' + c.resendFrom + ' straight to this Gmail (' + sentAt +
          ') never arrived. Resend or stabl3.ca\'s settings at GoDaddy may be blocking your emails.');
      } else if (route === 'forwarded' && st.routes[route] === 'missing') {
        problems.push('The delivery check sent to ' + c.canaryTo + ' (' + sentAt + ') never reached this Gmail. ' +
          'Mail to @stabl3.ca (like rentals@) may not be reaching you: check ImprovMX and stabl3.ca\'s settings at GoDaddy.');
      } else if (route === 'forwarded' && st.routes[route] === 'spam') {
        problems.push('The delivery check sent to ' + c.canaryTo + ' landed in Spam: the Gmail filter that keeps ' +
          '@stabl3.ca mail out of Spam may be missing.');
      }
    });
    st.result = canaryOverall_(st.routes);
    if (st.result !== 'pending') {
      st.minutes = minutes;
      var hist = JSON.parse(props.getProperty('CANARY_HISTORY') || '[]');
      hist.push({ day: st.day, result: st.result });
      props.setProperty('CANARY_HISTORY', JSON.stringify(hist.slice(-14)));
    }
    props.setProperty('CANARY_STATE', JSON.stringify(st));
  }

  var hour = Number(Utilities.formatDate(now, tz, 'H'));
  if (st.result !== 'pending' && (force || (st.day !== today && hour >= CANARY_HOUR_))) {
    var id = Utilities.getUuid().slice(0, 8);
    var targets = { direct: reportTo_() };
    if (c.canaryTo) targets.forwarded = c.canaryTo;
    var routes = {};
    Object.keys(targets).forEach(function (route) {
      var text = 'Automatic delivery check from your website\'s email system (' + route + '). Nothing to do: ' +
        'it is filed away automatically under the label ' + CHECK_LABEL_ + '.';
      var r = sendViaResend_({
        to: targets[route],
        subject: CANARY_SUBJECT_ + id + ' ' + route,
        body: text,
        htmlBody: '<p>' + esc_(text) + '</p>',
        name: c.senderName + ' checks',
      });
      routes[route] = r.ok ? 'pending' : 'not sent';
      if (!r.ok) problems.push('Resend refused the delivery check (' + route + '): ' + r.error);
    });
    st = { id: id, day: today, sentAt: now.toISOString(), routes: routes, result: canaryOverall_(routes) };
    props.setProperty('CANARY_STATE', JSON.stringify(st));
  }
  return { status: canaryStatus_(st, now), problems: problems, id: st.id };
}

/** One word for both routes: pending while any is pending, else ok, or the worst outcome. */
function canaryOverall_(routes) {
  var v = Object.keys(routes).map(function (k) { return routes[k]; });
  if (v.indexOf('pending') >= 0) return 'pending';
  var bad = ['not sent', 'missing', 'spam'].filter(function (b) { return v.indexOf(b) >= 0; })[0];
  return bad || 'ok';
}

function canaryStatus_(st, now) {
  if (!st || !st.result) return 'none yet';
  if (!st.routes) return st.result;
  var parts = Object.keys(st.routes).map(function (k) { return k + ': ' + st.routes[k]; }).join(', ');
  if (st.result === 'pending') {
    return 'sent ' + Math.round((now - new Date(st.sentAt)) / 60000) + ' min ago (' + parts + ')';
  }
  return (st.result === 'ok' ? 'arrived' : st.result) + ' (' + parts + ')';
}

function findCanary_(id, route) {
  var threads = GmailApp.search('subject:"' + CANARY_SUBJECT_ + id + ' ' + route + '" in:anywhere newer_than:2d', 0, 5);
  if (!threads.length) return null;
  var th = threads[0];
  var spam = th.isInSpam();
  th.addLabel(checkLabel_());
  th.markRead();
  if (!spam) th.moveToArchive();
  return { spam: spam };
}

/** Gmail's "could not deliver" replies (bounces of emails sent through Gmail). Once each. */
function checkGmailBounces_() {
  var label = checkLabel_();
  var threads = GmailApp.search('from:(mailer-daemon OR postmaster) newer_than:2d -label:' + CHECK_LABEL_, 0, 20);
  return threads.map(function (th) {
    th.addLabel(label);
    return 'Gmail could not deliver an email ("' + th.getFirstMessageSubject() + '", ' +
      Utilities.formatDate(th.getLastMessageDate(), Session.getScriptTimeZone(), 'MMM d, h:mm a') +
      '). Details in the stabl3.rental inbox, label ' + CHECK_LABEL_ + '.';
  });
}

function checkLabel_() {
  return GmailApp.getUserLabelByName(CHECK_LABEL_) || GmailApp.createLabel(CHECK_LABEL_);
}

/** Alerts waiting too long, and sending errors since the last check. */
function checkQueues_(props, now) {
  var problems = [];
  var since = new Date(props.getProperty('LAST_HEALTH_CHECK') || 0);
  var tz = Session.getScriptTimeZone();

  var outbox = readTable_(OUTBOX).rows;
  var waiting = outbox.filter(function (r) { return !r['Result']; });
  if (waiting.length) {
    var oldest = new Date(Math.min.apply(null, waiting.map(function (r) { return new Date(r['Queued At']).getTime(); })));
    var lastWarn = new Date(props.getProperty('STUCK_WARNED_AT') || 0);
    if (now - oldest > 3 * 3600000 && now - lastWarn > 12 * 3600000) {
      props.setProperty('STUCK_WARNED_AT', now.toISOString());
      problems.push(waiting.length + ' alert email(s) have been waiting since ' +
        Utilities.formatDate(oldest, tz, 'MMM d, h:mm a') + '. Usually the day\'s email allowance is used up; ' +
        'they go out by themselves when it refreshes.');
    }
  }
  var errs = outbox.filter(function (r) {
    return /^error/.test(String(r['Result'])) && new Date(r['Processed At']) > since;
  });
  if (errs.length) {
    problems.push(errs.length + ' alert email(s) failed since the last check, e.g. to ' + errs[0]['Email'] + ': ' +
      errs[0]['Result']);
  }
  var shareErrs = readTable_(SHARES).rows.filter(function (r) {
    return /^error/.test(String(r['Result'])) && new Date(r['Sent At']) > since;
  });
  if (shareErrs.length) problems.push(shareErrs.length + ' shared-unit email(s) failed: ' + shareErrs[0]['Result']);
  var visits = readTable_(VISITS).rows;
  var visitsWaiting = visits.filter(function (r) {
    return r['Owner Email'] === 'waiting' && now - new Date(r['Received At']) > 30 * 60000;
  });
  var lastVisitWarn = new Date(props.getProperty('VISIT_WARNED_AT') || 0);
  if (visitsWaiting.length && now - lastVisitWarn > 6 * 3600000) {
    props.setProperty('VISIT_WARNED_AT', now.toISOString());
    problems.push(visitsWaiting.length + ' visit request(s) couldn\'t be emailed to you yet (oldest: ' +
      visitsWaiting[0]['Applicant Email'] + ' for ' + String(visitsWaiting[0]['Listing']).replace(/^'/, '') +
      '). They are saved in the Visit Requests tab.');
  }
  var visitErrs = visits.filter(function (r) {
    return (/^error/.test(String(r['Owner Email'])) || /^error/.test(String(r['Confirmation']))) &&
      new Date(r['Received At']) > since;
  });
  if (visitErrs.length) {
    problems.push(visitErrs.length + ' visit request email(s) failed, e.g. ' + visitErrs[0]['Applicant Email'] + ': ' +
      (/^error/.test(String(visitErrs[0]['Owner Email'])) ? visitErrs[0]['Owner Email'] : visitErrs[0]['Confirmation']) +
      '. The requests are saved in the Visit Requests tab.');
  }
  var logErrs = readTable_(EMAIL_LOG).rows.filter(function (r) {
    return r['Result'] === 'error' && new Date(r['Time']) > since;
  });
  if (logErrs.length) {
    problems.push(logErrs.length + ' email(s) refused by Gmail since the last check, e.g. "' + logErrs[0]['Subject'] +
      '": ' + logErrs[0]['Note']);
  }
  return problems;
}

function summaryDue_(props, now) {
  var tz = Session.getScriptTimeZone();
  if (Number(Utilities.formatDate(now, tz, 'u')) !== SUMMARY_DAY_) return false;
  if (Number(Utilities.formatDate(now, tz, 'H')) < SUMMARY_HOUR_) return false;
  var week = Utilities.formatDate(now, tz, "YYYY-'W'ww");
  if (props.getProperty('SUMMARY_WEEK') === week) return false;
  props.setProperty('SUMMARY_WEEK', week);
  return true;
}

function capacity_() {
  var c = cfg_();
  var u = resendUsage_();
  return {
    resend: {
      configured: !!(c.resendKey && c.resendFrom),
      from: c.resendFrom,
      usedToday: u.day,
      usedMonth: u.month,
      leftToday: c.resendKey && c.resendFrom ? resendLeft_() : 0,
      fullToday: u.full,
      monthKey: u.monthKey,
    },
    gmail: { left: MailApp.getRemainingDailyQuota() },
  };
}

function reportTo_() {
  return cfg_().reportTo || Session.getEffectiveUser().getEmail();
}

/** The email you get: problems (or "all good"), allowances, and the last 7 days. */
function sendHealthReport_(problems, canary, cap, weekly, forced) {
  var tz = Session.getScriptTimeZone();
  var weekAgo = Date.now() - 7 * 86400000;
  var log = readTable_(EMAIL_LOG).rows.filter(function (r) { return new Date(r['Time']).getTime() > weekAgo; });
  var count = function (f) { return log.filter(f).length; };
  var kinds = ['visit', 'alert', 'welcome', 'share', 'health', 'test'];
  var hist = JSON.parse(PropertiesService.getScriptProperties().getProperty('CANARY_HISTORY') || '[]').slice(-7);
  var subs = readTable_(SUBSCRIBERS).rows.filter(function (r) { return r['Status'] === 'subscribed'; }).length;
  var waiting = readTable_(OUTBOX).rows.filter(function (r) { return !r['Result']; }).length;

  var lines = [
    ['Subscribers', String(subs)],
    ['Alerts waiting to be sent', String(waiting)],
    ['Resend (' + (cap.resend.configured ? cap.resend.from : 'not set up') + ')',
      cap.resend.configured ? cap.resend.usedToday + ' sent today, ' + cap.resend.usedMonth + ' of 3,000 this month' : '—'],
    ['Gmail', cap.gmail.left + ' of 100 left today'],
    ['Daily delivery check', canary.status + (hist.length ? ' · last 7: ' + hist.map(function (h) {
      return h.result === 'ok' ? '✓' : '✗';
    }).join('') : '')],
    ['Last 7 days', kinds.map(function (k) {
      var n = count(function (r) { return r['Kind'] === k && r['Result'] === 'sent'; });
      return n ? n + ' ' + k : '';
    }).filter(Boolean).join(', ') || 'no emails'],
    ['  through Resend / Gmail', count(function (r) { return r['Channel'] === 'resend' && r['Result'] === 'sent'; }) + ' / ' +
      count(function (r) { return r['Channel'] === 'gmail' && r['Result'] === 'sent'; })],
    ['  delivered / bounced / spam', count(function (r) { return /^delivered/.test(r['Delivery']); }) + ' / ' +
      count(function (r) { return /^bounced/.test(r['Delivery']); }) + ' / ' +
      count(function (r) { return /^complained/.test(r['Delivery']); }) + ' (Resend only)'],
  ];
  var subject = problems.length
    ? '⚠️ STABL3 email: ' + problems.length + ' problem' + (problems.length > 1 ? 's' : '') + ' found'
    : (weekly ? 'STABL3 email weekly check: all good' : 'STABL3 email check: all good') + (forced ? ' (test)' : '');
  var html =
    '<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#222;max-width:600px">' +
    '<h2 style="margin:0 0 12px;color:' + (problems.length ? '#b3261e' : '#2e7d32') + '">' +
    (problems.length ? 'Something needs a look' : 'All good') + '</h2>' +
    (problems.length
      ? '<ol style="padding-left:20px">' + problems.map(function (p) { return '<li style="margin-bottom:8px">' + esc_(p) + '</li>'; }).join('') + '</ol>'
      : '<p>No blocked or failed emails found.</p>') +
    '<table cellpadding="6" cellspacing="0" style="border-collapse:collapse;margin-top:12px">' +
    lines.map(function (l) {
      return '<tr><td style="border-bottom:1px solid #eee;color:#555">' + esc_(l[0]) + '</td>' +
        '<td style="border-bottom:1px solid #eee">' + esc_(l[1]) + '</td></tr>';
    }).join('') + '</table>' +
    '<p style="color:#777;font-size:12px;margin-top:16px">Checked ' + Utilities.formatDate(new Date(), tz, 'MMM d, h:mm a') +
    '. Every email is listed in the Email Log tab of the notification sheet. You get this report every Monday; ' +
    'if a Monday passes without it, the checks themselves have stopped.</p></div>';
  var text = (problems.length ? 'Something needs a look:\n- ' + problems.join('\n- ') : 'All good.') + '\n\n' +
    lines.map(function (l) { return l[0] + ': ' + l[1]; }).join('\n');
  try {
    return sendMail_({ to: reportTo_(), subject: subject, htmlBody: html, body: text, name: 'STABL3 email check' },
      'health', { prefer: 'gmail' });
  } catch (err) {
    console.error('Health report not sent: ' + err);
    return null;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Self-tests (website /test page on your computer → src/setupProxy.js → here)
// Every test email goes to you (REPORT_TO), never to anyone else.
// ─────────────────────────────────────────────────────────────────────────────

// Unit alerts go Resend first, then Gmail.
var SELFTEST_SCENARIOS_ = {
  'alert-auto': { label: 'normal' },
  'alert-resend-full': { label: 'Resend full, Gmail takes over', simulate: { resendFull: true } },
  'alert-gmail-full': { label: 'Gmail full, Resend only', simulate: { gmailFull: true } },
  'alert-both-full': { label: 'both full, waits', simulate: { resendFull: true, gmailFull: true } },
  'alert-resend-error': { label: 'Resend refuses, Gmail takes over', simulate: { resendError: true } },
};

function handleSelfTest_(body) {
  if (!SELFTEST_KEY_SHA256_ || sha256Hex_(String(body.key || '')) !== SELFTEST_KEY_SHA256_) {
    return { ok: false, error: 'unauthorized' };
  }
  var scenario = String(body.scenario || '');
  if (scenario === 'status') return { ok: true, status: statusSnapshot_() };

  var cache = CacheService.getScriptCache();
  var dayKey = 'selftest:' + Utilities.formatDate(new Date(), 'UTC', 'yyyyMMdd');
  var n = Number(cache.get(dayKey) || 0);
  if (n >= SELFTEST_MAX_PER_DAY_) return { ok: false, error: 'rate_limited' };
  cache.put(dayKey, String(n + 1), 21600);

  var me = reportTo_();
  var sub = { Email: me, Token: '00000000-0000-0000-0000-000000000000' };
  var sc = SELFTEST_SCENARIOS_[scenario];
  try {
    var sent;
    if (sc) {
      sent = sendListingEmail_(sub, sampleListing_(), {
        kind: 'test', route: 'alert', simulate: sc.simulate || {}, subjectPrefix: '[Test: ' + sc.label + '] ',
      });
    } else if (scenario === 'alert-to') {
      // One unit alert exactly as subscribers get it (no "[Test]" in the subject), to an address
      // you give: to see which inbox tab it lands in elsewhere. Key-protected like every test.
      var to = String(body.to || '').trim().toLowerCase();
      if (to.length > 254 || !EMAIL_RE.test(to)) return { ok: false, error: 'invalid_email' };
      me = to;
      sent = sendListingEmail_({ Email: to, Token: sub.Token }, sampleListing_(), {
        kind: 'test', route: 'alert', plainSubject: body.subject === 'plain',
      });
    } else if (scenario === 'share-to') {
      // One "X shared a unit with you" email to an address you give, sent directly (the
      // website's 6-hour "already sent to this person" rule doesn't apply). Inbox-tab tests.
      var shareTo = String(body.to || '').trim().toLowerCase();
      if (shareTo.length > 254 || !EMAIL_RE.test(shareTo)) return { ok: false, error: 'invalid_email' };
      me = shareTo;
      sent = sendShareEmail_(shareTo, sub.Token, sampleListing_(), 'STABL3 Test',
        'Test from the STABL3 website, please ignore.', { kind: 'test', route: 'share' });
    } else if (scenario === 'welcome') {
      sent = sendWelcomeEmail_(sub, { kind: 'test', subjectPrefix: '[Test] ' });
    } else if (scenario === 'share') {
      sent = sendShareEmail_(me, sub.Token, sampleListing_(), 'Marie Tremblay',
        'Saw this and thought of you, it is close to your work!', { kind: 'test', route: 'share', subjectPrefix: '[Test] ' });
    } else if (scenario === 'visit') {
      // A sample visit request through the real path (saved in Visit Requests as "[Test]");
      // both emails come to you.
      var l = sampleListing_();
      return handleVisit_({
        listingId: l.sys.id, listingTitle: l.title, email: me, applicantName: 'Test Person', moveIn: '2027-02-01',
        language: 'en',
        fields: {
          'Listing': l.title, 'Applicant Email': me, 'Requested Move-In': 'Monday, February 1, 2027',
          'Reason for the Move': 'Test of the website\'s visit requests', 'Total Occupants': '2',
          'Occupants': '\n  - Myself: 1\n  - Spouse/Partner: 1',
          'Lease Holders': '\n  1. Tenant: Test Person\n     Occupation: Nurse',
          'Animals': 'None', 'Any Smokers?': 'No', 'Additional Notes': '(none)',
        },
      }, { test: true });
    } else if (scenario === 'canary') {
      return { ok: true, canary: runCanary_(true) };
    } else if (scenario === 'canary-check') {
      return { ok: true, canary: runCanary_(false) };
    } else if (scenario === 'health') {
      return runHealthCheck_(true);
    } else {
      return { ok: false, error: 'unknown_scenario' };
    }
    return { ok: true, to: me, sent: sent };
  } catch (err) {
    if (err && err.noCapacity) return { ok: true, to: me, sent: { channel: 'none', waiting: true, notes: err.notes } };
    return { ok: false, error: String((err && err.message) || err).slice(0, 300) };
  }
}

function statusSnapshot_() {
  var c = cfg_();
  var props = PropertiesService.getScriptProperties();
  return {
    capacity: capacity_(),
    alertsWaiting: readTable_(OUTBOX).rows.filter(function (r) { return !r['Result']; }).length,
    subscribers: readTable_(SUBSCRIBERS).rows.filter(function (r) { return r['Status'] === 'subscribed'; }).length,
    canary: JSON.parse(props.getProperty('CANARY_STATE') || '{}'),
    canaryTo: c.canaryTo,
    reportTo: reportTo_(),
    replyTo: c.replyTo,
    lastHealthCheck: props.getProperty('LAST_HEALTH_CHECK') || '',
    healthCheckScheduled: ScriptApp.getProjectTriggers().some(function (t) {
      return t.getHandlerFunction() === 'emailHealthCheck';
    }),
  };
}

function sampleListing_() {
  var items = (contentfulQuery_(ALL_LISTINGS_QUERY).listingCollection || {}).items || [];
  var pick = items.filter(function (l) { return l && !l.rented; })[0] || items[0];
  if (!pick) throw new Error('No listings found in Contentful.');
  return fetchListing_(pick.sys.id);
}

function sha256Hex_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}

// ─────────────────────────────────────────────────────────────────────────────
// One-time setup & maintenance (run these from the Apps Script editor)
// ─────────────────────────────────────────────────────────────────────────────

/** Run once after pasting the code and setting the Script Properties. Safe to re-run. */
function setup() {
  [SUBSCRIBERS, LISTINGS, OUTBOX, SHARES, EMAIL_LOG, VISITS].forEach(getSheet_);

  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('WEBHOOK_KEY')) {
    props.setProperty('WEBHOOK_KEY', Utilities.getUuid().replace(/-/g, ''));
    CFG_CACHE_ = null;
  }

  var count = seedListings_();
  console.log('Recorded ' + count + ' existing listings (nobody was emailed).');

  var handlers = ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction(); });
  if (handlers.indexOf('processOutbox') < 0) ScriptApp.newTrigger('processOutbox').timeBased().everyMinutes(10).create();
  if (handlers.indexOf('emailHealthCheck') < 0) ScriptApp.newTrigger('emailHealthCheck').timeBased().everyHours(1).create();
  console.log('Email sender runs every 10 minutes, the email health check every hour.');

  checkLabel_(); // Gmail label for the checks (also makes Google ask for the Gmail permission now)

  var c = cfg_();
  if (!c.resendKey || !c.resendFrom) console.log('Resend is not set up: emails go through Gmail only (100 a day).');
  if (!c.canaryTo) console.log('CANARY_TO is not set: the daily delivery check tests direct delivery only, not forwarding.');
  if (!c.mailingAddress) console.warn('MAILING_ADDRESS is not set — add it before going live (required by CASL).');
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
    resendKey: p.RESEND_API_KEY || '',
    resendFrom: p.RESEND_FROM || '',
    canaryTo: p.CANARY_TO || '',
    reportTo: p.REPORT_TO || '',
    visitsTo: p.VISITS_TO || '',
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
  } else {
    // A column added to the code later: added at the end of an existing tab.
    var have = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0].map(String);
    var missing = def.headers.filter(function (h) { return have.indexOf(h) < 0; });
    if (missing.length) {
      sh.getRange(1, have.length + 1, 1, missing.length).setValues([missing]).setFontWeight('bold');
    }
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
