# Get Notified — email alerts when a unit becomes available

Visitors click **Get Notified** on stabl3.ca and leave their email. When you
publish a listing in Contentful that is **not rented** (a brand-new unit, or one
that was rented before), everyone on the list gets an email with the unit's
photo, price, and links to view it and book a visit.

Everything runs on free Google tools under the **stabl3.rental@gmail.com**
account:

| Piece | What it does |
| --- | --- |
| Google Sheet | Holds the subscriber list (tab **Subscribers**), each listing's last known state (**Listings**), and every email queued or sent (**Outbox**). |
| Apps Script (`Code.gs`) | Receives sign-ups from the website and webhooks from Contentful, and sends the emails through Gmail. |
| Contentful webhook | Tells the script each time a listing is published. |

## One-time setup (about 15 minutes)

### 1. Create the Sheet and paste the script

1. Sign in to Google as **stabl3.rental@gmail.com**. Emails are sent from the
   account that owns the script.
2. Create a new Google Sheet named **STABL3 – Get Notified**.
3. In the Sheet: **Extensions → Apps Script**.
4. Delete the sample code, paste in all of [`Code.gs`](Code.gs), rename the
   project **STABL3 Get Notified**, and click **Save**.

### 2. Add the settings

In the Apps Script editor: **Project Settings** (gear icon) → **Script
Properties** → **Add script property**:

| Property | Value |
| --- | --- |
| `CONTENTFUL_SPACE_ID` | Same as `REACT_APP_CONTENTFUL_SPACE_ID` in your `.env.local` |
| `CONTENTFUL_TOKEN` | Same as `REACT_APP_CONTENTFUL_TOKEN` in your `.env.local` |
| `MAILING_ADDRESS` | A postal address for STABL3 (a PO box is fine). Canada's anti-spam law (CASL) requires one in every email. |

Optional: `SITE_URL` (default `https://stabl3.ca`), `SENDER_NAME` (default
`STABL3`), `REPLY_TO` (default `stabl3.rental@gmail.com`), and
`SEND_WELCOME_EMAIL` (set to `false` to skip the "you're on the list" email).

If **Extensions → Apps Script** shows "Sorry, unable to open the file" (a Google
bug when several Google accounts are signed in), create the project at
`script.google.com/u/<n>/home` instead and add `SPREADSHEET_ID` = the long ID
in the Sheet's URL, so the script knows which Sheet to use.

### 3. Run `setup`

In the **Editor**, choose `setup` in the function dropdown and click **Run**.
Google asks for permission the first time: **Review permissions** → choose the
account → **Advanced** → **Go to STABL3 Get Notified (unsafe)** → **Allow**.
That warning is normal for a script you wrote yourself.

`setup` creates the three tabs, records your current listings **without
emailing anyone**, and starts the email sender (it runs every 10 minutes).

### 4. Deploy it as a web app

1. **Deploy → New deployment** → gear icon → **Web app**.
2. **Execute as:** Me. **Who has access:** Anyone.
3. Click **Deploy** and copy the **Web app URL** (it ends in `/exec`).
4. Back in **Project Settings → Script Properties**, add `WEB_APP_URL` with that URL.

### 5. Connect Contentful

1. In the editor, run `showWebhookUrl` and copy the URL from the execution log.
   It looks like `…/exec?action=contentful&key=…`. Keep the key private.
2. In Contentful: **Settings → Webhooks → Add Webhook**.
   - **URL:** `POST` + the URL you copied
   - **Triggers:** *Select specific triggering events* → tick **Entry → Publish** only
   - **Filters (optional):** Content Type ID *equals* `listing`
   - Leave the payload as the default, and **Save**.

Contentful's activity log may show the call as a `302` response. That is
normal for Google web apps, and the script has already done its work by then.

### 6. Connect the website

Put the Web app URL in `src/constants.ts`:

```ts
NOTIFY_API: "https://script.google.com/macros/s/…/exec",
```

