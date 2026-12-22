# Vyra website (vyracreate.com)

A plain HTML, CSS and JavaScript site with two small server functions for payments. No framework and nothing to build.

```
index.html      the homepage
thanks.html     order confirmation page people land on after paying
start.html      Start a project page: photos and videos priced by quantity, Ads, More information panels, and a separate form for each (photos, videos, ads, general)
styles.css      all styling (colors and fonts are at the top)
main.js         Stripe key and booking link, menu, work strip, niche tabs, videos, before/after slider, forms, payment step
netlify/functions  create-checkout.mjs (starts a Stripe payment for the exact total) and checkout-status.mjs
netlify.toml    Netlify settings
assets/brand    logo files, link-preview image, app icon
assets/fonts    Geist and Geist Mono, hosted with the site
assets/work     portfolio photos and videos
dashboard/      the client dashboard at vyracreate.com/dashboard/ (see "Client dashboard" below)
```

## Client dashboard

`dashboard/` is the page each ads client opens to see their numbers, at vyracreate.com/dashboard/. It shows what they put in (ad spend plus retainer), what came back (revenue from their jobs) and their profit, a chart of running totals, every ad stat with a plain-English line under it, and a month-by-month table. It works for lifetime or one month at a time. It only shows numbers: the leads themselves and the follow-up stay in GoHighLevel. It isn't linked from the site, and search engines are told not to list it.

Every client uses the same address. They log in with their email: Vyra emails them a one-tap link, with no password, and they only ever see their own client's numbers. Vyra staff linked to several clients get a menu at the top to switch between them.

**Demo for prospects:** vyracreate.com/dashboard/demo is the same page with made-up numbers for a roofing company, no login, a note saying it's a demo and a Book a call button. `netlify.toml` serves the dashboard page at that address, and `app.js` switches to the demo when it sees it.

```
dashboard/index.html              the page, with the login screen
dashboard/dashboard.css           its styles (colors, fonts and buttons come from styles.css)
dashboard/dashboard.js            the math and the chart
dashboard/app.js                  the login, the demo, and loading the logged-in client's numbers from Supabase
dashboard/config.js               the Supabase address and public key
dashboard/sample-data.js          made-up numbers for a roofing client (the demo, or when config.js has no key)
supabase/schema.sql               the tables and access rules
supabase/meta-sync.sql            the hourly Meta sync: its tables, key and schedule
supabase/functions/meta-sync/     the sync itself (a Supabase Edge Function)
```

**Supabase (project "Vyra").** Everything in the two `.sql` files is set up. A logged-in person can read only the clients they're linked to, nobody can change numbers from the page, and logged-out visitors can't read anything. Under Authentication: the Site URL is `https://vyracreate.com` with `https://vyracreate.com/dashboard/` as a Redirect URL, new sign-ups are off (only people you add can log in), and login emails go out from Vyra <contact@vyracreate.com> through Google Workspace (Emails > SMTP Settings, with a Google app password). The Magic link email is Vyra's own design, and its button goes straight to `{{ .SiteURL }}/dashboard/?token_hash={{ .TokenHash }}&type=email`. Supabase sends up to 30 emails an hour this way. If that's ever not enough, switch the SMTP settings to Resend.

**Adding a client:**

1. Add their business to `clients`, with `meta_account_id` set to their ad account number (the digits after `act_` in Ads Manager).
2. Authentication > Users > Add user > **Create new user**, with their email and "Auto Confirm User" on. Don't use "Send invitation": that email isn't set up to open the dashboard.
3. Link the two in `client_users`, and link your own login to every client so you can open all of them.

The exact SQL is at the bottom of `supabase/schema.sql`. Their ads start showing up within the hour.

How the numbers work:

