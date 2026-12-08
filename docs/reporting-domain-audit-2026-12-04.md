# Reporting Domain Audit

**Audit date:** December 4, 2026  
**Repository:** `shearsync-booking-web`  
**Scope:** customer-facing business Insights, the internal Ops reporting prototype, reporting-adjacent campaign attribution, metric specifications, API boundaries, mock data, and test coverage.

## Executive assessment

There is a credible **reporting presentation layer** for the customer-facing Insights page, and it is wired to authenticated backend endpoints. It is not, however, a complete reporting domain in this repository: no reporting database, metric calculation service, snapshot worker, backend validation, or production contract fixture exists here. Those responsibilities are either specified in handoff documents or assumed to live in another backend repository.

The implementation currently has three levels of maturity:

| Surface | Status | What it means |
| --- | --- | --- |
| Customer `/insights` | Partially integrated | Six canonical metric IDs are requested from real APIs; date filtering, account timezone handling, comparison selection, trends, and detail requests exist in the web client. |
| Three desktop-only Insights cards | Deliberately mocked | New Clients, Cancellations, and Referral Rate display fixed values and fixed sparkline arrays when the backend does not supply them. They can look like production reporting. |
| `apps/ops` reporting | Fully mocked prototype | Every account, revenue, health, funnel, trend, alert, and event value is typed local data. The app explicitly has no API, database, authentication, billing, messaging, or analytics integration. |

The strongest existing domain work is the detailed definition for `at_risk_clients`. It describes persistence, daily snapshots, trend and detail contracts, backfill, consistency, and operational telemetry. It is a backend build specification, not evidence that the backend has been built in this repository.

## What exists today

### 1. Customer-facing Insights

Route: `apps/web/src/app/insights/page.tsx`  
Main implementation: `apps/web/src/components/workspace/InsightsScreenClient.tsx`

The page supports:

- Account-local reporting dates. It first reads the account profile and uses its IANA timezone to derive “today,” rather than using the viewer’s browser timezone. If that request fails it falls back to UTC.
- Last 7 days, last 30 days, and a date-bounded custom range. Future end dates are prevented in the custom-range UI.
- Optional previous-period comparison. The client sends the selected range and comparison mode to the backend; it does not calculate comparison values.
- Parallel headline and trend requests. A headline failure fails the Insights page. A trend failure is intended to leave headline values usable.
- Refresh when the browser receives `rootfoil:appointments-changed`.
- Metric detail modals for the six canonical metrics below.
- Separate desktop and mobile layouts using the same state and requests.

The web app calls its same-origin Next.js proxy routes, which forward requests to `API_BASE_URL` with `cache: "no-store"`:

| Purpose | Browser route | Requested contract version |
| --- | --- | --- |
| Headlines | `GET /api/insights` | `insights.v8` |
| Trends | `GET /api/insights/trends` | `insights.v6.trends.2` |
| Booked revenue detail | `/api/insights/booked-revenue/detail` | `booked_revenue.detail.v1` |
| Appointment drivers | `/api/insights/appointments-booked/drivers` | `appointments_booked.drivers.v1` |
| Capacity utilization | `/api/insights/capacity-filled/utilization` | `capacity_filled.utilization.v1` |
| Revenue/hour detail | `/api/insights/booked-revenue-per-hour/detail` | `booked_revenue_per_hour.detail.v1` |
| Rebooking drivers | `/api/insights/rebooking-rate/drivers` | `rebooking_rate.drivers.v1` |
| At-risk attention list | `/api/insights/at-risk-clients/attention` | `at_risk_clients.attention.v4` |

The frontend is intentionally tolerant of response wrappers (`{ data: ... }` or direct objects) and several trend envelope names (`trends`, `metrics`, or `buckets`). That flexibility helps rollout, but it also means the client has no compile-time assurance of a single stable reporting schema.

### 2. Canonical customer-facing metric inventory