This URL is not a secret: it is meant to be called from the website. Until it is
set, the Get Notified form opens a pre-filled email to STABL3 instead.

## Testing

- **Preview the emails without sending anything:** with `npm start` running, open
  http://localhost:3000/preview.html?source=emails (also linked from /test).
  It shows the alert, shared and welcome emails in phone, tablet and computer
  frames, light or dark, with the subject and preview line, built from your
  local `Code.gs` each time you reload. Add `&listing=<listingId>` for a specific
  unit. Without the dev server: `npm run preview:emails` writes the same emails
  to files and opens them (`npm run preview:emails -- <listingId>` for a unit).
- **Preview the website states:** with `npm start` running, open
  http://localhost:3000/test to switch between "some / all / no units
  available" on your computer only.
- **Sample email:** run `sendTestEmail` in the editor. It sends you an alert
  for one of your listings.
- **Sign-up:** use Get Notified on the site (localhost works). A row appears in
  **Subscribers**, and you get the welcome email.
- **Full flow:** in Contentful, publish a unit as *rented*, then untick *rented*
  and publish again. A row for each subscriber appears in **Outbox**, and the
  email goes out 30 to 40 minutes later (alerts wait 30 minutes after publishing,
  `ALERT_DELAY_MIN_` in Code.gs, so you can still fix the listing or let the French
  land first).
- **Email system tests:** http://localhost:3000/test → **5. Email system tests**.
  One button per situation (normal, Resend full, Gmail full, both full, Resend
  refusing, welcome, share, full delivery check, health report). Test emails
  only go to you, with the situation in the subject. The dev server adds the
  key from `.env.local` (`NOTIFY_SELFTEST_KEY`); only its SHA-256 fingerprint
  is in `Code.gs`. Max 40 tests a day.

## Sending through your own domain (Resend + ImprovMX)

Without these, everything goes through this Gmail (100 a day).

- **Receiving** (ImprovMX, free): addresses at stabl3.ca forward to
  stabl3.rental@gmail.com. Used: `rentals@` (public address), `canary@` (the
  daily delivery check), `dmarc@` (reports from big mail providers about mail
  sent as stabl3.ca).
- **Sending** (Resend, free: 100 a day, 3,000 a month): website emails come from
  `rentals@stabl3.ca`. Gmail takes over when Resend is full or refuses.
- **Settings at GoDaddy (DNS):** ImprovMX's two MX records and its SPF record,
  Resend's DKIM record and its `send` records, and a DMARC record
  (`v=DMARC1; p=none; rua=mailto:dmarc@stabl3.ca`). The website's own records
  (GitHub Pages) stay as they are.
- **Script Properties:** `RESEND_API_KEY` (you paste it; never in this repo),
  `RESEND_FROM` = `rentals@stabl3.ca`, `REPLY_TO` = `rentals@stabl3.ca`,
  `CANARY_TO` = `canary@stabl3.ca`. Then run `setup` once more (it adds the
  **Email Log** tab and the hourly health check, and asks for Gmail access so
  the check can find the delivery test and bounce messages).

## Email health check (every hour)

- Asks Resend whether each email was delivered, bounced or marked as spam. A
  subscriber whose alert bounces (Status `bounced`) or who marks it as spam
  (`unsubscribed`) is taken off the list.
- Once a day after 7 a.m., sends a delivery check from `rentals@stabl3.ca` to
  `canary@stabl3.ca` and looks for it in this Gmail within 45 minutes (Spam
  included). It's filed under the label `STABL3-checks`.
- Gmail's "could not deliver" messages, alerts waiting over 3 hours, and failed
  emails since the last check.
- Emails you (REPORT_TO, default this account) as soon as it finds a problem,
  each problem once, and a report every Monday after 8 a.m. **If a Monday goes
  by without the report, the checks themselves have stopped.**
- Every email is a row in the **Email Log** tab: kind, recipient, channel
  (resend / gmail), result, and Resend's delivery status.

## Day to day

