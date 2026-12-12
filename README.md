# STABL3 website (stabl3.ca)

Rental listings for Gestion STABL3 Management, Gatineau. React (Create React App) + MUI,
listings from Contentful, maps from Mapbox, hosted on GitHub Pages.

## Everyday commands

| Command | What it does |
| --- | --- |
| `npm start` | Runs the site on your computer at http://localhost:3000 |
| `npm run deploy` | Builds the site and publishes it to stabl3.ca (GitHub Pages) |
| `npm run build` | Builds only (into `build/`), without publishing |
| `npm run preview:emails` | Writes previews of the Get Notified emails from `backend/get-notified/Code.gs` |

Setup: copy `.env.example` to `.env.local` and fill in the keys (Contentful, Mapbox).
Install with `npm install --legacy-peer-deps`.

## Testing

- **http://localhost:3000/test** (only under `npm start`): pretend units are available / rented,
  links to every page to check, and the device preview.
- **/preview.html** (also online; the old /loading-devices.html leads here): the real site
  (any page, from the Page picker), the loading screen or the emails in phone, tablet and
  computer frames, upright and sideways, all on one screen. Opens on the real site, light. With Mirror on, going to a page,
  scrolling or pressing a button in one frame does the same in all of them.
  Under `npm start` it also has **Emails**: the Get Notified emails, light or dark, built from
  `backend/get-notified/Code.gs` on each reload (served by `src/setupProxy.js`, never online).

## Where things are

- `src/pages/` — Listings (list + map), Listing (a unit's page), Booking (Book a visit), NotFound (404)
- `src/components/` — Header, Map, ImageCarousel, ShareButton, GetNotified, LogoLoader…
- `src/dev/` — the /test pages and test mode (left out of the live site)
- `public/` — icons, link-preview image (`og-image.png`), loading screen (`loading.css`),
  email images (`email/`, used by the Get Notified emails, so keep their names)
- `scripts/postbuild.js` — after each build, writes a page per unit so shared links show the
  unit's photo and title
- `backend/get-notified/` — the Google Apps Script behind Get Notified and share-by-email
  (see its README)