| Metric | Rendering and API status | Detail status | Definition confidence |
| --- | --- | --- | --- |
| `booked_revenue` | API-backed headline and trend expected; formatted from `money_minor` using returned currency. | Endpoint wired. | No calculation definition in this repository. “Booked” must be explicitly distinguished from collected/settled revenue. |
| `appointments_booked` | API-backed headline and trend expected. | Endpoint wired. | No definition for inclusions, reschedules, cancellations, or booking timestamp versus appointment date. |
| `capacity_filled` | API-backed headline and trend expected. | Endpoint wired. | Calendar handoff proposes `bookedMinutes / workingMinutes`, subject to schedule, exceptions, blocked time, breaks, and timezone rules. |
| `booked_revenue_per_hour` | API-backed headline and trend expected; formatted as minor-currency per hour. | Endpoint wired. | No definition of the hour denominator or revenue inclusion rules. |
| `rebooking_rate` | API-backed headline and trend expected. | Endpoint wired. | No definition of eligible cohort, booking window, or handling of cancellations. |
| `at_risk_clients` | API-backed headline and trend expected. | Endpoint wired. | Strong: `docs/at-risk-clients-metric.md` defines it as an account-local, versioned daily metric. |
| `new_clients` | **Synthetic desktop fallback** if absent. Not shown in the mobile grouping. | No endpoint; click does nothing. | No backend contract or definition. |
| `cancellations` | **Synthetic desktop fallback** if absent. Not shown in the mobile grouping. | No endpoint; click does nothing. | No backend contract or definition. |
| `referral_rate` | **Synthetic desktop fallback** if absent. Not shown in the mobile grouping. | No endpoint; click does nothing. | No backend contract or definition. |

### 3. The explicit mock values in `/insights`

These constants live in `InsightsScreenClient.tsx` and are used whenever the landing payload does not include the respective metric. They are not labelled as sample data in the product UI.

| Metric | Value shown | Comparison shown | Synthetic trend | What it implies to a user |
| --- | ---: | --- | --- | --- |
| New Clients | 8 | up 2 vs prior period | `3, 4, 4, 5, 4, 6, 6, 8` | Acquisition is increasing. |
| Cancellations | 3 | up 1 vs prior period | `1, 1, 2, 1, 2, 3, 2, 3` | Cancellations are worsening; the UI correctly colors an increase as adverse. |
| Referral Rate | 14% | up 2% vs prior period | `8, 9, 11, 10, 12, 11, 13, 14` | Referral performance is improving. |

There is one additional synthetic visualization: the large desktop feature chart falls back to `[3, 5, 4, 7, 6, 8, 7, 10]` whenever its selected Revenue or Appointments trend has fewer than two points. Therefore the chart can draw a plausible upward line even when those API trends are absent or insufficient. This is unlike the at-risk card, whose handoff explicitly says not to fabricate a trend.

Important display asymmetries:

- Desktop shows 9 positions: Revenue, Appointments, New Clients, Capacity, Revenue/Hour, Cancellations, Rebooking, At-Risk, and Referral Rate.
- Mobile shows only the six canonical metrics in three two-card groups. The three synthetic metrics are desktop-only.
- The desktop “Key Performance” section duplicates Appointments Booked: once in Business Health and again before Capacity, Revenue/Hour, and Cancellations.
- The “At a glance” capacity message says “Capacity is [value]” and labels it “Booked availability.” The implementation does not supply a denominator, target, or status explanation.

### 4. At-risk clients: the most developed domain specification

`docs/at-risk-clients-metric.md` defines `at_risk_clients.v1` as the count of distinct clients for a business account who are due or overdue for return based on their projected return and who have no qualifying future appointment. It calls this an account-level, daily metric, not a per-client row count.

The document specifies, but this repository does not implement:

- An `account_at_risk_client_daily_snapshots` table keyed by account, local snapshot date, and calculation version.
- An idempotent account-local daily snapshot job, eligibility evaluation, zero-value rows, retries, backfill, and a repair process.
- A live current headline from the same evaluator.
- Ordered daily trend buckets covering every requested local date, including zeroes and a possible provisional current-day bucket.
- An attention-list detail endpoint, pagination, cache invalidation, metric telemetry, calculation-version handling, and consistency checks.

The frontend handoff for the metric is unusually clear: it needs dated buckets with non-negative values; it should retain a headline on trend failure; and it must not calculate eligibility or fill data gaps in the browser. The current generic detail modal is knowingly inadequate for the intended attention list: it only shows the first eight top-level scalar properties and will not render a real list of clients. The handoff calls for a dedicated, paginated list with client name, expected return date, days overdue, appointment context, and risk reason.

### 5. Internal Ops reporting prototype

Location: `apps/ops`  
Source of all data: `apps/ops/data/mock-data.ts`

The `apps/ops/README.md` unambiguously identifies this as a frontend-only MVP with no auth, API, database, billing, messaging, or analytics integration. It should not be treated as an internal source of truth or an implementation of the reporting domain.

What the mock Ops screens portray:

