# Live resource updates

## Workspace context and transport

The app sends its active workspace as `X-GRIDGO-Role` on ordinary API requests;
`/auth/me` remains identity-wide and role projections send their fixed role explicitly.
Notification list, stream, and read-all also share an explicit `role` query parameter.
The API must verify membership and record access; selecting a workspace never grants access.
The local API proxy forwards the role and idempotency headers.

`LiveProvider` owns one Clerk-bearer SSE connection per signed-in tab and workspace.
Account or workspace changes replace that provider, clearing its inbox and rejecting late
responses. Identity events refresh `/auth/me` and revalidate the mounted role projection.
The authenticated stream carries both inbox notifications and minimal resource invalidations.

## Refresh and recovery

The Desk inbox shows **Floor live** while connected and **Reconnecting** otherwise.
Reconnects refresh the inbox, identity, and subscribed pages. Returning to the foreground
wakes the stream and reconciles the inbox. While disconnected, subscribed pages also refresh
on foreground return and poll as a fallback. Existing Refresh buttons remain available.

`useLiveReload` coalesces matching events and permits one follow-up refresh during a load.
Pages using `useSerializedLoad` share that boundary with initial and manual loads: there is
one running request and at most one pending callback, replaced by the latest invocation.
`useSerializedLoad` does not cancel on unmount. `useKnocks` drops an answer, and the read
queued behind it, once its page is gone.
The API client also shares identical shell/desk list reads within a refresh batch, including
their settled result through the current event-loop turn. Keys include API origin, workspace
and the complete query (including review-data flags and cursors). Session changes, writes and
fresh resource/inbox events invalidate those reads. Later refreshes read again; this does not
cache lists between polling cycles or turn complete-list counts into page counts.
Request deadlines cover token acquisition, headers, and body reads; the SSE connection has
a separate inactivity watchdog. Timing constants live in the implementation.

Inbox reconciliation merges arrivals received during a fetch and preserves successful read
and delete actions completed after that fetch began. An unavailable resume cursor triggers
a fresh inbox fetch before reconnecting.

Refresh backing data without reinitializing in-progress form drafts. Supplier listing and
option-price drafts retain their originating versions for conflict detection; a saved option
price stays visible as entered if its reconciliation request fails. Definitive access denial
or deletion still removes the supplier editor. Print-job example text stays mounted during
background refresh. These boundaries are covered by the catalogue editor tests; load and
inbox reconciliation tests live under `src/lib/live/__tests__/`.

## Desk chime

Every fresh unread arrival plays `public/audio/notification_user.mp3`, the same chime the
legacy admin used. `src/lib/live/notificationSound.ts` owns it: bursts coalesce into one
chime, a browser refusal (no interaction yet) drops the chime and primes the element on the
next click or keypress, and rows already shown, read, older than the freshness window, or
received before the first inbox fetch never chime, so page-load replay stays silent. The Desk
panel's speaker button turns the chime off per browser (localStorage); turning it back on
plays it once as a preview.

## Desk arrival toast

The same fresh unread arrival that chimes also lands as a slip in the bottom-right corner:
the family icon tile, the event headline, the order underneath, and one **Open** that goes
where the inbox row would and marks it read. `src/lib/live/arrivalToast.ts` owns it on the
root `Toaster`: arrivals within 1.5 s fold into one "N new updates on the desk" line, the
slip dismisses itself after 8 s, and it shows whether or not the sound is on. Replayed rows,
read rows, and anything received before the first inbox fetch never toast, exactly as they
never chime. Returning to the tab now leaves a healthy stream connected (the handle's
`wake` reconnects only a dropped one) while the inbox is still reconciled on return.

## Desktop alerts

The chime and the toast only reach someone looking at the tab. A desktop alert is the same
fresh slip, raised by the operating system while the portal is hidden or behind another
window. `src/lib/live/desktopAlerts.ts` owns the rules; `public/desk-alerts-sw.js` raises the
alerts and routes their clicks.

