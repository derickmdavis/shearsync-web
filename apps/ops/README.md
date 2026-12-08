# Root & Foil Ops

The internal Root & Foil Operations workspace, intended for `ops.rootfoil.app`.

Accounts is connected to the Ops reporting API. The other reporting sections intentionally remain unavailable until their API integrations ship.

## Run

`npm run dev:ops` starts the app on port 3002.

## Future backend integration

- Revenue and billing events
- Health metrics and customer insights
- Messaging delivery health and scheduled sends
- Automation definitions, runs, and failures
- Alerts and recent activity

## Required environment

```
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-or-publishable-key
API_BASE_URL=https://api.rootfoil.app
```

`API_BASE_URL` is server-only and is used by the same-origin `/api/ops/*` proxy. Do not add a service-role key to this app. Configure the Supabase project's allowed redirect URLs for `https://ops.rootfoil.app` (and the local Ops URL when developing).
