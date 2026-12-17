# GRIDGO Web portal

Support print shops, Operations and Super Admin in their respective Next.js workspaces.

Infer the deliverable and observable acceptance criteria from the request. For implementation, choose reversible defaults and continue through verification without waiting for routine approval. Diagnose failures, correct them within scope and rerun checks. If a decision or missing access blocks one part, continue independent work. Preserve existing edits and respect review-only requests. Report the result, evidence and remaining gaps.

[Shared working defaults and example prompts](https://github.com/gridgoph/gridgo-api/blob/dev/WORKFLOWS.md)

## Project boundaries

- Clerk middleware authenticates the session. Role layouts and `RoleGate` use GRIDGO membership projections. Keep supplier, Operations, Super Admin and scoped staff permissions separate. Protect server keys, private media, contact details and role-specific financial data.
- Use `src/lib/api/` for typed requests, role selection and errors. Reconcile server state through existing live refresh hooks. Use `ROLE_NAV` and the shared Base UI components, theme tokens and accessible controls.
- Read the order’s actual payment, basket, handover and payout plans. Operations confirmation, artwork review, payout eligibility and settlement are separate decisions. Honor holds, version checks and audit reasons. Broadcast is Super Admin only in this UI. Use mocks for send tests.

## Acceptance criteria

- Verify the affected role can complete the action and unauthorized roles cannot access it or its data. Check failures, retries and stale state where relevant.
- For UI work inspect narrow and wide layouts, theme contrast, keyboard access and recovery states. Run targeted Vitest tests, then applicable `npm run typecheck`, `npm run lint`, `npm test` and `npm run build`. Verify the production build before a release or PR.

[Engineering reference](ENGINEERING.md) indexes modules, navigation, tokens and operational details. See [live updates](docs/REALTIME_UPDATES.md) and [deployment](docs/DEPLOYMENT.md) for specific changes. `NEXT_PUBLIC_API_URL` is compiled into the browser bundle.