- **Opt in only.** The Desk shows a one-time "Get desktop alerts" invitation while the
  browser has not been asked; "Not now" folds it into a standing footer line at the bottom
  of the Desk (on / off / blocked / unavailable). Permission is requested only from a
  "Turn on" press, never on load. Once granted, the footer's off/on switch is a per-browser
  preference (`gridgo-web.desktop-alerts` in localStorage) that never re-asks. A first grant
  raises one "Desktop alerts are on" alert, which also shows whether the OS is holding
  browser notifications back.
- **One announcement per slip.** `LiveProvider` offers each news arrival to the desktop
  announcer first; if it goes to the desktop, the toast stays quiet, otherwise the toast
  shows as before. The chime is unaffected (alerts are raised `silent`, so the Desk sound
  toggle still decides whether anything is heard). The worker drops an alert when any
  portal window has focus, and each alert is tagged by its row, so several open tabs raise
  one alert. Bursts inside the toast's coalescing window replace the open alert with
  "N new updates on the desk".
- **Role.** Suppliers are alerted for jobs and order changes only (`orderId`, `shop_job_*`,
  `supplier_assignment_*`); Operations and Super Admin for every row their inbox receives.
- **Click.** The worker focuses a portal tab in the alert's own route tree (or opens one) and
  posts the row back; the tab marks it read and navigates through `notificationHref`, the
  same destination as the inbox row. Only same-origin paths are accepted.
- **Degrading.** No Notification API or an insecure origin reads "unavailable"; a denied
  permission reads "blocked" with the way out; no service worker falls back to a
  page-level `Notification`, and a browser that refuses that constructor keeps the bell and
  toast.

With the browser closed, desktop alerts stop. Shops get the closed-browser case from Web
Push instead (next section); Operations and Super Admin have no push.

## Phone app and Web Push