| Area | Illustrative story told by the mock |
| --- | --- |
| Overview | 1,243 active accounts; $428,940 MRR; 32.7% trial-to-paid conversion; 23 churn-risk accounts; 96% support health; a rising 12-point revenue line. |
| Account growth/funnel | 2,312 leads → 812 trials → 1,243 active → 1,078 retained 30+ days; segment counts such as 156 new, 23 at risk, 186 high value, 42 lapsed. |
| Account list | Eight fictional-looking sample businesses with plans, MRR from $7,640–$24,560, health scores, locations, and relative activity timestamps. Search and account-preview interactions work only against this in-memory array. |
| Health | Overall score 76; 23 at-risk accounts; 96% SLA; 18 payment issues; 42 low-usage accounts; hard-coded distribution and churn chart. |
| Customer Insights | 156 new customers, 1,243 active, 1,078 retained, 118 re-engaged, 42 lapsed; a generic “78.4% retained” chart and fixed segment/opportunity list. |
| Revenue | $428,940 MRR, $5,147,280 ARR, 102.6% NRR, $78,560 expansion revenue, 23 failed payments; generic chart, composition counts, and five billing-event strings. |
| Messaging/automations | Delivery and workflow metrics plus static activity/errors. These are operations metrics, not an analytics event pipeline. |

The generic Ops Insights, Revenue, Messaging, and Automations pages reuse the same `MiniChart` value sequence (`weeklyRevenue`) unless an explicit array is given. Their period selectors are buttons without state or data filtering. Several counts are semantically mismatched to labels (for example “Monthly subscribers,” “Annual subscribers,” “Trialing,” and “Other” use generic `1,243/812/186/42` values). The mock is valuable as a visual/product concept, but not as a metric specification.

## Reporting-adjacent work that exists

### Campaign attribution

Campaign detail in the customer-facing Messages screen can display:

- appointments booked,
- attributed booked revenue, and
- approximate link visits.

These values are read from the campaign detail response, not from the Insights domain. `docs/campaign-booking-attribution-backend-handoff.md` describes the missing durable backend work required for attribution: resolve a public campaign link to a short-lived handoff, capture an opaque token, persist campaign facts in the same transaction as booking creation, and report the credit. The document explicitly says the backend implementation, sender, schema, and reporting are not in this web repository.

### Calendar capacity

The calendar UI already knows how to show daily and aggregate capacity using `capacity_filled_rate`, `bookedMinutes`, and `workingMinutes`. The calendar handoff proposes the correct conceptual calculation and flags that these API fields were optional/inconsistently present. It is a useful source for the event/domain inputs needed by `capacity_filled`, but it does not establish a canonical Insights calculation or historical snapshot strategy.

### Activity dashboard

`getActivityDashboard()` exists in the API client for `GET /api/activity/dashboard`, but no caller was found in this repository. This is dormant reporting-adjacent surface area, not a delivered dashboard.

### Marketing promises versus shipped reporting

Marketing describes client insights (retention, rebooking, visit patterns), revenue insights (average ticket, top services, trends), and scheduling insights (booking patterns, gaps, opportunities). In the audited product implementation, only the narrower Insights metric set above is wired. Average ticket, top services, visit patterns, gaps, and opportunity recommendations have no product implementation or backend contract here.

## What is missing to call this a reporting domain

### Missing product/domain decisions

The following must be decided once, written down, versioned, and used across headlines, trends, drilldowns, exports, and Ops:

1. A metric catalogue: IDs, plain-language definition, owner, unit/currency, source facts, timezone, dimensions, freshness, null/zero policy, and calculation version.
2. A revenue vocabulary. “Booked revenue,” “attributed revenue,” payment received, MRR, ARR, expansion revenue, and NRR are all shown or discussed today but have no shared reconciliation policy.
3. Appointment lifecycle rules: requested, booked, confirmed, completed, rescheduled, cancelled, no-show, refunded, and deleted. These determine appointments, cancellations, rebooking, capacity, and revenue.
4. Client identity rules for New Clients, referral attribution, re-engagement, lapsed clients, and retained clients.
5. Capacity rules for working hours, blocked time, time off, schedule exceptions, breaks, staff/resources, and no-shows.
6. Comparison semantics: prior-period alignment, partial-day treatment, directionality, percent versus percentage-point changes, and display when a prior value is zero or unavailable.
7. Access control and privacy policy for account owners, staff, and internal Ops reporting—especially detail lists and exports.

### Missing backend/data architecture

- A reporting data model or semantic layer; no schema/migrations are present in this repository.
- Source-of-truth event/fact tables and immutable lifecycle/audit events.
- An account-local date/timezone policy enforced server-side.
- Snapshot/materialization jobs for daily trends and long-running aggregates.
- Idempotency, late-arriving data policy, backfill/recompute, reconciliation, and calculation-version migration policy for every metric.
- Typed, validated server contracts. The frontend currently uses `unknown` and permissive parsing for headline, trend, and detail responses.
- Pagination and explicit DTOs for drilldowns. The generic scalar flattener is not a durable detail renderer.
- Observability: metric freshness, job failures, missing buckets, query latency, contract error rates, and reconciliation alarms.
- Exporting, saved views, role gates, and retention/access logging, if those are in scope.

