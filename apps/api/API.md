# REST API

[Repository overview](../../README.md) · [Developer guide](../../docs/setup.md) · [Route definitions](src/routes/index.ts)

The API uses the `/api` prefix. To check the deployed API and database without signing in, open the [health endpoint](https://cryptographyscan-dev.vercel.app/api/health).

```sh
curl https://cryptographyscan-dev.vercel.app/api/health
```

A healthy database returns the following response.

```json
{"success":true,"data":{"status":"ok","database":"up"}}
```

## Access and responses

Better Auth uses a session cookie. Write requests must originate from `FRONTEND_URL`. Successful responses include `success: true` and `data`. Errors include `success: false` and an `error` object with a code, message and optional details.

List endpoints support `page`, `pageSize`, `q`, `status`, `sort`, `order`, `from`, `to` and `format=csv` where applicable.

| Role | Access |
| --- | --- |
| P | Public |
| U | Signed-in user |
| M | Manufacturer |
| S | Manufacturer viewing their own data, or administrator |
| A | Administrator |

## Endpoints

| Method and path | Role | Purpose / body |
|---|---|---|
| `* /auth/*` | P | Better Auth (`sign-up/email`, `sign-in/email`, `sign-out`, `get-session`, `change-password`) |
| GET `/health` | P | API and database health |
| POST `/verify` | P | `code, method (CAMERA, IMAGE, MANUAL), platform?, sessionKey (uuid), requestId (uuid)`. 503 when UNAVAILABLE |
| POST `/reports` | P | `code, reason, platform?, contactEmail?` |
| GET `/stats` | P | Public live counts |
| GET `/blockchain/status` | P | Chain, contract, reachability |
| GET `/blockchain/records/:unitId` | P | On-chain record |
| GET `/blockchain/transactions` | S | Tracked transactions |
| POST `/manufacturers/apply` | U | Company profile |
| GET `/manufacturers/me` | U | Own profile |
| PATCH `/manufacturers/me` | M | Update profile |
| POST `/wallet/challenge` | M | `address` → message to sign (5 minutes, single use) |
| POST `/wallet/verify` | M | `signature` |
| POST `/products` | M | Product, batch fields and `idempotencyKey` |
| GET `/products`, `/products/:id`, `/products/:id/labels` | S | List, detail with units, labels |
| PATCH `/products/:id` | S | Display fields only: `description, imageUrl, price, currency` |
| POST `/products/:id/register` | M | Up to 50 unregistered units with server-computed digests and hashes |
| POST `/products/:id/confirm` | M | `txHash, unitIds`. 202 while pending |
| POST `/products/:id/revoke` | S | `unitId, reason, publicReason?, txHash` (required for on-chain units) |
| GET `/scans/history` | U | Own scans; makers see their units (`scope=mine` for own) |
| GET `/notifications`, PATCH `/notifications/read` | U | Notification centre |
| GET `/analytics/overview`, `/analytics/scans`, `/analytics/products` | S | `from, to` |
| GET `/alerts` | S | Duplicate alerts |
| GET `/admin/users`, PATCH `/admin/users/:id` | A | `disabled` |
| GET `/admin/manufacturers`, PATCH `/admin/manufacturers/:id` | A | `action (approve, reject, suspend, sync), reason?, txHash?` |
| GET `/admin/alerts`, PATCH `/admin/alerts/:id` | A | `status, note?` |
| GET `/admin/reports`, PATCH `/admin/reports/:id` | A | `status, note?` |
| GET `/admin/revocations`, `/admin/audit-logs` | A | Lists |
| GET, PUT `/admin/settings` | A | Duplicate thresholds |