- **Profit** = revenue − ad spend − Vyra retainer. That's before the client's own costs for crews and materials, and the page footer says so.
- **ROAS** = revenue ÷ ad spend. Meta doesn't know what a job paid, so revenue comes from GoHighLevel: a job counts once its deal is marked won, with the amount.
- In the monthly view, arrows compare each number with the month before. While a month is still going, only rates are compared, because totals, close rate and frequency keep changing until the month ends.

**Ad numbers (Meta), built:** every hour, at 17 past, a job in the database calls `supabase/functions/meta-sync`. For every client with a `meta_account_id`, it pulls daily spend, impressions, link clicks and leads into `ad_daily`, and people reached per month and for all time into `reach` (reach can't be added up across days). The first pull brings in everything since the client's start date. After that it re-pulls the last 35 days every hour, because Meta keeps adjusting recent days.

- It reads ads with a token from Vyra's Meta app. The token is saved in Supabase as the Edge Function secret `META_ACCESS_TOKEN`, never in a file.
- If the token stops working, or a client's ad account isn't shared with Vyra, it waits 6 hours before trying that client again, so failed calls don't pile up.
- Each run is logged in `sync_runs`. Meta's full access needs 500 calls in 15 days with under 15% failing. The check for that, and how to run the sync right away, are at the bottom of `supabase/meta-sync.sql`.

Still to build:

1. **Appointments and jobs (GoHighLevel):** pull appointments booked and deals marked won, with each deal's amount and contact ID, so repeat jobs from one customer add up for lifetime value.
2. **Retainer payments:** from Stripe, or added by hand.

## Plan canvases (vyracreate.com/plan)

A Miro-style canvas for sales calls and hiring. Everyone signs in with the same Vyra login as the dashboard (an emailed link, no password).

- **Who can do what:** Vyra staff (the emails in `plan_staff`) create canvases with the + button and own them. On a canvas, **Share** gives one email view-only access. Only those emails can open it, and only after signing in. Everything is enforced by the access rules in `supabase/plan-canvases.sql`, not just the page.
- **Sharing:** goes through the `plan-share` Edge Function, which gives the email a login first (new sign-ups are off) and then adds the share. No email is sent; send them the link from Share > Copy link.
- **Signing in:** the login email always opens `/dashboard/`. The dashboard sends people who started on a canvas back to it, and sends people who only have canvases (no dashboard numbers) to `/plan/`.
- **Saving:** canvases save to Supabase a moment after each change. People viewing a shared canvas see the owner's changes within a few seconds.

## Before you launch

1. **Swap in real work.** Everything in `assets/work` is a stand-in. The Results section has three niches (E-com brands, Dropshipping, Real estate). Each has a banner image (`banner-*.jpg`), a before/after pair, 2 photos, 4 videos (plus their `-poster.jpg` first frames) and 3 ad result cards. Keep the same file names, or update the names in `index.html`. Photos are 4:5, videos are vertical 9:16 MP4. To add a niche, copy one banner button and its panel, and give both a new matching id (`tab-…` / `panel-…`).
2. **Fill in ad results.** In `index.html`, search for `[` and replace every bracket (`[ROAS]`, `[Spend]`, `[Business]` and so on) with real campaign numbers. Delete a card if you don't have a third result yet.
3. **Add your links.** Search `index.html` for `href="#"`: the Instagram DM link in the last section and the social links in the footer.
4. **Hook up booking.** Every call to action on the site says "Start a project" and goes to `start.html`. Paste your booking link (Calendly, Cal.com or a GoHighLevel calendar) into `BOOKING_URL` at the top of `main.js`: people who send the Ads form then go straight to it to pick a time, and the general project form shows a "Pick a time for your call" button. Left empty, both show a thank-you that says you'll reach out.
5. **Turn on payments (Stripe, right on the page).** After someone sends the photos or videos form, Stripe's payment form opens in the same spot and charges the exact total from the quantity counter. Once they pay, they land on `thanks.html`, which tells them to expect an email or call to verify their order and that it's done within 72 hours. Cards, Apple Pay, Google Pay and Link work through Stripe.
   - Make a Stripe account at stripe.com. In the Stripe Dashboard, go to Developers, then API keys.
   - Both of your **publishable keys** are already in `STRIPE_KEYS` at the top of `main.js`. `STRIPE_MODE` picks which one the site uses: it's set to `'test'` for now.
   - In Netlify, go to Site configuration, then Environment variables, and add `STRIPE_SECRET_KEY` with the **secret key** (`sk_test_...` or `sk_live_...`). Never put the secret key in any file.
   - Test with card 4242 4242 4242 4242 (any future date, any CVC). To go live: change `STRIPE_MODE` to `'live'` in `main.js`, change `STRIPE_SECRET_KEY` in Netlify to your `sk_live_...` key, and deploy again. The two always have to match (both test or both live).
   - Prices are set in two places: the cards in `start.html` (`data-unit` and `data-bulk-unit`) and `PRICES` in `netlify/functions/create-checkout.mjs`. The server one is what people are charged, so change both together.
   - Each payment shows in Stripe with the order, business name and contact details, so you can match it to the form submission in Netlify.
   - Until both keys are in, the order details still come in and buyers see a thank-you that says you'll reach out to finish the order.
6. **Turn on the forms** on `start.html`: photo order, video order, ads, and the general project form. Every question on them is required. Pick one:
   - Host on **Netlify**: they work with no changes, and submissions show up in the site's Forms tab, one list per form. The photo and video order forms take up to 5 photos; the site shrinks them before sending because Netlify caps each form send at 8 MB. Uploaded files also count toward your Netlify plan's file storage, so check that limit as orders pick up.
   - Anywhere else: make a form at **formspree.io** for each and paste its URL into `action=""` on that `<form>` in `start.html`. Check that your Formspree plan accepts file uploads, since the photo and video forms send photos.

## Put it live

Use Netlify, because the forms and the payment functions run there.

- **For payments to work, deploy from GitHub or the Netlify CLI, not drag and drop.** Drag-and-drop deploys only publish the files; the functions in `netlify/functions` don't run. Easiest: put this folder in a GitHub repo and connect it in Netlify (no build command, publish directory `.`), or run `netlify deploy --build --prod` from this folder with the Netlify CLI.
- Then add `vyracreate.com` as a custom domain in Netlify and update the DNS records at the company where you bought the domain, as Netlify tells you.

## Editing

- **Copy:** plain text in `index.html` (sections are marked with comments like `<!-- SERVICES -->`).
- **Featured work:** the E-com brands panel opens with a featured block (marked `<!-- FEATURED -->`): a wide 16:9 video, then four 4:5 photos. The video (`data-sound` in `index.html`) plays only while it's fully on screen and pauses when it isn't, and it always starts with sound. Browsers block sound until a visitor has clicked or tapped the page: visitors who already have hear it the moment it's in view, and for everyone else it waits on its first frame with a "Play with sound" button until their first click or tap. A Mute button shows once it's playing. The first real piece there is the Vyra jersey ad (`video-jersey-ad.mp4`, `jersey-*.jpg`). To feature work in another niche, copy the block into that niche's panel.
- **Colors and fonts:** the variables at the top of `styles.css`.
- **The dashboard section** shows sample data and is labeled that way on the page.

## Call forms to GoHighLevel

`netlify/functions/submission-created.mjs` runs after both call forms: book-a-call (start.html) and the free-month
form on the landing page (book/apply.html, tagged `free month`). It creates or updates
the contact in GoHighLevel and adds all of the form answers to it as a note. It needs two environment variables
in Netlify (Site configuration > Environment variables), then a new deploy:

- `GHL_TOKEN`: a Private Integration token from the Vyra sub-account (Settings > Private Integrations), with the
  View Contacts and Edit Contacts scopes. Secret: only in Netlify.
- `GHL_LOCATION_ID`: the Vyra sub-account's Location ID.

Without them the form still works; the function just skips GoHighLevel.