### Missing frontend behavior and safeguards

- Remove or visibly label synthetic values. Fixed reporting values should not silently appear as customer data.
- Remove the Revenue/Appointments feature-chart fallback or replace it with an honest empty/loading state.
- Model Insights responses with versioned TypeScript schemas and runtime validation rather than `unknown` and field-name guessing.
- Render trend dates as dates; current parsing discards bucket dates after extracting numeric values, so it cannot accurately power tooltips or point inspection.
- Build metric-specific drilldowns with useful rows, filters, pagination, and loading/empty/error states.
- Bring desktop/mobile to feature parity or deliberately document the product difference. Today users see a materially different metric inventory.
- Make desktop custom range available. The desktop select includes `custom` only after it is already selected, but provides no UI to select or edit a custom range.
- Add user-visible refresh/retry behavior; a `refresh` state exists but there is no explicit retry button on the Insights error state.

## Test and verification posture

The focused frontend test command passes: 82 tests across the Insights client and API-client test files.

What is covered:

- Account-timezone date derivation, including a UTC/Denver boundary.
- Default 30-day query parameters.
- 7-day selection, comparison toggle, and mobile custom date range.
- Rendering an at-risk sparkline from dated buckets.
- The `insights.v8` headline request header.

Important gaps:

- No test asserts the trend request header/version or URL parameters.
- No API-client tests cover any metric detail endpoint/header.
- No route tests cover `/api/insights` or `/api/insights/[...path]` proxy behavior, including error handling and forwarding of auth/contract headers.
- No test distinguishes real API metrics from the three fallback metrics or protects against synthetic fallback charting.
- No tests for empty, malformed, unordered, missing-date, one-point, all-zero, or partial trend series, despite the at-risk handoff requiring strong bucket behavior.
- No stale-response/concurrent range-switch test, despite cancellation guards.
- No daylight-saving-time test.
- No test of the generic detail modal against real endpoint shapes, pagination, or the attention-list contract.
- No backend integration, database, scheduler, reconciliation, or end-to-end reporting tests are possible from the contents of this repository.
- The Ops app has no evidence of reporting-specific tests or backend integration because it is intentionally local-data only.

## Recommended build sequence

### Phase 0 — make the existing screen truthful

1. Remove the three hard-coded fallbacks and the synthetic feature-chart line, or add an unmistakable development/demo badge and prevent those figures from reaching production accounts.
2. Decide whether `/insights` is the sole customer reporting home and whether `apps/ops` is a prototype, a future internal product, or should be retired.
3. Publish a short metric catalogue for the six currently wired canonical metrics before building more UI.
4. Correct desktop custom-date-range behavior and define desktop/mobile metric parity.

### Phase 1 — establish a reporting foundation

1. Define canonical appointment, payment, client, service, schedule, campaign, and account facts and their lifecycle events.
2. Implement server-side metric services with a single authority per metric, starting with the already-specified `at_risk_clients` evaluator and snapshot job.
3. Create a versioned, typed Insights response family: headline, trend, comparison, freshness/status, and metric-specific details.
4. Add validation, pagination, authorization, account-local timezone handling, and observability at the API boundary.

### Phase 2 — complete the first useful customer reporting release

1. Deliver the six canonical metrics with definitions, trends, comparison, metric-specific drilldowns, and honest empty/error/freshness states.
2. Implement `new_clients`, `cancellations`, and `referral_rate` only after definitions and contracts exist; then remove their fallbacks.
3. Reconcile Booked Revenue with campaign-attributed revenue and payment/billing reporting so the labels never imply equivalence where there is none.
4. Add end-to-end fixtures spanning the appointment lifecycle, timezone/DST, zero-data accounts, late data, and corrected historical data.

### Phase 3 — build internal reporting deliberately

1. Replace Ops mock data with a distinct internal analytics API and role model; do not reuse customer metrics blindly because MRR, NRR, support health, account health, and platform funnels operate at another grain.
2. Define internal account-health scoring and its inputs before exposing a numeric score or churn risk operationally.
3. Implement filtering, pagination, alert ownership, drilldowns, and audit trails for Ops actions.

## Bottom line

The repository has a good visual foundation and a real client integration path for an initial Insights product. It does **not** yet have a complete reporting domain. Treat the at-risk metric documents as the model for the next work: precise definition first, one backend authority, durable snapshots where needed, stable contracts, explicit drilldowns, and tests that prove the numbers—then let the UI report them. The immediate risk is trust: the current desktop screen can display attractive but fabricated values and trends without telling the user they are placeholders.

