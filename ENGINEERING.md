# GRIDGO Web engineering reference

These are topic-specific implementation notes and historical compatibility details. Search for the affected module as needed. Current code, API contracts, tests and release settings take precedence over historical examples.

## Layout of the code

| Path                                    | Owns                                                                                                                                                                                                                                                                                                                                                               |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/lib/api/client.ts`                 | Typed HTTP client — **only** place pages call `fetch` for ordinary JSON                                                                                                                                                                                                                                                                                            |
| `src/lib/api/notifications.ts`          | Inbox list/mark/delete plus Clerk-bearer SSE (`fetch` + `ReadableStream`; never `EventSource`, never JWT on the query string)                                                                                                                                                                                                                                      |
| `src/lib/live/`                         | One stream per signed-in tab (`LiveProvider`), coalesced page refetch (`useLiveReload`), and `notificationHref` (role-safe inbox destinations — Super Admin never lands on `/ops/*`)                                                                                                                                                                               |
| `src/lib/live/notificationSound.ts`     | The Desk chime (legacy `notification_user.mp3`): coalescing, autoplay priming, per-browser on/off preference; see `docs/REALTIME_UPDATES.md`                                                                                                                                                                                                                       |
| `src/lib/live/desktopAlerts.ts`        | Opt-in desktop alerts (with `public/desk-alerts-sw.js`): permission states, the Desk prompt and footer switch, toast dedupe, role filter, click routing through the service worker; see `docs/REALTIME_UPDATES.md#desktop-alerts`. Closed-browser delivery for shops is Web Push in the installable supplier app (`src/lib/pwa/`, `public/supplier.webmanifest`); see `docs/REALTIME_UPDATES.md#phone-app-and-web-push` |
| `src/app/api/gridgo/[...path]/route.ts` | Local-dev same-origin proxy to a loopback API (strips `Origin`)                                                                                                                                                                                                                                                                                                    |
| `src/lib/api/types.ts`                  | Response/request types (no `any`)                                                                                                                                                                                                                                                                                                                                  |
| `src/lib/payout-plan.ts`                | The order's supplier payout plan (`payoutPlanVersion`: 1 legacy four stages, 2 escrow 40/35/25) and what each stage waits on (`releaseRequires`); screens render stages in API order from here, never from a list of codes |
| `src/lib/api/constraints.ts`            | Server rules the UI can explain _before_ rejection (payment/milestone gates, holds, issue window). The order's payment split (full up front vs 75/25) is read in `src/lib/payments.ts` |
| `src/lib/nav.ts`                        | **Single** role→nav structure (`ROLE_NAV_GROUPS` + flattened `ROLE_NAV`); AppShell reads this only                                                                                                                                                                                                                                                                 |
| `src/lib/auth/`                         | Clerk token bridge, `/auth/me` identity context, portal-membership landing, public login-return URL                                                                                                                                                                                                                                                                |
| `src/middleware.ts`                     | Clerk-session check only; never role authorization; delegates public-origin reconstruction to `publicRequestUrl`                                                                                                                                                                                                                                                   |
| `src/lib/order-state.ts`                | Plain-language state labels (no snake_case on screen)                                                                                                                                                                                                                                                                                                              |
| `src/lib/supplier-actions.ts`           | Valid supplier transitions for current state. While a claim holds payouts, Package for pickup stays visible but disabled with `blockedReason` (`409 claim_hold_active`); a blocked action never counts as the shop's to-do. Screenshots: `docs/screenshots/review-74/` |
| `src/lib/physicalInvoiceDesk.ts`        | Paper-invoice promise window (Mon–Fri 08:00–17:00 Asia/Manila), mirroring the API's `PATCH /orders/:id/physical-invoice` check; the workspace offers only times still ahead. Setting or changing the promise sends the client an in-app notice (API), and the workspace says so. `physicalInvoiceRequest` is Ops/Super Admin and the owning client only — the API strips it for shops and riders
| `src/lib/guided-signup.ts` + `src/components/supplier-signup/` | Guided shop sign-up on the web (gridgo-web#328; contract `gridgo-api/docs/SUPPLIER_SIGNUP_API.md`; steps, order and words mirror the shop app). `/signup` (public, `SignupWizard`): step 0, then Clerk `SignUp`, then the draft steps Your shop, Pin, What you print and Who takes jobs (which opens the shop through `POST /auth/clerk/enroll/supplier`); resume is GRIDGO's `nextStep`. `/supplier/setup` (`SetupWizard`, Owner and Manager, never Staff) carries on with hours, team, Get paid and alerts (Owner: `SupplierPayoutSettings` with holder and GRIDGO's payout consent; Manager: the owner claim link) and optional verification; `/supplier/setup/ready` is the finish. A step list on the left at 1280px and wider, the phone's list-then-step below. Prices, print groups and every consent sentence come from the API, never from here. When Clerk cannot text codes, Your shop says so and the shop goes on with the pin and prints. |
| `src/lib/listings.ts`                   | Shop board listings. Tarpaulin (`tarpaulins_outdoor_banners`) requires `printerMaxWidthFeet` (integer feet, 1–20); other families omit/null. Distinct from `minimumWidthMilli`.                                                                                                                                                                                    |
| `src/lib/listing-review.ts` + `src/components/listing-reviews/` | Listing reviews (gridgoph/gridgo-supplier#97, API gridgo-api#154, contract "Listing review and product-type picker" in `gridgo-api/docs/SUPPLIER_CATALOG_API.md`). One desk, `/ops/listing-reviews` (Work queue group) and `/admin/listing-reviews` (Catalogue group): a Listings tab over `GET /ops/catalog-reviews` (Waiting / Not finished / Sent back / Approved; every page read; waiting listings newest submission or change first; Not finished holds waiting listings with `reviewBlockers`, out of every count; search, new-or-change, shop and product-type filters applied here because the endpoint has none) a New product types tab over `GET /ops/product-type-requests`, and a Production time tab (`ProductionTimeChecks`) listing the listings whose shop is asked to "Check your production time" (`GET /ops/catalog-items?productionTimeReview=required`; gridgo-api#292, contract "Release 2" in `gridgo-api/docs/SCHEDULING_API.md`). The panel shows a change to a live listing against the version clients see (`/ops/catalog/items/:id`), then the photos large, specs and price. Approve is pressable only after the three photo checks (no watermark, logo or shop branding), which is the human attestation sent as `photosUnbranded: true`; it is never sent otherwise. A listing with `reviewBlockers` cannot be approved. Send back needs a reason the shop reads word for word (≤ 2,000). Approving a product type creates it under a code (`[a-z][a-z0-9_]*`) and grants no service line. Review never touches `active` or a take-down. Rail count `listing-reviews-waiting` (monochrome); `catalog_review_*` notices open the desk. Below 1024px the panel scrolls as one column so the decision is not pinned over the listing. Screenshots: `docs/screenshots/listing-reviews/` |
| `src/lib/product-templates.ts` + `src/lib/api/product-templates.ts` + `src/components/product-templates/` | GRIDGO product templates (gridgoph/gridgo-supplier#268, contract `gridgo-api/docs/PRODUCT_TEMPLATES_API.md`). Shop side: Add goes to `/supplier/catalogue/add` (What do you make → full prices → ready time, More options folded) only when `GET /me/product-templates` offers templates, else today's builder; a template product opens `/supplier/catalogue/product/:id` (price table, Live/Hidden, ready-by preview, Confirm prices on a GRIDGO-prepared one); `ask` and `setup` (price-list photos, PDFs, voice notes as `product_setup` files) and the Check your products card and `check` page. Never hard-code templates, prices or ready-time chips: they come from the API. The board list carries no `template`, so cards learn it from `addedItemIds` and the per-item reads in `useCheckProducts` (`factsByItem`, at most 30). Team side: `/ops/product-setup` and `/admin/product-setup` (Requests · Templates · Shops), the template editor with resolve-requests for waiting product-type requests, a shop page that prepares/revises template products and previews then applies the migration (dry run first; open-order products are never changed and there is no override), and the Listing reviews price check (price-only template products first, unusual-price flags, no photo checks when the product shows only GRIDGO stock photos). `/ops/catalog-items` takes `limit` ≤ 50. Screenshots: `docs/screenshots/product-templates/` |
| `src/lib/listings.ts` `boardStanding` + `src/lib/catalogue-board.ts` | The shop's listing standing, in the supplier app's six words (gridgo-web#111): Live, Pending review, Needs changes, Hidden by you, Taken down by GRIDGO, Not ready yet. Live comes from `GET /me/supplier-readiness` (`operational.listings[].ready`, what matching uses); Not ready yet names the readiness step, the listing's own before the shop's. Without readiness it falls back to the board checklist (which now requires a spec a client picks from). A Live listing with an edit under review or sent back keeps Live, says so on the same status line (`CHANGES_IN_REVIEW_NOTE`, or the send-back reason), and counts under both filters. The Catalogues page reads the whole board (pages of 50) and filters and counts by standing locally; the API has no standing filter. A sent-back listing's editor shows the reason and "Send for review" (`POST /me/catalog-items/:id/submit`). |
| `src/lib/supplier-products.ts` + `src/components/supplier-products/` | Super Admin **Supplier products** (`/admin/supplier-products`, Catalogue group, gridgo-web#117; contract "Staff listing index and take-down" in `gridgo-api/docs/SUPPLIER_CATALOG_API.md`). Every shop's listings in a `DataTable` (shop, listing with first photo and specs, product type, price and unit, status, last change; cards below 768) over `GET /ops/catalog-items`: filters (search, product type, shop, peso range) live in the URL and go to the API, the count is the API's `total`, and "Show more listings" follows `nextCursor` into the same table. On a phone only search shows until Filters is opened. The detail (`/:id`) takes a listing down with a reason the shop reads (≤ 2,000, `POST /catalog-items/:id/suspend`) or restores it. One word for the state: Super Admin reads "Taken down" with its time; the shop reads "Taken down by GRIDGO" (`TAKEN_DOWN_BY_GRIDGO` in `listings.ts`) and cannot put it back. Restore leaves the listing off the board until the shop puts it back, so the copy never says restore relists it. Take-down and restore are Super Admin only in the API; Operations can read the index, and its only page is the read-only `/ops/supplier-products/:id` (no take-down), opened from the Listing reviews Production time tab. `listing_suspended` / `listing_restored` notices open the shop's listing editor. Screenshots: `docs/screenshots/supplier-products/` |
| `src/lib/join-qr.ts` + `src/components/shop-team/JoinQrDialog.tsx` + `src/components/my-shop/TeamTable.tsx` / `ShopDetailsCard.tsx` | Shop details and team (`/supplier/my-shop`, shop redesign PR 13; contract "Role QR codes" in `gridgo-api/docs/SHOP_TEAM_API.md`). The team table shows this week's jobs, accepted and time to accept only to Owners and Managers (`personStats`; the API sends Staff no figures). "Show the join QR" issues `POST /me/shop-team/invites {kind:"qr", role}`: an Owner picks Staff or Manager, a Manager shows Staff only, Staff never see it (`joinQrRoles`). The code is renewed `RENEW_LEAD_MS` before the `refreshSeconds` it came with (GRIDGO setting, 15–300) runs out, never on a fixed clock; a hidden tab lets it run out and asks again when shown. An older API answers with a 24-hour code and no `refreshSeconds`: that code shows its expiry and a "New code" button instead. The details card's contact, address and payout rows are Owner only. Screenshots: `docs/screenshots/shop-redesign/r13-listings/` |
| `src/lib/listing-photos.ts` + `src/app/supplier/_components/ListingPhotoManager.tsx` | A listing's sample photos on the supplier editor (About step). Each photo has a labelled Edit menu: Make Board photo, Move earlier/later, Replace photo, Remove photo (confirmed). Remove/move/make-first are one `POST /me/catalog-items/:id/photos/reorder` with the ids that stay; Replace is `POST /files/:id/attach` at the old photo's `sortOrder`, which the API swaps in place. Both only detach the old file; order snapshots carry no listing photos. Never call file DELETE here. Screenshots: `docs/screenshots/listing-photos/` |
| `src/lib/shop-messages.ts` + `src/lib/shop-inbox.ts` + `src/lib/express-price-bar.ts` + `src/components/shop-messages/` | Shop Messages (`/supplier/chat`, shop redesign PR 14): three panes, the list (Clients from `GET /me/shop-chats`, GRIDGO support for the Owner only, Riders from each job's `pickupChat`), the open chat, and the ticket it is about (`openTicket`). `?order=` opens a client chat (a ticket's Discuss, `client_shop_chat_message` notices), `?rider=` a rider chat, `?thread=` GRIDGO. The Express price bar shows only to the Owner and only where GRIDGO takes a new price (`priceBarState`): a lower price applies at once while `expressPriceLoweringEnabled` is on (in a price talk or the unpaid Pay window), a higher one is the talk's one card with a reason, and it locks once the client starts paying (`409 express_price_payment_started`). The web never starts a price talk. Screenshots: `docs/screenshots/shop-redesign/r14-messages/` |
| `src/lib/ops-actions.ts`                | Valid ops transitions + queue membership                                                                                                                                                                                                                                                                                                                           |
| `src/components/ui/`                    | shadcn/ui primitives + GRIDGO-specific components                                                                                                                                                                                                                                                                                                                  |
| `src/components/shell/`                 | App shell, nav rail, RoleGate                                                                                                                                                                                                                                                                                                           |
| `src/lib/theme.ts`                      | Portal theme choice: `resolveTheme` (explicit `.light`/`.dark` class, else device), `applyTheme`, and the pre-paint boot script; `ThemeToggle` in the header is its only control                                                                                                                                                                                   |
| `src/app/supplier/`                     | Supplier partner surfaces                                                                                                                                                                                                                                                                                                                                          |
| `src/app/ops/`                          | Operations surfaces — overview, **orders** (payment confirmations + QA on the workspace), service-line review, dispatch, **riders**, **pickup escalations**, **milestone payouts**, claims, recovery, schedule, settings, audit                                                                                                                                      |
| `src/app/ops/_lib/`                     | Ops-only pure helpers (payment queue, overview buckets, matching explainers, dispatch board, schedule events, error copy) — tests under `_lib/__tests__`                                                                                                                                                                                                       |
| `src/components/riders/`                | Live rider map shared by Operations and Super Admin: `RiderLiveView` (page body), `RiderMap` (Leaflet from CDN on OpenStreetMap tiles toned to the theme in CSS: greys in light, inverted in dark; vehicle pins, pickup/drop-off pins, road route in theme colours), `useRiderRoutes` (one road route per rider, refreshed after 40 m of movement), `VehicleGlyph` |
| `src/lib/vehicle.ts`                    | The five rider vehicle types as plain-language labels and one glyph set (lucide path data; motorcycle and van drawn on the same grid) used by map pins, the dispatch board and the roster                                                                                                                                                                          |
| `src/lib/osrm.ts`                       | Road routes from the public OSRM demo (keyless, rate-limited, no SLA) with a straight-line fallback that never invents a travel time; the one sanctioned non-API `fetch` besides the SSE stream                                                                                                                                                                    |
| `src/components/orders/`                | Order-shaped views: `OrderWorkspace` (ops + Super Admin inbox), `MoneyBreakdown` (ops/super **only**), `PaymentSummary`, `MilestoneList`, `OrderMeta`, `Timeline`                                                                                                                                                                                                  |
| `src/components/approvals/suspended-accounts.ts` | Suspended accounts across the approvals queue (`?show=suspended`, deep-linked from Roles) and Roles: banner wording, the legacy "Verification suspended" placeholder read as "no reason", and what reinstating restores. `ReinstateDialog` restores through `POST /approval-cases/:id/restore` with `restoreServiceIds` (lines `suspendedWithAccount` pre-ticked); without `suspendedServiceLines` from the API it restores the account only and says so. |
| `src/app/admin/`                        | Super Admin surfaces — including `broadcast`, the push megaphone                                                                                                                                                                                                                                                                                                   |
| `src/app/admin/tracker/` + `src/app/admin/_lib/tracker.ts` | Super Admin Tracker: the tracker sheet read live from GitHub issues labelled `tracker` (API contract `gridgo-api/docs/TRACKER_API.md`). Sections/statuses/filters/decision limits live in `_lib/tracker.ts`. Status is editable (confirmed, optional audit note), and Super Admin can pin/unpin shared priorities without changing status; a Needs decision item opens the Decision panel (text + up to 6 PNG/JPEG/WebP/PDF of 10 MB, uploaded as `tracker_decision` only on save; attachment links are signed and fetched on click). Above the text, the item's `decisionQuestions` render as radio groups (letter tile = radio, Recommended badge, Something else box) that write `Q1: A, Label.` lines into Your decision; rules in `_lib/tracker-decision.ts` (choices replace only the lines they wrote, never hand-edited ones). No questions but `decisionMarkdown` → read-only markdown, built as React elements, never HTML. `503 tracker_not_configured` is a calm "not connected yet" state, never an error. Sheet IDs repeat per section, so control names carry the requirement (`trackerItemName`). Screenshots: `docs/screenshots/tracker/`, `docs/screenshots/tracker-decision-options/` |
| `src/lib/design-links.ts` + `src/components/orders/DesignLinks.tsx` | Artwork design links (`productionItems[].artworkLinks`, contract "Artwork design links" in `gridgo-api/docs/ORDER_MATCH_API.md`): provider by host (never by `formatCode` alone), HTTPS-only hrefs, one row per link (provider glyph + name, opens in a new tab, Copy link). `OrderArtwork` is the artwork block wherever files are listed (workspace rail, QA step, supplier job via `OrderMeta`, `/ops/payouts/:id`). A link-only order reads "Design link: open it to get the file", never "None on file". Screenshots: `docs/screenshots/design-link/` |
| `src/lib/evidence.ts` (`jobFileEvidence`) + `OrderMeta` | The shop's job page draws artwork/mockup plates (each with Download) from `productionItems[]` only, labelled by line ("Artwork · Flyers A5"); an item with several or labelled attachments draws `ArtworkAttachments` instead (`src/lib/artwork-attachments.ts`, also the GRIDGO Team's file check; screenshots `docs/screenshots/several-attachments/`); `artworkFileIds`/`mockupFileIds` are a fallback for orders with no lines. On a two-shop order the order-wide ids carry the other shop's files, and the API still lets either shop read them, so never mix the two lists on a supplier surface. Screenshots: `docs/screenshots/order-file-downloads/` |
| `src/lib/receiptOcr.ts` + `src/components/orders/ReceiptReferenceOcr.tsx` | Reads the reference off a payment proof next to the workspace's Client reference; OCR never confirms a payment. The parser is a copy of `gridgo-client/lib/receiptOcr.ts`: change both together with the same tests. The image is read as bytes from `GET /files/:id/content` (`getFileContent`, the API's own origin), because dev storage is a local-network address that Chrome's Local Network Access check can block; any failure except a 403 falls back to the signed link (gridgo-client#180) |
| `src/lib/counter-check.ts` + `src/components/orders/CounterCheck.tsx` | The rider's counter check (contract "Rider pickup checklist and escalation" in the API doc): the workspace's **Counter check** row between Production and Delivery shows the six checks, counted against expected per line (`pickupCountItems[].itemName` labels, matched by `lineItemId`, `null` for pre-line-item orders), the failure note and photos, the shop's signature (drawn on white), and earlier failed attempts from `GET /escalations?orderId=`. Absent `counts` read "Not recorded", never zero. Resolve goes through the shared `ResolveEscalationDialog` (also on the escalations queue) and never authorizes transport. A counter check is a custody gate, not a payout stage: add no packing share. Escalation notices with an `orderId` open the order. Screenshots: `docs/screenshots/counter-check/` |
| `src/lib/production-progress.ts` + `src/components/orders/ProductionProgress.tsx` | Progress photos (contract "Production progress photos" in the API doc): a shop cannot pack (`production`/`supplier_self_qc` → `supplier_self_qc`/`ready_for_dispatch`) without one attached JPEG/PNG/WebP; a start-of-production image counts, a PDF does not (`409 production_photo_required`). `productionProgress` (signed `downloadUrl`, refreshed via `/files/:id/download-url` when missing/expiring) drives the gallery and the "Waiting for a progress photo" frame on the workspace Production row and the supplier job. An absent field (older API) means unknown, never missing: nothing blocks. Supplier uploads `production_photo` and attaches `{orderId}`; `409 production_photo_upload_not_allowed` reloads. Staff "Move to ready for dispatch" (`CorrectProductionDialog`) needs a reason (`400 production_override_reason_required`) and is shown from `GET /audit?action=order.production_override`. Screenshots: `docs/screenshots/progress/` |
| `src/lib/production-penalties.ts` + `src/components/production-lapses/` + `src/components/settings/ProductionPenalties.tsx` | Late-production penalties (contract `gridgo-api/docs/PRODUCTION_PENALTIES_API.md`, gridgo-api#123). `/ops/late-production` and `/admin/late-production` (one component, links stay in the tree): every shop with a late job, problem shops first, read one shop at a time (`GET /users/:id/production-lapses`, shop list from `/admin/shop-rankings`; a shop that fails to read is named, never counted as on time), and `/…/late-production/:supplierId` with how late (from the order's `readyAt`), tier, the exact warning text, the deduction and what is still owed. The tier bands, 30-day window and 2-point/10-point ranking rule are API constants in the lib; the three rates and `deductionsEnabled` are settings, read from `productionPenalty`. Only Super Admin writes them (`PATCH /settings` with the complete object, its own save with its own confirmation, never carried inside "Save settings"). Since gridgo-api#223 the API takes no new deduction whatever `deductionsEnabled` says, so the card only offers turning a switch left on off, and the late-production screens read "Warnings only" and link to Shop performance. `remainingBalanceMinor`/`deductionMinor` are 0 until assessed, never a quote. Stage `amountMinor` is net; `productionDeductionMinor` shows on the stage lists. Screenshots: `docs/screenshots/late-production/` |
| `src/lib/shop-money.ts` + `src/components/shop-money/` + `src/components/settings/ShopMoneySettings.tsx` | Shop balances and daily payouts (gridgo-api#416, routes in `gridgo-api/src/shop-money.js`), one desk at `/ops/shop-money` and `/admin/shop-money` ("Daily payouts", Money group), with Shops and Riders tabs (Riders: `src/lib/rider-payouts.ts` + `src/components/rider-payouts/`, gridgo-api#509). Shops tabs: Daily run (the latest `run:<Manila date>` by lane: ready to prepare, prepared or unknown, recorded, owes GRIDGO, below the minimum, held), Transfers, Balances. Prepare freezes the amount and the receiving QR; the slip shows only the frozen figures. Record retypes the amount (must equal `netAmountMinor`), needs the receipt (uploaded once through `uploadPayoutReceipt`, reused on retry), reference and a "sent once" tick; Outcome unknown keeps the money reserved and says not to send again; Not sent needs a reason and a "no money was sent" tick. Only the payer or Super Admin acts on a prepared transfer. Pay GRIDGO confirmations restate shop, amount and reference. Counter cash per shop is a Super Admin switch with a reason. The payout settings card in Operational settings is its own save (`shopMoney` plus a reason). Every write disables while pending and drops a second press. Screenshots: `docs/screenshots/shop-money/` |
| `src/lib/file-check.ts` + `src/components/orders/FileCheckQueue.tsx` | Operations' file check (gridgo-api#122, contract "Artwork checkout gate and Operations handoff" in `gridgo-api/docs/ORDER_MATCH_API.md`). No shop hears of an order until its file passes. The Orders queue's **Quality check** stage is the file-check queue: new arrivals first, then paid files by longest wait from `fileCheck.requestedAt`, a wait that keeps counting on the reader's clock (30 min "waiting long", 2 h "overdue": portal choices, words plus colour), the artwork per row (links HTTPS-only), Pass (shows the artwork and the four `QA_CHECKS`, then `needs_qa → supplier_assigned`) and Send back (`→ client_correction` with the client-visible `note`; blank is `400 file_check_reason_required`). Files still in payment review are listed beneath ("Payment first") with the same clock; sent-back orders show the reason. A row that arrives while the page is open is marked New until opened in that tab. Screenshots: `docs/screenshots/file-check/` |
| `src/lib/shop-changes.ts` + `src/components/orders/ShopChanges.tsx` + `src/components/shop-changes/` | When a shop cannot take, keep or meet an order (gridgo-supplier#102 and #101; contracts `gridgo-api/docs/SHOP_RECOVERY_API.md`, `ORDER_RESCHEDULE_API.md`). Workspace rows **Shop acceptance** (the one-opening-hour window from `shopAcceptance.deadlineAt`, never 60 wall minutes; every timeout/decline/cancellation from `GET /ops/shop-failures` with its stage and reason; the recovery and any replacement; Operations' **Move to another shop** (`POST …/shop-recovery/start`, cause `late`/`gridgo`/`client` plus an audited reason); and, through `src/lib/shop-move.ts`, the substitute-shop price rule on each offer and every `shopMoves[]` entry, gridgo-api#225: a cheaper shop refunds the client, GRIDGO covers a dearer one up to the Super Admin setting `shopMoveCoverBps` (`ShopMoveCover`, its own save; read-only on the desk), and above it the client's "pay the rest" is a fee-free change request Operations verifies under Special instructions while the recovery is `awaiting_payment`; `OrderMoneyLines` adds the move's money lines only when the API sends them) and **Deadline request** (both dates, the client's answer, Record a resolution via `POST …/reschedule-request/resolve`, which lifts only that hold). `/ops/shop-changes` and `/admin/shop-changes` (one component, "Dropouts & delays") lead with **Needs Operations**: recoveries in `ops_review` (a share was already paid, so GRIDGO offered no replacement; the API has no resolve endpoint for these, so the row explains and links the order) and deadline requests whose hold only Operations can lift; then the dropout and request logs. Its rail count is yellow (orders stop until Operations decides). An API without deadline requests (404) says so. Screenshots: `docs/screenshots/shop-changes/` |
| `src/lib/hub-pickup.ts` + `src/components/settings/HubPickupSettings.tsx` | Hub pick-up hours, closures and flat fee (gridgo-client#158, contract "Hub pick-up settings" in the API doc), next to the delivery zones in Operational settings. Super Admin only (`403` for anyone else; settings are Super Admin's screen); its own save with the complete `{schedule, feeMinor}` and the `expectedVersion` handshake. Ships at ₱0 and `schedule: null`, which reads "Not set yet", never an open week; a first non-zero fee warns before saving. Mounted with `canEdit` from the tree; Operations' `/ops/settings` is the Super Admin only screen, so in practice only Super Admin sees it. Screenshots: `docs/screenshots/hub-pickup/` |
| `src/lib/refunds.ts` + `src/components/refunds/` | Client refunds (available-funds settlement, contract `gridgo-api/docs/REFUNDS_API.md`): the inbox (`/ops/refunds`, `/admin/refunds`, `?order=` opens that order's request for inbox notices) and the case (request → client's receiving QR → server preview then settlement → one reserved payer → recorded transfer). Approval sends nothing and never reads "refunded"; the wallet screenshot is "Wallet transfer evidence", never a receipt; every `reason` except the shop agreement and delivery note is client-visible. Writes carry `Idempotency-Key` (one per body, `useCommandKeys`) and `expectedVersion`. Late cases are Super Admin's; an unconfirmed transfer offers only "record the same transfer" or "no money left". Settlement supersedes unpaid shares (`superseded`, shown "Replaced by settlement", never paid) and adds one `supplierSettlementPayouts` item (`SettlementPayouts`, released on `/ops/payouts/:id` or the case). Screenshots: `docs/screenshots/refunds/` |
| `src/lib/baskets.ts` + `src/components/orders/BasketPanel.tsx` / `BasketPayment.tsx` / `ShopModeChip.tsx` | Multi-shop checkout (contract `gridgo-api/docs/MULTI_SHOP_CHECKOUT_API.md`). A basket is one client payment over delivery groups: a shop delivers once, by its earliest product date, unless the client split it into separate deliveries (`gridgo-api/docs/SHOP_DELIVERIES_API.md`); a shop's deliveries share a label, so use order IDs as keys, show each group deadline, and name a split one "Delivery 1 of 2" (`deliveryPositionLabel`/`groupName`) with its own delivery fee line; each group is an ordinary order (`basketId`, `groupLabel` "Shop A"…, never the trading name) with its own job, rider, payout and refund. The Orders queue (and its file check) tags every row `Single-Shop` or `Grouped order, N groups`, counting a basket's groups from the order list. A group's workspace shows the basket panel (the one payment, each group's money via `OrderMoneyLines`, the sum against the payment, the combined receipt on demand); its Payment step confirms or rejects **the basket** (`POST /baskets/:id/payment/{confirm,reject}`): a group's own payment routes answer `409 basket_payment_required`. Dispatch, file check, payout release and refunds stay per group order. Finance counts each group once and never adds a basket total on top. Screenshots: `docs/screenshots/multi-shop/` |
| `src/lib/organization-discount.ts` + `src/components/orders/OrderMoneyLines.tsx` + `src/components/settings/OrganizationDiscount.tsx` | Organization discount (contract `gridgo-api/docs/ORGANIZATION_MONEY_API.md`): an approved organization's discount on the shop price, funded **only** from GRIDGO's service fee. Since gridgo-api#155 `serviceFeeMinor` is **net** (what GRIDGO keeps); `grossServiceFeeMinor` and `organizationDiscountMinor` ride beside it, and `totalMinor` is already after the discount. Read them through `orderFeeSplit`; `OrderMoneyLines` is the one money-line list (workspace rail and every basket group). Settings: `organizationDiscountRateBps`, never above a flat `serviceFeeRateBps` (`400 organization_discount_exceeds_service_fee`); the card checks it both ways before Save. Under service fee brackets (`serviceFeeSchedule`, gridgo-api#220) the API caps each order's discount at its own fee instead, and the card does not refuse it. The client sees the discount in pesos, never the fee. Screenshots: `docs/screenshots/organization-money/` |
| `src/lib/statements.ts` + `src/components/organizations/` | Organizations list (`/ops/organizations`, `/admin/organizations`, `GET /ops/organizations`) and the spend statement at `/…/organizations/[userId]/statement` (`GET /ops/organizations/:id/statements`, `period=this_month|this_quarter` or inclusive Manila `from`/`to` ≤ 366 days; PDF/CSV through `downloadOrganizationStatement`). Read-only and always marked "Not a tax document". `/…/organizations/[userId]` itself is the organization page (officer of record, notices). |
| `src/lib/referrals.ts` + `src/lib/api/referrals.ts` + `src/components/referrals/` | Invite a friend referrals desk (`/ops/referrals`, `/admin/referrals`; contract `gridgo-api/docs/INVITE_FRIEND_API.md`, api#596). Reads `GET /ops/referrals` (status, `inviterId`, `clientId`, paging) and shares `TesterBudgetCard`; Super Admin cancels (`counted`/`paused`/`rewarded`) and resumes (`paused` while switch is on) with an audited reason; Operations is read-only. `referral_*` notices open the desk. |
| `src/components/issue-reports/`        | Issue reports desk (`/ops/issue-reports`, `/admin/issue-reports`) for the website's public Report an issue form (`gridgo-api/docs/ISSUE_REPORTS_API.md`). Statuses `new · tracked · published · dismissed`; `tracked` carries `trackerIssueUrl`, checked by `tracker-link.ts` against `https://github.com/gridgoph/<repo>/issues/<n>` before sending (the API refuses anything else) and shown as a `StatusChipLink` ("Tracked: gridgo-web #62", new tab). The link survives `published` and is cleared by the API on `new`/`dismissed`. The link, its chip and its field are Super Admin only (`trackerLinks`, passed by `/admin` alone): Operations sees the status with no GitHub link or wording, sends no `trackerIssueUrl` (the API answers `403 tracker_issue_url_forbidden` and keeps the stored link), and GitHub addresses in report text read "[link hidden]". Operations and Super Admin can pin/unpin shared priority reports independently of status, verdict, and tracker links. The desk opens on verdict tabs (Needs review · Valid · Duplicate · Spam · All, counts from `triageCounts`) above one toolbar (search, status, category, label, received, suggestion, priority; removable chips); the tab, filters and open report live in the URL (`viewFromSearch`/`searchFromView` in `triage.ts`). The AI suggestion is shown apart from the staff verdict and taken with Accept suggestion, per report or in bulk; bulk writes (`bulk.ts`) are one PATCH at a time with progress, Stop, and every failure named and left selected; Retry resends exactly the failed writes (never the current selection), and reports a stopped run never reached are finished only through their own confirm; each recovery folds back into its batch (`mergeRecovery`), so the other unresolved reports stay listed and selected. A report opened from a link outside the view loads under its own request generation (`navRef`), so a later row, link or view change wins. Search is client-side over up to 500 loaded reports (the API has none). The desk fills the window: the list scrolls on its own and loads 25 at a time (`before=<last id>` keyset paging, `paging.ts`; counts decide whether more remain only when the view's total is known; an API without `before` falls back to a longer first page), the open report pins its actions at the bottom of its panel, and below 1024px it is list (cards, filters in a sheet below 768px), then report with All reports back. Screenshots: `docs/screenshots/issue-reports/`, `docs/screenshots/issue-reports/verdict-tabs/` |
| `src/lib/file-retention.ts` + `src/components/files/` + `src/app/admin/file-retention/` | File retention (gridgo-api#131, contract `gridgo-api/docs/STORAGE_API.md`). Early deletion is Super Admin only: `FileDeletionAccessProvider` in `src/app/admin/layout.tsx` grants `deleteEarly`, the ops layout only `readRecord`, the supplier tree nothing. `readRecord` works for Operations because the API's narrowed audit read lets it ask for exactly these records (see [Settings and audit](#settings-and-audit-access)). A plate offers "Delete early" only with `deletable` (order files, never account QR plates) inside a granting tree; `EarlyDeleteFileDialog` shows the file, needs a written reason (≤ 2,000) and a cannot-be-undone tick, and explains `409 file_retention_hold`. A deleted file's metadata answers 404, so who/when/why comes from the audit log (`file.early_delete` / `file.retention_delete`): `DeletedFilePlate` per plate, `OrderFileDeletions` in the workspace rail (deleted progress photos leave the gallery). `/admin/file-retention` shows the periods (doc words, read-only), dry-run counts (`GET /admin/files/retention`, read-only) and the automatic-deletion state. That switch is the API's `GRIDGO_FILE_RETENTION_DELETE_ENABLED` deployment flag with no endpoint, so the page shows it and never flips it. Never call a non-dry-run clean-up from here. Screenshots: `docs/screenshots/file-retention/` |
| `src/app/admin/season-windows/` + `src/app/admin/_lib/season-windows.ts` | Super Admin season windows (contract `gridgo-api/docs/SEASON_WINDOWS_API.md`): name, inclusive Manila dates, Normal/Busy/Peak, the client message (Super Admin writes it). Each card shows when the home banner shows (42→28 days before start, `bannerTiming`; a season created too late gets "No banner") and what its one notice will do (`noticeLine`); the editor previews the client's banner as gridgo-client draws it. The **Pre-season notices** switch is off by default, waits for the dry-run count, and turns on only through a confirmation that restates the reach and anything due within a minute, with an audited reason. Never turn it on in testing. Track shades are `--season-track-*` (info at three strengths, as the client calendar). Screenshots: `docs/screenshots/season-windows/` |
| `src/lib/client-applications.ts` + `src/components/approvals/ApplicationReview.tsx` | Organization/business applications inside the existing `business_client` approval case (contract `gridgo-api/docs/ORGANIZATION_ACCOUNTS_API.md`). The checklist comes from the track (organization, sole proprietor, partnership/corporation), never from what was sent, so a gap shows. A pending case is decided only in the review sheet: each document is opened and marked Looks right / Send back (marks are a review aid, not stored), Approve opens when every document on file looks right, Send back is `reject` with the reason the marks write, and a business case can `request-business-permit`. A name-only case from before the checklist (`schemaVersion !== 1`) cannot be approved. A pending organization case with a `currentOfficer` is a handover: the current officer stays until approval. Verification files are Ops/Super Admin only. Screenshots: `docs/screenshots/organization-review/` |
| `src/lib/organizations.ts` + `src/components/organizations/` | One organization at `/ops/organizations/:userId` (and `/admin/…`): officer of record, dated `OfficerHistory` (also in the review sheet), the quarterly confirm-the-officer schedule, and the notice composer (`POST /ops/organizations/:userId/notice`, title ≤ 160 / body ≤ 2,000, one `Idempotency-Key` per wording, confirmed because it cannot be unsent; it reaches the shared organization login, never past officers). The organizations list and `…/:userId/statement` belong to the organization money screens. |
| `src/lib/hub-desk.ts` + `src/components/hub/HubDesk.tsx` | Hub pick-up desk at `/ops/hub` and `/admin/hub` (contract `gridgo-api/docs/HUB_HANDOVER_API.md`): waiting orders (Operations' first: third missed hub day or a paid redelivery request; never forfeited), every staff member's handover count plus the paged log (`before` cursor), and QR/code mismatches. Read-only: staff hand out in the GRIDGO Admin App. Screenshots: `docs/screenshots/hub-staff/` |
| `src/app/admin/staff/` + `src/app/admin/_lib/staff.ts` | Super Admin staff: invite with a role (the code is shown once and never readable again), revoke unused invites, add roles (`canHandout`), reassign or suspend staff, handover counts from `/ops/hub/handouts` `staffTotals`. No staff role grants Operations or Super Admin. |
| `src/lib/upload-errors.ts`              | The real reason an upload failed (`415 invalid_file_type` with `reason`/`allowedContentTypes`, `413 file_too_large` with `maxMiB`). "File storage is unavailable" only for `503 minio_unavailable`/`storage_initializing`. Never show the API `message` (it names internal purposes). |
| `src/app/admin/_lib/broadcasts.ts`      | Announcement rules: audience order/copy, lock-screen budget, session resend check, reach reading                                                                                                                                                                                                                                                                   |
| `src/app/admin/catalogue/_components/DangerZone.tsx` | The one delete on the chart editors (category + print job): typed-code confirmation, then the API's `409 catalog_entry_in_use` / `catalog_entry_shipped` breakdown with "Hide from new listings" (`active:false`) as the fallback. Copy rules in `_lib/danger.ts`; contract in `gridgo-api/docs/TAXONOMY_API.md` § Delete. Build-shipped entries can never be hard-deleted: the seed appends them back. |
| `src/app/globals.css`                   | Design tokens + shadcn semantic CSS variables                                                                                                                                                                                                                                                                                                                      |
| `components.json`                       | shadcn CLI config (style: `base-nova`, Base UI)                                                                                                                                                                                                                                                                                                                    |
| `.agents/skills/shadcn/`                | Committed shadcn agent skill — use it for UI work                                                                                                                                                                                                                                                                                                                  |

## Design tokens

Ported from `gridgo-client/constants/theme.ts` and `global.css`.

- Status is never colour alone — use `StatusChip` (icon + label).
- `tailwind-merge` reads the type-scale utilities (`text-h3`, `text-body`, `text-caption`, `text-nav`, …) as text _colours_, so inside any `cn()`-merged primitive (`Badge`, `PopoverTitle`, `SheetTitle`, descriptions) a type utility silently drops the real colour class, or the colour drops the size. Keep type and colour classes off merged primitives (wrap the text in a plain `span`, or set the family inline) — this is why the Desk bell count once rendered as a blank dot.
- Spacing base 4px; radii field 12 / card 16 / pill 999.
- Breakpoints: mobile &lt;768, tablet 768–1023, desktop 1024–1439, wide 1440+.
  **All five must stay declared in ascending order in the `@theme` block of `globals.css`.**
  Tailwind v4 emits breakpoint media queries in theme-declaration order, not numeric
  order — leaving `sm`/`2xl` at their defaults while redefining `md`/`lg`/`xl` puts the
  `sm` block last, and `sm:` then silently beats `lg:` and `xl:` at every width above
  640px. That flattens every responsive step on any element that uses both.
- Face: **Instrument Sans** (`--font-sans` / `--font-bold` / …), replacing the earlier Geist and Satoshi stacks.
  Self-hosted from **one variable file** (`wght` 400–700) in `public/fonts`, in two
  subsets. **Both are required**: the peso sign (₱ U+20B1) is latin-ext, and this portal
  is mostly money — ship only the latin file and every price silently falls back to
  system-ui mid-sentence.
  The four family tokens are **pinned-weight aliases** over that one file
  (`InstrumentSans-Regular` 400 / `-Medium` 500 / `-Bold` 700 / `-Black` 700). They exist
  because a CSS custom property carries only the family, not the weight, and ~65 call
  sites select their weight by family name. A single-value `font-weight` descriptor pins
  the variable axis for that face, so a call site never names a weight. Add a role by
  adding an alias, not by changing call sites.
  Instrument Sans stops at **700**, so `--font-black` and `--font-brand` are no longer a
  distinct step from `--font-bold` — the former Satoshi Black (900) has no equivalent.
  Self-hosted **Archivo** variable
  (`public/fonts/Archivo-{latin,latin-ext}.woff2`, SIL OFL 1.1 in `Archivo-OFL.txt`) is
  exposed through the `gg-shop-num` utility class for shop ticket numbers, codes, and money;
  Instrument Sans is used elsewhere.

## shadcn/ui foundation

This portal uses **shadcn/ui** (Base UI, `base-nova` style) as the component foundation, themed with GRIDGO tokens in `src/app/globals.css`.

Component patterns are in `.agents/skills/shadcn/SKILL.md`. The portal uses Base UI and its shared toast manager.

### How to add a component

```bash
npx shadcn@latest add <name>
```

- Components land in `src/components/ui/`.
- Theme variables live in `src/app/globals.css`.
- After add, skim the file for focus rings / heights that violate the a11y floor (44×44, GRIDGO 2px outline) and align if needed — prefer global CSS over per-file paint.

### Token mapping (shadcn ← GRIDGO)

Defined once in `src/app/globals.css`. Stock components consume these with no local overrides.

| shadcn variable                      | GRIDGO meaning                                           |
| ------------------------------------ | -------------------------------------------------------- |
| `--background`                       | canvas                                                   |
| `--foreground`                       | text-primary                                             |
| `--card` / `--popover`               | surface                                                  |
| `--primary` / `--primary-foreground` | **monochrome accent** (structural fill) — **not yellow** |
| `--secondary` / `--muted`            | surface-variant                                          |
| `--muted-foreground`                 | text-muted                                               |
| `--accent` (shadcn hover surface)    | surface-variant                                          |
| `--destructive`                      | error                                                    |
| `--border` / `--input`               | outline                                                  |
| `--ring`                             | text-primary (fallback only; focus uses outline)         |
| `--radius`                           | 12px (field); fixed sm/md/lg/xl = 8/12/16/24             |

Light + dark pairs match mobile. With no explicit choice the device preference applies through `prefers-color-scheme`; the header `ThemeToggle` (left of the bell) offers System, Light and Dark: Light or Dark sets a `.light` or `.dark` class on `<html>` and remembers it per browser in `localStorage`, and System clears both (`src/lib/theme.ts`, boot script inlined by `src/app/layout.tsx` so a remembered choice never flashes). `.light` wins over a dark device preference; `.dark` is also what shadcn tooling expects.

### Button variant → GRIDGO role

| Variant                                 | Role                       | Yellow?                                       |
| --------------------------------------- | -------------------------- | --------------------------------------------- |
| **(default) / `outline` / `secondary`** | Neutral outlined control   | **No**                                        |
| `primary`                               | Sole page/panel CTA        | **Yes — action-yellow only here**             |
| `default` (shadcn filled)               | Monochrome structural fill | No                                            |
| `destructive` / `danger`                | Error / decline path       | No                                            |
| `ghost` / `link`                        | Quiet / text actions       | No (`link` may use brand gold for text links) |

1. A bare `<Button>` defaults to the `outline` variant.
2. CSS `--primary` maps to the monochrome structural fill; yellow is used on the Button `primary` variant, the skip link, and the active rail item on the dark rail.

### Shared component constraints

- Focus treatment: global 2px `outline` on `--foreground` — do not reintroduce `ring-3` as the only focus signal
- Font stack: Instrument Sans via the `--font-*` aliases; Archivo via `gg-shop-num` for shop numbers, codes, and money
- Touch target floor (min 44×44)
- Status meaning (always `StatusChip` with icon + label + tone)

### Forms, tables, overlays (kit for remaining screens)

| Need                           | Use                                                                                                                    |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| Form layout + errors           | `Field` / `FieldGroup` / `FieldLabel` + `Input` / `Textarea` / `Select` (`data-invalid` + `aria-invalid`) |
| Dense queues                   | `DataTable` (`src/components/ui/data-table.tsx`) — TanStack Table; cards below 768px                       |
| Modal                          | `Dialog`                                                                                                   |
| Tablet secondary detail        | `Sheet`                                                                                                    |
| Tabs / tooltips / toast        | `Tabs`, `Tooltip`, `toast` + root `Toaster`                                                                |
| Loading / empty                | `LoadingBlock` / `Skeleton`, `EmptyState`                                                                  |

Root layout already wraps `TooltipProvider` and `Toaster`.

### DataTable

`src/components/ui/data-table.tsx` runs on **`@tanstack/react-table`**: a column header that
is the sort control, a toolbar, faceted filters with live counts, a column-visibility
menu, and pagination.

Columns are authored as `DataTableColumn<T>` and compiled to TanStack `ColumnDef` by
`toColumnDefs`. That descriptor stays because a GRIDGO queue renders twice — a table on
desktop and labelled cards below 768px — and `header` + `primary` + `hideOnMobile` is the
pairing a bare `ColumnDef` cannot express. `ColumnDef` is re-exported for screens that
need raw TanStack columns.

- `facets` — opt in per screen; values must equal `String(sortValue(row))`.
- `pageSize` (default 10) — the footer only mounts when there is a second page.
- `loading` — skeleton rows that hold the table's layout.
- `empty` — the page's own empty state, used only when there is genuinely no data. A
  filtered-to-nothing table says so separately and offers to clear the filters.
- Row actions are pinned to the trailing edge on desktop, so wide rows never scroll them
  out of reach; on mobile they sit on the card. Author them with `DataTableRowAction`
  (icon + tooltip, `aria-label` is the verb). The Actions column is centered; desktop
  is icon-only, mobile cards show the verb so the control is never a mystery glyph.
- Toolbar controls obey the GRIDGO 44×44 floor rather than shadcn's 32px density.

## Auth and role boundary

1. Clerk owns sign-in, Google/password recovery, session cookies, JWT refresh, and logout.
2. Middleware requires only a signed Clerk session for `/`, `/supplier/*`, `/ops/*`, and
   `/admin/*`; it never reads a role or authorization claim. A signed-out bounce uses
   `publicRequestUrl` so its login return cannot expose a container-only origin. The
   reverse-proxy and production-fallback contract is owned by `docs/DEPLOYMENT.md`.
3. `AuthProvider` loads `GET /auth/me` for identity and the complete database membership
   list. The root uses that list only to choose a stable initial portal workspace.
4. Every role layout calls its fixed projection through `RoleGate`:
   `/auth/me/supplier`, `/auth/me/ops`, or `/auth/me/admin`. Only a successful projection
   mounts the page tree. Clerk claims/metadata, the legacy `user.role`, app state, and route
   parameters never grant access. A multi-membership identity may use every projection it
   has.
5. `RoleGate` revalidates its fixed projection on every in-tree navigation. It keeps an
   already-authorized tree visible while refreshing, then removes access on a definitive
   denial so membership changes take effect without a reload.
6. An authenticated but unmapped identity, or one with no portal membership, gets the
   access-not-assigned screen and can sign out to use another account.
7. A suspended or rejected shop keeps its supplier membership (the projection allows it)
   but ordinary work endpoints answer `403 forbidden`. `RoleGate` reads the projection's
   `approvalCase` (`withdrawnStanding`, `src/lib/auth/account-standing.ts`) and renders
   `AccountStandingNotice` **instead of** `AppShell`, so the live stream, rail counts and
   work-page reads never mount; legal and privacy self-service stays available after
   membership verification. A 403 from any supplier endpoint (`onForbidden` in the API
   client) re-checks the projection, closing the workspace mid-session too. Pending shops
   keep their workspace. Reuse the notice (status + reason props) for other withdrawn
   accounts rather than a second screen.
8. An **account hold** (`accountStatus` `suspended`/`removed`, via
   `PATCH /users/:id/account`) is a separate axis from accreditation (7). `RoleGate`
   reads it from `/auth/me` and from every projection (`accountHold`), and any role
   re-checks on `403 account_suspended`/`account_removed`; `AccountStatusNotice` then
   replaces the work shell; supplier legal and privacy pages remain available after the
   fixed membership projection succeeds. On Roles, "Account" stays accreditation and
   "Standing" is the hold, each with its own facet. Screenshots: `docs/screenshots/account-standing/`.

`/login` never offers sign-up: `SignIn` uses `withSignUp={false}` and
`transferable={false}`. Clerk still draws its "Don't have an account? Sign up" footer while the
instance allows public sign-up, so `SIGN_IN_APPEARANCE` (`src/app/login/LoginAuthPanel.tsx`)
hides `footerAction__signIn` only (never all of `footerAction`, which also carries "Use another
method"). The one sign-up route is `/signup`, a print shop's own guided sign-up
(gridgo-web#328): public, supplier only, with no role selector; enrollment creates a
supplier membership and nothing else, and Staff, Operations and Super Admin are never
created there (`src/lib/auth/__tests__/web-signup-cannot-reach-staff-trees.test.tsx`). The public
page still never names an account; `scripts/assert-no-account-addresses.mjs` checks the
emitted client and server output, and the login tests enforce sign-in-only behavior.

Log out must end the Clerk session first
(`await clerk.signOut({ redirectUrl: "/login" })`) and only then clear portal
identity. `ClerkProvider` sets `afterSignOutUrl="/login"`. `/login` mounts
`<SignIn fallbackRedirectUrl="/" />` only while signed out — a leftover session
must stay on `/login`, not bounce home.

Clerk's rotating JWT is attached as `Authorization: Bearer …` by the API client. Never copy
it into a GRIDGO cookie or session storage. `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` is public;
`CLERK_SECRET_KEY` is server-only and must never use a `NEXT_PUBLIC_` prefix.
`scripts/assert-no-clerk-secrets.mjs` scans the complete `.next` build output. Exact build
and runtime placement belongs to `docs/DEPLOYMENT.md`.

Suppliers are external partners. Never serve `/ops/*` or `/admin/*` to them — not even as soft-hidden UI.

## API client contract

**Rule:** pages never call `fetch`. Import from `@/lib/api` (or `@/lib/api/client`). The live inbox stream is the one exception, and it lives in `src/lib/api/notifications.ts` — never `EventSource`, never a JWT on the query string. Pages subscribe through `useLiveReload`.

Authoritative API docs live in the separate `gridgo-api` repo (`ENGINEERING.md`, `README.md`, `PRD.md`). When docs and the running server disagree, **the server wins** — update types here to match observed JSON.

### Local API proxy

The API answers any browser `Origin` that is not in `CORS_ALLOWED_ORIGINS` with `403 origin_not_allowed` and **no** `Access-Control-Allow-Origin`. That is an authorization rule, not a dashboard bug — do not widen production CORS from this repo.

In `next dev`, `getApiBase()` therefore returns `/api/gridgo` in the browser, and `src/app/api/gridgo/[...path]/route.ts` forwards to the configured **loopback** API without `Origin` (the same shape mobile and curl already use). Production builds call `NEXT_PUBLIC_API_URL` directly; the proxy 404s when `NODE_ENV=production` and refuses a non-loopback upstream.

`GET /api/health` still echoes `getConfiguredApiBase()` — the real API origin the bundle was built against — never the proxy prefix.

### Modules

| Module                       | Use for                                                                                              |
| ---------------------------- | ---------------------------------------------------------------------------------------------------- |
| `src/lib/api/client.ts`      | One typed function per endpoint                                                                      |
| `src/lib/api/types.ts`       | Shared shapes (Order, User, Claim, …)                                                                |
| `src/lib/api/constraints.ts` | Split-payment and milestone gates, payout-hold helpers, issue-window bounds, plain-language guidance |
| `src/lib/format.ts`          | `formatPhp` / dates — money stays in **PHP minor units** through the client; format only at the edge |

### Client coverage (spine)

Auth: `getAuthMe`, `getPortalRoleProjection`.
Orders/jobs: `listOrders`, `listJobs`, `getOrder`, `createOrder`, `transitionOrder`.
Credits: `creditBalance`, `grantCredits` (super). Credits are a **grant ledger only** — never a way to pay for an order.
Payments: `submitPayment` (client), `confirmPayment`, `rejectPayment` (ops/super); a multi-shop group's payment is the basket's: `getBasket`, `confirmBasketPayment`, `rejectBasketPayment`, `getBasketInvoice`.
Organizations: `listOrganizations`, `getOrganizationStatement`, `downloadOrganizationStatement` (ops/super).
Milestones: `releaseMilestone`, `uploadPayoutReceipt` + `releaseMilestoneWithReceipt` (ops/super; the wallet receipt screenshot and reference land on the released share).
Settings: `getSettings` for operational reads. Super Admin manages settings. Operations has a narrow rider offer timeout exception.
Escalations: `listEscalations`, `resolveEscalation` (ops/super).
Files: `getFile`, `getFileDownloadUrl`.
Payout account (where a shop gets paid): `getMyPayoutAccount`, `updateMyPayoutAccount`, `removeMyPayoutAccount`, `uploadPayoutQr` (supplier), `getSupplierPayoutAccount` (ops/super). Operations also reads it as `order.supplierPayoutAccount`.
Users: `listUsers`, `getUser`, `updateUserRole` (super), `setUserVerification` (ops/super).
Zones: `listZones`, `createZone`, `updateZone`.
Taxonomy: `getTaxonomy`, create/update category · material · finish.
Supplier services: `listSupplierServices`, `getSupplierService`, `createSupplierService`, `updateSupplierService`, `submitSupplierService`, `verifySupplierService`, `suspendSupplierService`, `withdrawSupplierService`.
Matching: `getEligibleSuppliers`.
Claims: `listClaims`, `getClaim`, `createClaim`, `holdClaim`, `releaseClaim`.
Issues: `listIssues`, `getIssue`, `reportOrderIssue`, `resolveIssue`.
Audit: `listAudit`, `listAuditPage` (super), `listOrderAudit`, `downloadAuditCsv` (contract `gridgo-api/docs/AUDIT_API.md`).
Dispatch: `listDispatchOffers`, `getDispatchLocation`, plus rider helpers for completeness.
Also: `listNotifications`, `listCatalog`, `health`.

### Errors

API returns `{ error: "snake_case" }` with meaningful HTTP status. The client throws `ApiError`:

| Field                     | Meaning                                                                                       |
| ------------------------- | --------------------------------------------------------------------------------------------- |
| `status`                  | HTTP status                                                                                   |
| `code`                    | `error` string (e.g. `forbidden`, `payout_held`, `pof_required`)                              |
| `kind`                    | `unauthorized` · `forbidden` · `not_found` · `conflict` · `validation` · `server` · `unknown` |
| `details` / `detail(key)` | Extra body fields (`maxMinor`, `from`, …)                                                     |

Use `isApiError(err)` and branch on `kind` / `code` — **never** string-match human messages. Map codes to plain recovery copy in the page (design addendum).

### Constraints before rejection

Explain these _before_ the user hits submit when the screen can know:

- A milestone waits on what its `releaseRequires` names: the shop's proof, the rider's delivery evidence, or (escrow plan's last share, no file) the complaint window closed with no claim → `milestoneReleaseBlocker` (mirrors `409 pof_required` / `milestone_not_reached` / `delivery_required` / `issue_window_open`)
- An active claim hold blocks every remaining milestone → `order.payoutHold`, `claimBlocksPayout`, `409 payout_held`
- The balance cannot be submitted before the downpayment settles, and never on an order paid in full up front → `canSubmitBalance`
- Payment cannot be asked for before the client was told the final price → `clientWasNotifiedOfPrice`, `409 assignment_notification_required`
- Client issues only in `issue_window_open` → `canReportIssue`

Copy helpers: `PLATFORM_CONSTRAINT_COPY` in `constraints.ts`; Operations error copy in `src/app/ops/_lib/errors.ts`.

### API honesty

Do **not** mock data behind a real-looking screen. Do **not** edit `gridgo-api`.

If a screen still needs a capability the GRIDGO API does not expose, show an honest unavailable state and note `needs-decision: missing endpoint …` — do not invent a second client.

## Design preview and permanent shop codes

See `gridgo-api/docs/DESIGN_PREVIEW_API.md` and `SHOP_CODES_API.md`. The fixed
workspace response controls the in-memory preview in `RoleGate`. A matching
account and literal `user.designPreview.enabled === true` are required. Any
confirmed refusal, disabled preview, hidden preview 404, or account/role change
removes the preview immediately (a 404 on one preview product is checked against
its list first, see Products below); a transient 5xx/network failure on tab return
for the same verified principal and role masks all layers (including open
portals) behind an opaque modal alert while retrying once before waiting for
refocus or explicit action. PIN workers and fenced test Operations stay outside
it. The ordinary navigation is unchanged.

- In design preview, the sidebar brand header (`SidebarHeader`) and page header
  share `--gg-preview-header-height` (`4.5rem`) and a 1 px subtle bottom divider
  (`--sidebar-border` on the dark rail, `--color-outline-subtle` on the page
  header) across Operations, Super Admin and supplier, both themes, expanded or
  collapsed rail and the portaled mobile drawer (`SidebarHeader` carries
  `data-design-preview` alongside the `:has(.gg-preview-go)` rail rule because
  the mobile sheet portals to `document.body`). At `768px` and wider,
  `[data-design-preview] #main-content` uses `12px` top padding (matching mobile
  `p-3`) with `28px` side and bottom padding so page content clears the header
  divider. The ordinary shell layout stays unchanged.

- `/admin/shop-codes` and `/ops/shop-codes` show the same sign inventory and
  authenticated downloads. Only Super Admin can change the destination,
  paused state or sign status. Each save carries the displayed version, changed
  fields and an audit reason. A conflict requires a fresh read.
- `/supplier/my-shop-qr` requires an active owner in the selected shop. Reads,
  sign requests and downloads carry that shop ID. The QR encodes only the
  validated permanent URL. The rotating team invitation QR remains separate.
- The page gates also protect direct links. The API authorizes every request.
  See `src/components/shop-codes/__tests__/` for synthetic request and recovery tests.

## Owner setup on Today

See `gridgo-api/docs/SHOP_SETUP_API.md`. Only active preview owners see the
four-step banner. Jobs and Knocks take priority. Today uses the same
`GET /me/shop-setup` result for its heading and card. A waiting request can
precede an order, even after setup is complete or snoozed. Failed queue
reads offer a retry and keep the all-clear hidden. Only `shop_not_found`
falls back to checking enabled inboxes for owners without a storefront.
A legacy request summary does not say who should reply.

The server selects the next step and the reminder deadline. Remind me later
posts an empty object to `/me/shop-setup/snooze`. Returning to the tab and
live updates refresh progress. Updates during snooze trigger one fresh read
after the write, unless access was lost. The bars show the selected position.
Only the checklist ticks show completion. Skipping prices to inspect an
unfinished payout QR or photo step makes no write. The photo action uses
the registered preview Shop photos page when available. Until then the
checklist still reports cover status without offering an unavailable link.

A matching `?setup=<step>` returns the owner to Today on a successful weekly
hours, pricing or receiving QR save. Accepting the suggested week explicitly
saves it. Temporary closures, printer width prompts and ordinary edits stay
in their editors. Preview hours and payout requests carry the selected shop,
including QR uploads and signed reads. Switching account, membership or shop
discards drafts and cancels those requests. The checklist changes neither
readiness nor map, matching or payout rules.

## Paper and prices in design preview

When a printer narrows, resolve unsaved wider size switches and prices before saving. A saved scanner width such as 210 mm stays selectable while editing. Only a new preset goes in the patch. Fee-only edits keep the stored measurement.

See `gridgo-api/docs/PAPER_PRICES_API.md`. `/supplier/paper-prices` is under
Listings and on the My shop rail. An active owner or manager can change prices
and equipment. Staff with their own preview sign-in have just the three service
switches. A PIN worker or an ordinary login has no entry. The selected shop
header and role projection must agree with the response.

`/ops/paper-prices` and `/admin/paper-prices` use the shop hours directory to
pick a shop. Both require a reason with each save. Super Admin can follow the
shop's filtered `shop.paper_prices_updated` audit link.

`src/lib/paper-prices.ts` compares the draft with the versioned response.
Changing a switch or narrowing equipment keeps saved prices. Only changed
price cells are sent, in integer centavos. A blank clears a removable rate.
A scanner fee of zero means free scanning when the minimum is zero. Protected
shared price boxes stay read-only and are omitted from edits.
The editor keeps Add products plan pairs together and shows approved rates
beside pending changes. A conflict requires reloading the selected shop.
The width prompt follows `needsPrinterWidth` and saves only the chosen width.

For older Documents listings, each size uses its own saved row. Only when
that row is absent does the grid display and compare against `conversionPrices`.
Never fill individual holes in a saved row, infer a missing rate or copy
option prices into the PATCH. Editing a single Light price sends only that
tier. Approval stays with the existing catalogue review flow.

`?section=` opens a section on arrival. Back to services drops it from the URL,
because every save remounts the form and would otherwise reopen the section.

A size in `readOnlySizes` stays locked even if the listing is editable.
`readOnlyReason` applies to the whole listing. Owners and managers can open
the original listing prices or Add products. Operations must return a changed
pending conversion for revision. Keep all option rates, stored B&W and Full,
the last tier on a size and Light on a pending conversion. The API keeps its
conversion token private, so a pending size without an approved matrix row
is treated as a possible conversion. Restore the cleared rate to focus the
size switch. Pausing a size is a separate choice. Only Save sends edits.

See `src/components/paper-prices/__tests__/` and `src/lib/__tests__/paper-prices.test.ts`.
Run `node scripts/preview-paper-prices.mjs --before` and then run it without
`--before` for the current editor. The harness loads the original editor from
the local integrated baseline and intercepts all requests. Local Playwright
and Chromium can be selected with `PLAYWRIGHT_PATH` and `CHROMIUM`. Light and
dark fixtures at 390 × 844 and 1440 × 960 go to the ignored `out/r12/` folder.

## Shop photos

Preview owners open Shop photos under My shop or from Today. Uploads to
`/files` use `shop_photo` and the selected shop. Only changed slots go to
`PATCH /me/shop-photos` with the album version. A replacement stays separate
from the last approved map photo until review. The new slots do not replace
the ordinary cover or logo.

Operations and Super Admin share the gated `/ops/shop-photos` queue in
`PhotoReviews`. Decisions require a loaded image and the displayed version.
Reload after every decision or conflict. Signed image links stay in memory
and expire to shop initials. See `gridgo-api/docs/SHOP_SETUP_API.md`.

## Confirmed product choices on jobs

Placed preview product orders carry the immutable `productSelection` (and
`agreedTerms` for accepted Ask orders) on `order.productionItems[]`. Read them
through `src/lib/product-selection.ts` and render `ProductSelectionRecord` in
`OrderMeta` (shop job view) and `OrderWorkspace` (`SpecRail` and phone
summary), plus `specComparison`/`quantityFacts` in `src/lib/qa-grade.ts`.
Treat `productSelection` as the source of truth for those lines without
re-reading `options`, recalculating prices, fetching latest listing terms or
showing internal IDs. Legacy and non-preview orders omit `productSelection` and
keep their existing display.

## Products in design preview

The active owner can open Products at `/supplier/products`. The existing Listings
entry and editor remain available. The picker reads preview options for active
categories, examples, types and eligible shop services, plus the artwork registry.
Documents, Plans and Scan and copy link to the corresponding Paper and prices
section even without a service. Never make a draft or review mapping for these.
Added opens the existing product, with Copy for a separate draft. Retired paper
rows still allow deletion. Only the shop's ready uploads become product photos.

A type with a `starter` shows its short name. Search also matches the
registered name, code, examples and description. A missing service leads to
`/supplier/services`. Adding a product never declares a service. Keep the
registered category and choose a service when more than one fits.

Each new selection starts an independent private draft. Copy only the
starter's name, description, groups, shop pricing, production time and file
formats. Label the example prices as editable. If a format is no longer
offered, ask for a fresh selection. Without a starter the editor keeps
its blank defaults. Never seed saved drafts, copies or approved terms.
The API supplies client rates and configured totals, including the cheapest
required choices.

On a known type with a matching illustration, **Use example as cover**
renders the bundled illustration as a PNG and uploads it as a normal
`catalog_item_photo`. Wait for the selected shop's ready file ID.
Review still checks the cover. A custom product needs the shop's own photo,
even after a reviewer assigns a type.

The price step uses the read-only price preview before photos and timing.
Keep malformed peso entries visible across blur and step changes. While a
rate, extra or rush fee is invalid, pause quotes and block draft saves. Only
integer centavos go to the API. Any selected file type without upload
support requires an artwork link, even alongside PDF or other uploads.
Try an order and the completed preview use server totals without creating a cart.
Single-item client rates, table cells, option extras and rush charges are labeled
as one-off estimates ("for 1" / "up to") so larger orders crossing into lower
service-fee bands do not appear to multiply one-off figures; live totals and
tier amounts remain exact server values.
Sample dimensions remain editable if the minimum rounds to zero. A single
required fee is already included in the client rate. Compare the latest rush time
to the earliest standard time using the service dayMinutes for mixed units.
Changing standard time keeps the rush fee. If the current rush is too
slow, the editor selects the last eligible faster choice. With no faster
choice, keep the fee visible and ask the owner to change the standard time
or turn off rush. An inconsistent schedule omits dayMinutes, so never assume
a working day.
After a private save, compare published and saved rates by mode and threshold
or cell ID. Only the saved submitAction enables Save changes or Send for review.
Retry submission against that same version. The API keeps `needs_revision` and
its reason when a returned product is saved, so the editor passes the outcome
(`Outcome`) to `Products`. Never infer a submission from `needs_revision`. The
batch receipt counts the products sent in that run. That includes a product a
later save finds pending or approved, and one whose own submission lost its
reply and is already back from review (`returned`). It stops counting once the
shop saves a correction over the returned version, with any save button, because
that correction still has to be sent. An edit undone before saving is no
correction, and neither is another submission that never arrived. A resent
correction GRIDGO returns counts again, even with the same reason.

Once the editor has shown a return, leaving without a newer one is `unsent`. The
batch still counts it, but a single product says it is not sent to GRIDGO yet.

**Live** on the board means clients can see the product. `standing` therefore
takes the services from the shop's choices and says **Service not live** when
the approved version's service is missing, unusable or not live. Reviewers have
no such list, so their labels do not change. Returning to the tab reads products
and choices together.

The picker keeps its ticks, search and category while the shop opens an Added
product. A trip to service setup or Paper and prices keeps them in page memory
only, for the same account, shop and picker entry, and rebuilds each pick from
the fresh choices (`repick`). Nothing is kept once a create was sent, because
its drafts may exist. A search without a match suggests types up to two letters
away and never ticks one. Table pricing starts from size and material names for
the type (`axesFor`), always without prices, so untouched names are never saved.

Use `Controls` for a fieldset that locks while busy. The switch is not a native
form control, so a plain fieldset leaves it looking and reading as available.
Pass `explain` a fallback for a request that saves nothing. Its default text
speaks of a change that could not be confirmed.

The API cannot store a table cell or quantity step without a price. Before a
save would lose a size, material or step, list it and ask. A blank cell whose
size and material are priced elsewhere is simply unavailable and needs no
warning. The API also stores one way to charge. The open editor keeps the terms
of the others, and the rush offer that Ask me for a price turns off, and
restores them on the way back. `otherTerms` lists each of those values, and
every save asks before dropping them. Cancelling sends nothing and keeps them.
A confirmed save forgets them.

After `product_stale` the edit cannot be saved over the newer version. **Save as
a new draft** keeps it as a separate product (`separate` outcome) and leaves the
other version alone, also in the batch flow. A removed product uses the same
button with the `restored` outcome. If creating the draft fails, the form and
the conflict stay. Discarding asks first.

A lost reply is not a failed write. `recovery.ts` holds the open editor's
unconfirmed writes. After `product_stale` it reads the product before calling
the change someone else's:

- The stored draft matches the edit (`sameDraft`): treat it as saved.
- The only change since is this editor's own lost save: save over that version.
- The only change since is its own lost submission: load that version and say
  that saving withdraws the review. The next press saves.
- The same submission sent again: show it as sent.
- Anything else, including a second version step, is a real conflict.
- The product cannot be read: report it as unconfirmed and offer a retry.

However the editor closes, an unanswered write makes `Products` read the board
before anything can be opened. The board also keeps each product's unanswered
writes, so a product opened again after a failed read still recognises its own.

**Save draft and exit** without edits sends nothing. After an unanswered write
it reads the product first. Pending or approved counts as sent, and a draft
missing after its own lost delete counts as deleted. If that read fails, the
editor stays open and claims nothing. Any other missing product is a removal
elsewhere, and its details stay on screen.

Deleting a draft from the editor uses the same recovery. Its own lost save is
deleted too, and its own lost submission stops the delete and says so. Any other
stale version keeps the edits and offers a new draft. A draft that is already
gone counts as deleted.

`createSwitch` does the same for hiding and showing a product: after a lost
reply it reads the product, and accepts only its own single change.

Reviewers use `decide`. After a lost reply it looks for the next version in the
review list for each unanswered decision, with the same reason or type. If an
earlier decision was recorded instead of the latest one, say so and keep the
typed message. If the list cannot be read, or shows nothing, the decision stays
unconfirmed. Never say then that the message was not sent. Back and links wait
while a decision is on its way.

Creating has no idempotency key. After an unconfirmed create, look on the board
for a draft with the same content that this page had not loaded before. Each
retry checks again first, creates nothing if the board cannot be read, and saves later edits
into the draft it finds. A first request that arrives after that check can still
leave two drafts; only an API key can rule that out. Lost access closes the
editor at any of these reads. `sameDraft` mirrors the API's `productForm`
tidying, so update both together.

**Add a product** uses `createStarter` from the same file, for one pick and for
a batch. It belongs to one board, so it ends with the shop, account or preview.
After an unconfirmed create it reads the board and claims a matching draft that
this page had not loaded before the first attempt. If it finds one, the batch
continues. Otherwise the picker keeps the selection, names every product still
unconfirmed, including earlier picks, and counts only the drafts it knows are
saved. The next press skips those,
checks the board before creating, and creates nothing if it cannot be read.
Leaving the picker keeps the warning on the board with a refresh. A definite
refusal still ends the batch on the board. The limit above applies here too: a
first request that arrives after the check can still leave two drafts.

Neither check can tell who made a draft. If another tab or device adds an
identical one after this page loaded, and this page's own request is lost, that
draft can be opened as this page's. Opening it writes nothing. Saves carry its
version, so an edit made there afterwards is a conflict, not overwritten. A
draft already edited there no longer matches and is left alone. When two match,
one is opened and the other stays on the board. This is a browser-side aid, not
duplicate protection: that needs a request key in the API.

Copies use `createCopier`. The API refuses a copy whose name is in use, but not
other saves with a used name. After an unconfirmed copy it opens a draft with
that name that this page had not loaded before. If another device made one with
the same name, that draft may be opened instead. If there is
none, the dialog keeps the name and the next press checks the board first.
Closing the dialog reads the board.

Unsaved edits, and a removed product even without edits, are guarded on in-page
Back, on links that leave the page (`useLeaveGuard`) and on closing the tab.
Code that calls `router.push` in the shell must ask `navigationHeld` from
`src/lib/leave-guard.ts` first, as notifications and header job search do.
Never use it for sign-out or an access redirect. Losing access still closes the
editor and its confirmation at once. Browser Back to a page before Products
cannot be held. After a longer Back jump, **Discard changes** repeats the whole
jump (`jump` in `useProductHistory`). A reviewer's typed message is guarded in the same ways, also on
Reload queue.

Never show a stored code or service ID. `changes` and `detailLines` take
`Names`: `shopNames` for the shop, and the taxonomy plus the public format
registry for reviewers. `serviceName` numbers the services in one category, so
the editor and the comparison agree. A value without a name says so, and two
values with the same name still show as changed. The review API sends neither a
shop name or public reference nor service names. The queue therefore shows the
shop ID, and a reviewer sees only that the service changed.

A deleted product and a closed preview return the same `404 not_found`.
`src/lib/api/preview-products.ts` therefore reads the board or review queue
after a 404 on one product. If the list is refused, the preview closes. If it
loads without the product, the call fails with `product_not_found`. The editor
keeps the form and offers a new draft, and a reviewer keeps the typed message.
If the list cannot be read, keep the form and let the person retry. A
`product_not_found` from the API itself is handled the same way.

Browser history stores navigation
keys only and the current shop owns all drafts and in-flight requests.
Finishing a flow (`finish`) steps back to the board and changes the key, so
Forward never reopens finished work. An entry with another key becomes the
board in place, which keeps the browser position and the step count equal.
Do not ignore such an entry: the next `finish` would land on the wrong step
and leave the editor on "Working…".

Operations and Super Admin use `/ops/product-reviews` and `/admin/product-reviews`.
Approval requires loading and checking every photo. Reviewers map new types
within the submitted category. A return needs a reason the shop can read.
On tab return, recheck access and keep review input only for the same shop,
product, version and status.
If that check gets no answer, a 408, a 429 or a server fault, keep the open review
and its message, block both decisions and offer **Try again**. A 401, 403 or 404
closes the queue at once. Any other refusal drops the review.
Saving a pending item withdraws it. Until approval, the earlier approved version
retains its own rates and visibility. Every change sends the displayed version.

See `gridgo-api/docs/PREVIEW_PRODUCTS_API.md`, `src/lib/api/preview-products.ts`
and `src/components/preview-products/`. Run `node scripts/preview-products.mjs`
with Playwright and Chromium installed to capture the ordinary and preview
pages with synthetic data in ignored `out/products/`. Set `PLAYWRIGHT_PATH`
to an external Playwright package directory or `CHROMIUM` to a browser binary
if needed. The harness intercepts all requests, including the document.

## Navigation contract

**Single source:** `src/lib/nav.ts` → `ROLE_NAV_GROUPS` (rail sections) and flattened `ROLE_NAV` (items). Overview / Orders / Jobs stay top-level as plain rows; every labeled group (Work queue / Field & delivery / Express / People & shops / Money / Marketing / Legal & privacy for ops; Work queue / Field & delivery / Express / People & shops / Catalogue / Money / Marketing / Legal & privacy / System for admin; To do / Money / My shop for suppliers, with Messages a plain row between them, the phone app's four sections; a `railHidden` item stays routable and is linked from My shop instead of the rail) is a collapsible parent row — group `icon` + label + chevron — with its pages as indented sub-rows on a guide line. The group holding the current page opens itself; other groups remember the person's choice, and the whole-rail fold is remembered too (`src/components/shell/rail-state.ts`, localStorage). In the icon rail a group opens its pages in a flyout. Small muted section headings (sidebar-07) sit above runs of groups — each `NavGroup.section`; ops Desk / Work / Manage, admin Desk / Work / Manage / Platform, none for suppliers — and drop out on the icon rail. Count badges sit inline right after a label, never at the far edge: `NavItem.count` names the source, `src/lib/nav-counts.ts` owns sums, wording ("Orders, 3 need action" as the row's `aria-label`) and 99+, and `src/lib/live/useNavCounts.tsx` reads each source once per rail from an existing list endpoint (never a rail-only endpoint). Yellow only for orders waiting on Operations; other counts are monochrome. A folded group shows its filled total; an open group shows an outlined total only when two or more rows are counted; the icon rail puts the total on the group icon and per-page counts in the flyout. Screenshots: `docs/screenshots/sidebar/`.

| Role        | Surface (hrefs)                                                                                                                                |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| supplier    | `/supplier/dashboard` (Today, the home), `board` (five lanes of tickets from `src/lib/shop-board.ts`, or the All jobs table with `?view=table`; header "Find a job" filters it live through `?q=`), `jobs`, `schedule`, `performance`, `chat`, `payouts`, `payout-account`, `my-shop`, `catalogue`, `team`, `shop-hours`, `shop`, `documents` (off the rail, linked from My shop: `product-types`, `services`, `capacity`, `record`, `legal`, `privacy`, `report`). Shop Staff see Today, Board, All jobs, Messages (client and rider chats, never GRIDGO's support chat), a read-only My shop (Shop details and team) and the team; a Manager also gets the schedule, Listings and Hours and closed days (`SHOP_STAFF_NAV_IDS` / `SHOP_MANAGER_NAV_IDS` in `src/lib/nav.ts`), never Money |
| ops_admin   | `/ops/overview`, `orders`, `quotes`, `sample-batches`, `finished-work`, `service-lines`, `listing-reviews`, `colour-price-checks`, `featured-prints`, `dispatch`, `riders`, `handoff-reminders`, `rider-reviews`, `shop-verification`, `shop-hours`, `late-production`, `shop-performance`, `shop-changes`, `hub`, `escalations`, `schedule`, `express-price-changes`, `express-file-replacements`, `payouts`, `shop-money`, `supplier-invoices`, `refunds`, `cash`, `organizations`, `partner-organizations`, `vouchers`, `promotions`, `home-promos`, `founding-testers`, `referrals`, `play-testers`, `early-access`, `claims`, `recovery`, `legal`, `acceptance-log`, `privacy-requests` (`/ops/settings` and `/ops/audit` stay as the "Super Admin only" screen, off the rail) |
| super_admin | `/admin/overview`, `orders`, `chat`, `order-chats`, `quotes`, `sample-batches`, `finished-work`, `colour-price-checks`, `shop-changes`, `issue-reports`, `survey-responses`, `riders`, `handoff-reminders`, `rider-reviews`, `escalations`, `hub`, `zones`, `express-price-changes`, `express-file-replacements`, `verification`, `shop-verification`, `roles`, `staff`, `organizations`, `partner-organizations`, `founding-testers`, `referrals`, `play-testers`, `early-access`, `shop-hours`, `shop-performance`, `late-production`, `catalogue`, `listing-reviews`, `supplier-products`, `finance`, `pricing`, `shop-money`, `supplier-invoices`, `refunds`, `cash`, `promotions`, `vouchers`, `home-promos`, `featured-prints`, `broadcast`, `legal`, `acceptance-log`, `privacy-requests`, `account-deletion`, `settings`, `express-settings`, `audit`, `planning`, `season-windows`, `tracker`, `file-retention` |

For inbox destinations outside the rail and their role boundaries, see [Live resource updates](docs/REALTIME_UPDATES.md#inbox-destinations).

The following shared surfaces mount one implementation for Operations and Super Admin:

| Component                                         | Mounted at                                                            |
| ------------------------------------------------- | --------------------------------------------------------------------- |
| `src/components/orders/OrderWorkspace.tsx`        | `/ops/orders/:id` and `/admin/orders/:id`                             |
| `src/components/approvals/SignupApprovals.tsx`    | Sign-ups tab of `/admin/verification` only       |
| `src/components/listing-reviews/ListingReviewsDesk.tsx` | `/ops/listing-reviews`, `/admin/listing-reviews` (Super Admin also gets a link to Supplier products) |
| `src/components/approvals/ServiceLines.tsx`       | `/ops/service-lines` and the Service-lines tab of `/admin/verification`       |
| `src/components/riders/RiderLiveView.tsx`         | `/ops/riders`, `/admin/riders` (orders open in the caller's own tree) |

- AppShell renders `navGroupsForRole(role, { testOperations })` (a test operations login sees `TEST_OPERATIONS_NAV_IDS`) instead of separate nav arrays in components.
- Middleware authenticates only; `RoleGate` refuses a role URL through its fixed database
  projection. Nav is not a security boundary.
- The selected rail item is marked by its **text and icon** in `--rail-active` (ink on the light rail, where yellow on the wash measured 1.16:1; action yellow on the dark rail) with the default sidebar-accent wash.
- **Supplier rail exception** (`AppShell.tsx`): in the supplier tree, the active parent row is a solid ink pill (`SUPPLIER_ACTIVE_PARENT`) and the active sub-row a yellow tint (`SUPPLIER_ACTIVE_SUB`, `action-yellow` at /30, /18 in dark). The rail opens with the shop box (`ShopStatusPill`: shop name and one line from `GET /me/shop-status` read through My shop's `signOf`: "Open until …", "Night jobs until …", "Opens …" or "Closed" outside hours, "Closed for now" only for the Owner's manual close, plus " · Express off", linking Owners and Managers to Hours), its My shop group lists Listings, Capacity, Hours and closed days, and Shop details and team, and its footer carries Help and Get the phone app (`/supplier/phone-app`). Ops and Admin rails use the default rail styling above.
- `ready: false` → rail row shows a “Soon” badge (`AppShell.tsx`). The row is still a working link, so its route must exist.
- When shipping a real page: set `ready: true` on that nav item and keep the same `href`.

Header title: `contextTitleForPath(pathname, role)` (nested job/QA workspaces have special titles).

### App shell

- **One** `SidebarTrigger`, in the page header, left of the title. It is in the same place
  at every width and is what a collapsed rail leaves reachable. `SidebarRail` is the second
  affordance — a drag/click edge, not a duplicate button. Header padding is tight (`pl-1.5 pr-3`, `h-14`) so the trigger sits
  next to the rail instead of in a wide gutter.
- Account chrome lives in `SidebarFooter` as shadcn/UAGC `NavUser`: a
  `SidebarMenuButton` trigger (initials, `user.name`, `roleLabel(role)`, chevron)
  that opens a `DropdownMenu` (identity header, Settings, Log out). The header
  has no account control. Settings links to `/admin/settings` for Super Admin only
  and is omitted for Operations and suppliers. Wrap every `DropdownMenuLabel` in `DropdownMenuGroup`.
- Signed-in main column uses `p-3 md:px-4 md:py-3`.
  Workspace/detail pages use a packed `lg:grid-cols-2` (not `xl:` — desktop is 1024px).
- `--sidebar-width-icon` is `3.75rem`, not shadcn's `3rem`: GRIDGO's 44×44 control floor
  overrides shadcn's `size-8`, and a 3rem rail clips nav labels mid-word. Labels are
  hidden with `group-data-[collapsible=icon]:hidden` rather than left to width clipping.
- Nav items use `tooltip={item.label}` so the collapsed rail is readable. Sub-rows
  (`menu-sub-button`) sit under the same 44px floor as rail rows in `globals.css`.
- The `Logo` is rendered in two places: the sign-in screen orientation column and `SidebarHeader` (where it doubles as the home control). On collapse the wordmark goes and the mark stays.
  The mark is the landing 3×3 grid (`src/components/ui/Logo.tsx`): top-right
  `--color-brand-logo`, center-right and bottom-right `--color-brand-logo-muted`,
  other six `currentColor` so they invert with `--foreground`.
- Every `NavIconKey` maps to a distinct lucide icon.

## Operational model v2

### Money, and who may see it

Commission secrecy is an **authorization rule**, not a layout preference. The server strips fields per role; the portal must not undo that.

The supplier route tree excludes the privileged `MoneyBreakdown`, commission, service fee and voucher funding details. `src/components/orders/__tests__/money-visibility.test.ts` also guards against a supplier portal cash-on-delivery checkout. Staff cash management has its own permissions.

`deliveryFeeMinor` is the **gross** fee; the rider keeps `riderCommissionBps` of it (default 8,000 = 80% since gridgo-api#416, half-up; older orders keep the 85% they were placed under) and GRIDGO the remainder. The rate is snapshotted per order, so the settings control (`RiderDeliveryShare` in Operational settings) only moves new orders. Read the split through `orderDeliverySplit` (`src/lib/delivery-split.ts`), which returns null against an API without the fields so screens fall back to the gross fee. Contract: "Rider delivery split" in the API doc.

`totalMinor` **already includes delivery** in v2. Never write `totalMinor + deliveryFeeMinor` — that was the v1 shape and it double-counts.

### Checkout and release

The standard QR flow defaults to full payment. Read the frozen split from the order. A confirmed receipt can still require artwork review before the shop sees the job. Use the basket endpoint for a shared receipt. Cash follows the separate, disabled-by-default cash contract. See gridgo-api’s `docs/CASH_ON_DELIVERY_API.md` and `docs/MULTI_SHOP_CHECKOUT_API.md`.

Never write 75 or 25. Read the order's own split through `src/lib/payments.ts`: `balanceNotRequired`, `downpaymentPercentOf`, `installmentLabel` and `paymentPlanLabel`. `listedInstallments` already leaves out a `not_required` balance, and `paymentIsSettled` counts it as settled.

### Supplier payout plans

Use the order’s version. Plans 1 and 2 below cover legacy and regular escrow. Cash and Express have separate plans in gridgo-api’s `src/payout-plan.js`. An Express counter pickup on plan 4 has one 100% share and no proof: it is ready once the client's pickup code is verified and their payment is confirmed (`isCounterPickupStage`, `milestoneReleaseBlocker`; fixture `src/test/counter-pickup.ts`). One paid in cash at the shop never has a payout, because the shop already kept its share (`isCashCounterPickup`); the API's release route does not refuse it yet.

- **Plan 2, regular escrow:** start of production 40% (the shop files a start-of-production proof), delivered 35% (the rider's delivery evidence becomes its proof on its own), and the last 25% with no file at all, releasable once the complaint window has closed with no open claim. Neither the window timer nor the client's "everything is fine" pays anyone; Operations gets one "Everything looks good" action for that last share (`readyWindowShare`, `PayoutMilestones`).
- **Plan 1, older orders:** the four legacy stages (printing 50, packaging 15, delivered 25, retention 10), which keep their old gates, words and automatic retention release exactly.

Render the stages the order carries, **in the API's array order**, by the API's `label`. Never a list of codes, never a percentage written into a screen. Ask `src/lib/payout-plan.ts` what a stage waits on (`releaseRequirementOf`, `stageNeedsProof`, `shopProofStages`, `windowStageOf`, `isLegacyStage`); `milestoneReleaseBlocker` explains each blocker before the click. Test fixtures for both plans: `src/test/payout-plans.ts`. Screenshots: `docs/screenshots/escrow/`. Any active claim holds every remaining stage.

Releasing a share is a person scanning the shop's own receiving QR (wallet / bank) with a wallet app. That plate and its words live on the shop's payout account (`SupplierPayoutAccount`; contract "Supplier payout account" in the API doc). Operations reads it as `order.supplierPayoutAccount` and sees it on `/ops/payouts/:id` and inside `ReleaseMilestoneDialog` (`src/components/orders/PayoutDestination.tsx`). A supplier sets it on `/supplier/payout-account` (`SupplierPayoutSettings`) or in the supplier app. The plate is always drawn on white, even in the dark theme, because a wallet camera reads dark-on-light; it is private to that shop and Operations and never appears on a client-facing surface.

### Retired payment and order features

- **Paying with Pilot Credits.** Balances and grants remain (`admin/credits`); `POST /credits/authorize` is `410`.
- **The supplier proof approve / request-changes loop.** States `supplier_proof_*` and `awaiting_payment` are never accepted.
- **Flat per-zone delivery fees.** `Zone.deliveryFeeMinor` no longer exists; the delivery distance zones in Operational settings are the only authority.

### Settings and audit access

The portal limits the full settings and audit screens to Super Admin. The API grants Operations narrower permissions, including changing the offer timeout with a version and reason.

Operations keeps two records on its workspaces, read from the audit log through the API's narrowed rule: an Operations caller of `GET /audit` must ask for `action` `order.production_override`, `order.transition_refused`, `file.early_delete` or `file.retention_delete`, or `entityType=file` with an `entityId`; anything else is `403`. `src/lib/api/__tests__/ops-audit-scope.test.ts` fails if a `listAudit` call outside `src/app/admin` asks for anything else. The order workspace's Audit row reads `GET /orders/:id/audit`, which the API narrows to those four actions for Operations and leaves whole for Super Admin.

### Delivery settings

`issueWindowHours` and `deliveryFeeBands` live in configuration so they change without a release. `deliveryFeeBands` is the four fixed **delivery distance zones** (Nearby, Away, Long Distance, Out of Zone; default limits 5 / 10 / 15 km; gridgo-api#121 and #140, contract "Delivery distance zones" in the API doc): one table for the client's distance word and the delivery fee. Super Admin edits the upper limit of the first three (km on screen, whole metres to the API, 1 m–100 km, strictly increasing, inclusive; Out of Zone starts above Long Distance and never has a limit) and the prices, a flat fee on the first three and base + per-km on Out of Zone (whole distance, rounded up). Rows are never added, removed or renamed; saving sends the full four-row table. Never hard-code 5/10/15: read ranges from the bands (`zoneRange(zone, limits)`). Rules, the inline checks mirroring `400 invalid_delivery_zone_limit` / `delivery_zone_limits_not_increasing`, and the preview live in `src/lib/delivery-zones.ts`, the card in `src/components/settings/DeliveryZones.tsx`. The initial shipped prices (₱25 / ₱50 / ₱75, Out of Zone ₱75 + ₱10/km) are placeholders: a row at that figure shows a Placeholder chip until updated. Screenshots: `docs/screenshots/distance-zones/`, `docs/screenshots/zone-limits/`.

## Push broadcasts

`/admin/broadcast` is Super Admin only in this portal. The API also authorises
`ops_admin`; **do not open the megaphone to Operations here.** One press puts a
notification on lock screens, and **there is no unsend**. Live contract is
`POST /announcements` in `gridgo-api/docs/OPERATIONAL_MODEL_V2_API.md`
(Platform announcements). If you touch this screen, keep these properties.

- **No audience is pre-selected**, and "Everyone" sits last.
  `AUDIENCE_CHOICES` in `src/app/admin/_lib/broadcasts.ts` owns that order.
  Audiences are `everyone | clients | suppliers | riders | ops`. Labels stay
  plain language (customers, print shops, riders, operations).
- **`everyone` is the stranger channel.** It is the only audience that also
  reaches never-signed-in / signed-out phones. Say that before send.
  Confirmation restates audience and wording; for Everyone it restates the
  stranger reach. No generic "Are you sure?"
- **No destination URL.** Unclaimed push `data` is exactly `{type:"announcement"}`.
  A tap opens the app. If the download page is mentioned, it is operator copy
  ("tell them to open the app"), not a payload.
- **No pre-send audience-count route and no GET list.** Do not call
  `/admin/broadcasts`. Session-local last send is the resend guard
  (`findRecentDuplicate`). After send, show `notifiedUsers` and
  `unclaimedDevices`. A zero-zero result is a broken send; a partial count is
  normal (`presentAnnouncementReach`).
- Title ≤ 120, body ≤ 500. The lock-screen preview is the press check.

Client: `postAnnouncement` in `src/lib/api/client.ts`. Types: `Announcement`.

## Deployment

Runbook: **`docs/DEPLOYMENT.md`** — environment, first-time install, rollback, and how to
confirm a deploy landed. Read it before changing anything below.

The portal is hosted at **`https://gridgo-dash.talasora.com`** (not `gridgo.talasora.com`,
which is a separate landing site). Merging to `main` builds, publishes, and deploys; a
pull request does neither. `Dockerfile` + `deploy/docker-compose.yml` +
`.github/workflows/deploy.yml` + `GET /api/health` are the four moving parts.

Three facts that are easy to break and expensive to discover:

- **`NEXT_PUBLIC_API_URL` is compiled into the browser bundle at build time.** Supplying it
  as a runtime environment variable does nothing — the portal builds green, boots green,
  and then calls `http://127.0.0.1:8787` from users' browsers. It travels as
  a Docker build argument, and `scripts/assert-api-url.mjs` greps the emitted client chunks
  to prove it landed. Never "fix" a wrong API URL by adding it to `docker-compose.yml`.
- **The container must be named `gridgo-web`, listen on 3000, and join `gridgo-edge`.** The
  Caddy proxy in `~/gridgo-proxy` on the server resolves that exact name; the network is
  `external` here because Caddy owns it. Renaming any of the three takes the portal off the
  internet.
- **Cloudflare terminates TLS in front of the server in Flexible mode.** The container
  serves plain HTTP. An HTTPS redirect inside the container loops forever.

`/api/health` is liveness for _this process only_ and deliberately does not call the GRIDGO
API — otherwise an API outage would mark a healthy portal unhealthy and block shipping the
fix. It echoes the build commit and the baked `apiBase`, which is how a deploy is confirmed.

### Team messages

For enrolled personal shop logins, Messages opens the combined inbox from
TEAM_CHATS_API.md. Team opens the group, and each other bubble opens one
private conversation. Green means active in the last five minutes according
to the server. The signed-in person renews presence only in a visible shop
tab. A yellow dot means the client still needs a human reply. All and Clients
keep those rows first. The accepting worker stays on the row, including after
a teammate replies. The existing order chat and ticket handle all client work.
Rider conversations and the owner’s GRIDGO support controls stay below All.

The rail uses the server's combined unread count across all pages. Team reads
follow delivery cursors and mark through the last line when the end of the
transcript is visible. A team send is trimmed text only, up to 1,000 UTF-16
units. Check the thread before retrying a failed confirmation. There is no
automatic send retry, client notification or support copy. On a transient
inbox refresh failure (e.g. 503) for the same verified account, role and shop,
the selected team thread, unsent draft and any delivery-uncertain warning stay
mounted while an offline retry banner appears and stale presence dots and
timestamps are hidden. Confirmed access loss (401/403/404), peer removal,
switching accounts, roles or shops, and backgrounding still clear team state
immediately; a 404 on a single direct chat clears the view and rechecks team
access before restoring remaining conversations. Without access the ordinary
inbox remains available under its existing rules.

Run `node scripts/preview-shop-work.mjs` with Playwright and Chromium available
to capture ordinary and preview Messages views in `out/m5`. The harness intercepts all
requests. Set PLAYWRIGHT_PATH and CHROMIUM to use existing local installations.

### RoleGate transient preview rechecks

On tab return (`visibilitychange`), `RoleGate` rechecks the fixed role projection.
If an already-verified preview session hits a transient 5xx or network error for
the same principal and role, `RoleGate` opens a top-layer `AlertDialog` with an
opaque `z-[200]` backdrop and marks every other `document.body` layer (including
open Base UI `Dialog`/`Sheet` portals) `inert` and `aria-hidden`, performs one
immediate bounded retry, and keeps the mounted component state so unsaved form
edits survive a single blip. If the retry also fails, the alert focuses "Check
again", describes the draft state, and automatically rechecks on window focus or
reconnect (without rechecking on focus-only returns during ordinary verified
access); successful verification restores focus to the last focused control
(tracked across natural tab blur via `focusin`) once the alert finishes closing.
Leaving preview warns that unsaved changes will be lost, immediately clears
preview state and unmounts preview children (preventing preview-only `notFound()`
404s from interrupting navigation), and replaces the route with
`homeForRole(allow)` (or remounts the workspace when already at home). Confirmed
refusals (401/403/404, disabled preview), account or role changes (which remount
the tree and discard drafts), ordinary sessions and shared PIN locks never wait
on a transient retry.
