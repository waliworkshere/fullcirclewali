# FCW Client Services

The FullCircleWali client portal. Clients sign in, mark exactly what they want changed on their website, send it to FCW, and follow each change to done. Messages, tasks and meetings live in the same place.

## What's inside

| Area | Clients can | FCW team can |
|---|---|---|
| **Overview** | See open / in-progress / done changes, next meeting, open tasks | Same, across all clients, plus a per-client table |
| **My site & markup** | Use their real live site inside the portal; switch on *Mark changes* and click anything to drop a numbered dot; save drafts, send to FCW. Screenshots tab as a fallback | Same for any client |
| **Change requests** | Track every request, edit drafts, discuss each one | Change status (Submitted → In progress → Ready for review → Done / Declined), reply |
| **Messages** | Live chat with FCW | Live chat with each client |
| **Tasks** | Add bigger jobs for FCW, with due dates and priority | Move tasks across To do / Doing / Done |
| **Meetings** | Request a time, add to Google Calendar, cancel | Confirm with a Meet/Zoom link, decline, mark done, schedule directly |
| **Invoices & balance** | See balance due, paid so far, every invoice with line items; pay via the attached PayPal link; tell FCW they've paid | Create invoices (line items, currency, due date, PayPal link), keep drafts hidden, record payments, void |
| **Clients & access** | — | Add clients, give emails access, add FCW team members |

## Live-site marking (the marker widget)

Each client site needs one line, added once on every page:

```html
<script src="https://fcw-client-services.vercel.app/fcw-widget.js" defer></script>
```

- **Wix:** Settings → Custom Code → Add Custom Code → All pages → Body – end (requires a premium plan with a connected domain).
- **WordPress / others:** before `</body>` in the footer, or via a header/footer plugin.

The script is inert for normal visitors. When the site is opened inside the portal it talks to the portal over `postMessage` (origin-checked both ways), draws the dots, and reports where the client clicked: page URL, a CSS selector for the element, the click offset inside it and the element's text. The portal saves the request — the widget never sees a login token.

The site must allow being shown in a frame (no `X-Frame-Options: DENY` / restrictive `frame-ancestors`).

## Stack

- Vite + React (static build, deployed on Vercel)
- Supabase: Auth (email + password, magic link, password reset), Postgres with Row Level Security, Storage (`fcw-shots` bucket) and Realtime
- Database schema: `supabase/migrations/20261130000000_fcw_client_services.sql` (tables are prefixed `fcw_` because the Supabase project is shared)

## Access model

- **FCW team** = any email in `fcw_admins`. Sees and manages everything.
- **Clients** = an email listed in `fcw_members` for a client. They only ever see that client's data — enforced in the database, not just the UI.
- Anyone else who signs up sees a "not linked yet" screen and no data.

To onboard a client: *Clients & access → New client → Give access* with their email, then send them the portal link and ask them to choose **New here**.

## Local development

```bash
npm install
npm run dev
```

Optional `.env.local` (defaults point at the production project):

```
VITE_SUPABASE_URL=https://<project>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

## Notes

- Auto screenshots use the free image.thum.io service. Pages behind a login can't be captured — upload a screenshot instead.
- "Live site" mode embeds the client's site in a frame; sites that forbid framing will show blank — use **Open** instead.
- In Supabase → Authentication → URL Configuration, add the Vercel domain to **Site URL / Redirect URLs** so confirmation, magic-link and reset emails land on the portal.
