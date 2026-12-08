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
  http://localhost:3000/loading-devices.html?source=emails (also linked from /test).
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
  email goes out within 10 minutes.

## Day to day

- **Who's subscribed:** the **Subscribers** tab. People who unsubscribe stay
  in the tab with Status `unsubscribed` and are never emailed again.
- **What was sent:** the **Outbox** tab (`sent`, `skipped: …`, or `error: …`).
- **When an alert goes out:** when a listing is published as not rented and it
  is new, or it was rented the last time it was published. Editing an
  already-available listing does not re-send.
- **Limits:** a regular Gmail account can send to about 100 people a day.
  Anything over that stays in the Outbox and goes out automatically the next
  day.
- **Shared by email:** on a unit page, Share → Email lets a visitor send a
  friend a "<name> shared a unit with you" email (same design as the alert,
  with their note). Each one is logged in the **Shares** tab. Limits: 20 per
  hour for everyone together, the same unit to the same person once per 6
  hours, and the last 10 emails of the day are kept for alerts. Anyone listed
  as `unsubscribed` in Subscribers never gets these. Run `sendTestShareEmail`
  to get a sample.
- **Email images** (logo, share icons) are served by the website from
  `public/email/`, so they only show once the website is deployed.

## Updating the script later

Paste the new code and save. Then go to **Deploy → Manage deployments** → pencil
icon → **Version: New version** → **Deploy**. This keeps the same URL, so
nothing changes on the website or in Contentful.