- **Who's subscribed:** the **Subscribers** tab. People who unsubscribe stay
  in the tab with Status `unsubscribed` and are never emailed again.
- **What was sent:** the **Outbox** tab (`sent`, `skipped: …`, or `error: …`).
- **When an alert goes out:** when a listing is published as not rented and it
  is new, or it was rented the last time it was published. Editing an
  already-available listing does not re-send.
- **Limits:** Resend 100 a day (3,000 a month), then this Gmail 100 a day.
  Anything over that stays in the Outbox and goes out automatically when the
  allowance refreshes. Each kind keeps a little room for the more important
  ones: shares leave 15 on each channel, alerts 5, welcome emails 2.
- **Shared by email:** on a unit page, Share → Email lets a visitor send a
  friend a "<name> shared a unit with you" email (same design as the alert,
  with their note). Each one is logged in the **Shares** tab. Limits: 20 per
  hour for everyone together, the same unit to the same person once per 6
  hours, and the last 15 emails of the day are kept for alerts. Anyone listed
  as `unsubscribed` in Subscribers never gets these. Run `sendTestShareEmail`
  to get a sample.
- **Visit requests** (website Book a Visit): saved in the **Visit Requests** tab
  first (the applicant's phone number in its own **Applicant Phone** column,
  added at the end of the tab the first time), then emailed to you (`VISITS_TO`, default REPORT_TO; replying answers
  the applicant directly) and a "We got your visit request" confirmation goes
  to the applicant. If an email can't go out (allowance used up) the row says
  `waiting` and it's retried every 10 minutes. Visit emails come before alerts
  (alerts leave 10 free on each channel). If the backend can't be reached, the
  website sends the request to Formbold instead, and if that fails too, opens
  the visitor's email app. Limits: 30 requests an hour in total, confirmations
  to the same address 3 an hour. Test: /test → 5 → "Visit request", and the
  "Book a Visit backups" links (`?simulate=backend-down` / `both-down`).
- **Email images** (logo, share icons) are served by the website from
  `public/email/`, so they only show once the website is deployed.

## Automatic French for listings (Claude)

Write each listing in English only. Claude translates its short line and
description into Quebec French, saves them in the listing's **French (fr)**
fields and publishes them. Only fields whose English changed are translated
again, so republishing (rented, price, date…) needs nothing.

- **Who translates:** Claude Code on your computer (your Claude subscription,
  no API key), when you tell it you published a unit: it runs
  `translate-sync.js todo`, translates what's listed with the rules it returns,
  and saves it with `translate-sync.js save <file>`. Leave the French fields
  empty in Contentful. Optional instead: put an `ANTHROPIC_API_KEY`
  (platform.claude.com → API keys, pay per use) in Script Properties and the
  backend translates by itself within 10 minutes of each publish.
- **Setup:** the Script Property `CONTENTFUL_CMA_TOKEN` (Contentful → Settings →
  CMA tokens), which you paste yourself. Both fields must have **Enable
  localization of this field** turned on in the content model. The self-test
  `translate-check` says what's missing.
- **Your edits win:** edit any French text in Contentful (switch the entry to
  the French locale). The **Translations** tab keeps a fingerprint of what
  Claude wrote, so French you changed is never overwritten. If the English
  changes later, that row says `review` (and the hourly health check tells you).
  To keep your French, delete that row; for a fresh translation, empty the
  French field and publish.
- **Unpublished changes:** if you were mid-edit when the translation ran, the
  French is saved as a draft and goes out with your next publish.
- **Self-tests:** `translate-check` (setup), `translate-preview` (Claude's French
  for a listing, saved nowhere), `translate-listing` (one listing now; with
  `dryRun` it only says what it would do), `translate-all` (queue every
  listing), `translate-run` (process the queue now).

## Updating the script later

Paste the new code and save. Then go to **Deploy → Manage deployments** → pencil
icon → **Version: New version** → **Deploy**. This keeps the same URL, so
nothing changes on the website or in Contentful.