The supplier tree is an installable web app (gridgo-web#182), so a shop can use GRIDGO on an
iPhone or Android phone like an app and get new jobs on the lock screen.

- **Manifest.** `public/supplier.webmanifest`, linked only from `src/app/supplier/layout.tsx`
  (with the iOS `apple-mobile-web-app-*` tags and the Home Screen icon). It starts at
  `/supplier/dashboard`; its scope is `/`, not `/supplier/`, because `/login` and
  `/sso-callback` must stay inside the app: on iPhone an out-of-scope page opens in a
  separate browser with its own cookies, and the sign-in never lands back in the app. Icons
  are drawn from the 3×3 mark by `scripts/generate-pwa-icons.mjs` into `public/pwa/`.
- **Install.** `src/lib/pwa/install.ts`. Chrome's `beforeinstallprompt` is held from the root
  layout's head (`INSTALL_CAPTURE_SCRIPT`) and offered as "Install app". iPhone has no
  install event, so iOS Safari, and only Safari, gets the Share → Add to Home Screen
  guide; other iOS browsers are pointed at Safari.
- **Notifications.** `src/lib/pwa/webPush.ts`, API contract `gridgo-api/docs/WEB_PUSH_API.md`.
  "Turn on notifications" asks for permission as the first thing the tap does, subscribes
  with the server's VAPID key (`GET /web-push/public-key`, read ahead of the tap) and saves
  the subscription (`POST /web-push/subscribe`). On iPhone this exists only inside the
  installed app on iOS 16.4+. The shell re-sends a held subscription once per load, and
  sign-out releases it (`POST /web-push/unsubscribe`) so a shared phone stops getting the
  shop's notices.
- **Worker.** The same `public/desk-alerts-sw.js` shows every push (browsers expect a visible
  notification for each one). Knock and counted demand can supply a top-level `tag` to
  replace an earlier alert for the same shop and type. Other pushes and older servers
  use the Desk alert's notification-ID tag. A tap opens `/supplier/notice?id=…`, which marks the row
  read and moves on through `notificationHref`. The worker still has no fetch handler and
  caches nothing.
- **Screens.** `/supplier/phone-app` (account menu → Phone app) shows both steps; the
  dashboard invites a phone once per step (`src/components/pwa/PhoneApp.tsx`, "Not now"
  remembered in `gridgo-web.phone-app-invite`). Screenshots: `docs/screenshots/phone-app/`.

## Inbox destinations

Supplier `printer_demand` version 3 and `clients_waiting_recap` open
`/supplier/clients-waiting`. The count and jobs come from `GET /me/clients-waiting`,
including after a recap. A disabled route returns the reader to Jobs. Only the owner
can open a closed shop using the durations offered by `/me/shop-status`.

`src/lib/live/notificationHref.ts` owns event-to-destination selection. Order rows open
`/ops/orders/:id` for Operations and `/admin/orders/:id` for Super Admin. Both mount
`OrderWorkspace`; the Super Admin back link returns to the overview. Pickup escalations
(`pickup_check_escalation`, `pickup_escalation_changed`, `pickup_escalation_resolved`) open
their order too, where the Counter check row shows the count, the six checks, the photos and
the Resolve action; only a notice without an order falls back to the role's escalations page,
including `/admin/escalations`. These Super Admin
destinations are inbox workspaces, not rail items, and stay within its authorized route tree.
Payout releases open the Operations payout desk (`/ops/payouts/:id`); Super Admin has no
payout tree, so its copy opens the order.
Client refund notices (`refund_*`) name only the order, so staff land on
`/ops/refunds?order=:id` or `/admin/refunds?order=:id`, which opens that order's open
request (or its latest). The shop's copy opens its job. Refund events invalidate
`orders`, `payouts` and `claims`; the refund inbox, the case and the rail count reload on
any of them.

A new file check (`ops_job_needs_qa`, written at checkout and again when a client resends
artwork), a shop dropout (`shop_recovery`) and a deadline request (`order_reschedule_*`)
all name their order and open it, where the Quality check, Shop acceptance and Deadline
request rows carry the wait, the history and the action. The arrival itself is the live
alert: the chime, the toast and (when on) the desktop alert. A file-check queue that is
already open re-reads on the `orders` invalidation and marks the newly arrived row **New**
with a polite screen-reader announcement.

Client–shop order conversation notices (`client_shop_chat_activity`,
`client_shop_chat_reported`, `client_shop_chat_flagged`; gridgo-api
`docs/ORDER_CLIENT_SHOP_CHAT_API.md`) open the Order chats desk with that conversation
open: `/ops/order-chats?order=:id` or `/admin/order-chats?order=:id`. Staff receive a
`chat` invalidation for the order on every message and report; the desk, the open thread,
the workspace's Client and shop chat row and the rail's unread count re-read on it. An
approval record (`order_approval_recorded`) opens its order, where the Client approval row
shows it.

A shop's `client_shop_chat_message` opens Messages with that order's client chat and its
ticket beside it: `/supplier/chat?order=:id`. A ticket's **Discuss** opens the same address.
Messages re-reads its list, the open chat and the rail's unread count on `chat` and `jobs`.

A listing take-down or restore (`listing_suspended`, `listing_restored`) reaches only the
owning shop and opens that listing's editor (`/supplier/catalogue/:catalogItemId`), or the
catalogue when the notice has no id. The API addresses catalogue invalidation to the shop,
so Super Admin's Supplier products pages see another admin's take-down on the next load,
not live.

Listing review notices (`catalog_review_pending`, `catalog_review_decided`) name no listing
(gridgo-api#154). Operations lands on `/ops/listing-reviews` and Super Admin on
`/admin/listing-reviews`; the shop lands on its catalogue, or the listing when a notice
carries `catalogItemId`. The arrival is the live alert (chime, toast, desktop alert); an open
desk re-reads on the `catalog` invalidation, marks newly arrived listings and product-type
requests **New** and announces them politely.

A Featured Prints save (`featured_prints_updated`, gridgo-api#234) reaches every Operations
and Super Admin membership with no push, and opens `/ops/featured-prints` or
`/admin/featured-prints`. An open setting re-reads on the `catalog` invalidation: with no
unsaved edits it takes the new list; with edits it shows the other person's list and asks
which to keep before Save.

Legal library and privacy notices (`legal.created|edited|published|deleted`,
`legal.accepted`, `privacy.requested|updated`; gridgo-api#202) name no document, person or
request. Staff land on `/…/legal`, `/…/acceptance-log` or `/…/privacy-requests` in their
own tree. The API queues `legal` and `privacy-requests` invalidations that its stream does not
carry, so those screens re-read when one of these inbox notices arrives
(`useLegalInboxReload`), and keep their Refresh button. The rail's open privacy
request count re-reads on the same `privacy.*` notices.

Quote request notices (`ops_quote_requested|published|accepted|cancelled|expired`;
`gridgo-api/docs/QUOTE_REQUESTS_API.md`) reach Operations and Super Admin with the
`quoteRequestId` and open that request at `/ops/quotes/:id` or `/admin/quotes/:id`, or the
Quotes desk when a notice names none. The API sends no live resource ping for quote requests,
so the desk, an open request and the rail's "waiting for shop prices" count re-read when one
of these notices arrives (`useLegalInboxReload`), and keep their Refresh button. Adding or
changing a shop reply sends no notice: another person's reply shows on the next read, and a
stale write is refused by the request's version and re-read.

Sample First notices (`sample_approved`, `sample_rejected`, `sample_batch_cancelled`,
`sample_batch_ordered`; `gridgo-api/docs/SAMPLE_FIRST_API.md`) reach Operations and Super
Admin with an `orderId` and open that order in the caller's own tree: the sample for a
decision or a cancellation, the new batch order for `sample_batch_ordered`. The inbox words
them plainly (`SAMPLE_INBOX_HEADLINES` in `src/lib/sample-first.ts`), and the shop's own
`shop_sample_*` copies open its job. The Sample batches page (`/ops/sample-batches`,
`/admin/sample-batches`) and an open batch re-read when one arrives (`useLegalInboxReload`)
and on an `orders` ping, since a sample's delivery starts its price hold.

Post-order survey notices (`order_survey_available`, `order_survey_dismissed`,
`order_survey_submitted`; `gridgo-api/docs/SURVEY_API.md`) reach Operations and Super Admin
without any answer. Only Super Admin can read responses, so its `order_survey_submitted`
copy opens `/admin/survey-responses?response=:orderId`, which opens that response; every
other survey notice, and every Operations copy, opens the order. An open responses desk
re-reads when a new submission notice arrives (`useLegalInboxReload`).

Supplier invoice notices (`supplier_invoice_scanned|expected|submitted|corrected|collected`;
`gridgo-api/docs/SUPPLIER_INVOICES_API.md`) reach Operations and Super Admin and open
`/{ops,admin}/supplier-invoices?order=:orderId`, which finds the Manila month the invoice
counts in and opens it. An open desk, and the Finance page's invoice summary, re-read on the
same notices (`useLegalInboxReload`).

Receipt scans before dispatch (`gridgo-api/docs/SHOP_RECEIPT_SCAN_API.md`, gridgo-supplier#64):
the Operations order queue, Super Admin Finance's order table and an open order workspace
re-read on `supplier_invoice_scanned` as well as on the order's own invalidation, so the
list's Receipt scan marker and the workspace's Receipt scan row show a new scan at once.
The Finance switch "Require receipt scan before calling a rider"
(`settings.shopReceiptScanRequired`, off by default) re-reads on the `settings` ping:
Super Admin changes it on `/admin/finance` with a reason; Operations reads it on
`/ops/supplier-invoices` and `/ops/settings`. Rules and copy: `src/lib/receipt-scan.ts`.

Sign-up links open Super Admin verification only; Operations has no sign-up destination.
Operations service-review links open `/ops/service-lines`; legacy `/ops/approvals?tab=services`
links still work. Other `/ops/approvals` links show the Super Admin only notice. Super Admin
verification keeps both tabs, with service-review links selecting `?tab=services`.
Search-parameter consumers are wrapped in Suspense for production rendering.
