# Developer guide

[Repository overview](../README.md) · [API reference](../apps/api/API.md) · [Deployment](#deployment) · [Testing](#testing)

Run the commands in PowerShell from the repository root. If PowerShell blocks `npm.ps1`, use `npm.cmd` and `npx.cmd` in place of `npm` and `npx`.

## Install dependencies

Install [Node.js 22 LTS](https://nodejs.org) (22.12 or newer), [Git](https://git-scm.com), [VS Code](https://code.visualstudio.com) and the [MetaMask](https://metamask.io/download/) extension. Open the folder with `code .`, then run the following commands.

```powershell
npm ci
npm run setup:env
```

## Configure the database

1. At [neon.tech](https://neon.tech) create a project. In **Connect**, copy the **pooled** string (host contains `-pooler`) and the **direct** string.
2. Put them in `apps/api/.env` as `DATABASE_URL` and `DIRECT_URL`. Never paste them into chat or commit them.
3. Create the tables.
```powershell
npm run db:generate
npm run db:migrate
```

| File | Used by | Variables |
|---|---|---|
| `apps/web/.env.local` / Vercel | frontend | `BACKEND_URL`, `NEXT_PUBLIC_*` (public, never secrets) |
| `apps/api/.env` / Render | backend | database, auth secret, RPC URL, contract address |
| `packages/contracts/.env` | your PC only | `DEPLOYER_PRIVATE_KEY`, `SEPOLIA_RPC_URL`, `ETHERSCAN_API_KEY` |

The API refuses to start and lists what is missing if its configuration is wrong.

## Run the local chain and app

Keep **Terminal 1** open while the chain runs.
```powershell
npm run chain:local
```
Deploy the contract in **Terminal 2**.
```powershell
npm run contracts:compile
npm run contracts:deploy:local
```
Copy the printed address into `CONTRACT_ADDRESS` in `apps/api/.env` (keep `CHAIN_ID=31337`), then start the app.
```powershell
npm run dev
```
Open http://localhost:3000.

**MetaMask (local):** add a network with RPC `http://127.0.0.1:8545`, chain ID `31337`, symbol `ETH`. Import two of the throwaway accounts printed by `chain:local`: Account #0 is the contract admin, Account #1 the manufacturer. Those keys are public; never use them on a real network. After restarting the local chain, deploy again, clear MetaMask's activity data (Settings → Advanced), and register new products: the old chain records no longer exist.

## Administrator access

For an existing production administrator, create the ignored file `apps/api/.env.production-admin` locally. Set `ADMIN_EMAIL` to the account email and `NEON_HOST` to the direct production Neon hostname without credentials or a port. Run `node scripts/reset-production-admin.mjs` from the repository root. Confirm the email, paste the production connection string at the hidden prompt and enter the new password twice. A successful reset signs this administrator out of all sessions.

For the first administrator, run `npm run admin:create`. For a new account, supply `ADMIN_PASSWORD` (10–128 characters) through a secret manager or a masked prompt and remove it afterward. For an existing account, the command grants the admin role and keeps the current password. Confirm the account belongs to the intended administrator before promoting it.

## Walkthrough

1. **Manufacturer:** in a second browser profile choose *Register as Manufacturer*, create the account, submit the company profile, then **Wallet → Sign ownership proof**. As admin (MetaMask on Account #0): **Manufacturer Approvals → Approve → Confirm**.
2. **Register a product:** manufacturer → **Register Product**, complete the steps, then sign the transaction.
3. **Barcodes:** download PNG/SVG on the product page, or print from **Barcode Generator**.
4. **Verify:** open *Verify Product* and use the camera, an uploaded image, or the printed code.
5. **Duplicate alert:** verify the same code from three independent browser sessions within 10 minutes.

### Duplicate rules (editable in Admin → Settings)

| Rule | Default | Risk |
|---|---|---|
| Same session and code | within 15 s counts once | none |
| Scans in 10 minutes | 3 | Medium |
| Scans in 24 hours | 10 | High |
| Sessions in 24 hours | 4 / 8 | Medium / High |
| Different marketplaces | 2 | Medium |
| Any scan after revocation | 1 | High |
| 2+ sessions and 3+ total scans | | Low (no customer warning) |

Location is not collected, so there is no geographic rule.

## Sepolia (Alchemy)

1. In [Alchemy](https://dashboard.alchemy.com) create an app for **Ethereum Sepolia** and copy its HTTPS URL.
2. Use a **new, test-only** MetaMask account with free Sepolia ETH from a faucet.
3. In `packages/contracts/.env` set `SEPOLIA_RPC_URL`, `DEPLOYER_PRIVATE_KEY` (that test account) and optionally `ADMIN_WALLET_ADDRESS`.
4. `npm run contracts:deploy:sepolia`, then remove the private key from the file.
5. In the API environment set `CHAIN_ID=11155111`, `SEPOLIA_RPC_URL`, `CONTRACT_ADDRESS`, `CONFIRMATIONS=3`.
6. Optional source verification: `npx hardhat verify --network sepolia <address> <admin address>` inside `packages/contracts`.

Use a separate database (or Neon branch) from your local-chain testing.

## Deployment

Deploy the same GitHub branch to both services. Keep the development and production databases separate.

**Render (backend):** New → Blueprint → select the repository ([render.yaml](../render.yaml)). Enter the variables it asks for. `FRONTEND_URL` and `BETTER_AUTH_URL` are both your **Vercel** address.

**Vercel (frontend):** import the repository, set **Root Directory** to `apps/web`, keep "include files outside the root directory" enabled, and set `BACKEND_URL` to the Render address. Leave `NEXT_PUBLIC_API_URL` empty. Redeploy after changing `BACKEND_URL`.

The browser talks only to Vercel, which forwards `/api/*` to Render, so cookies stay first-party. Render's free plan sleeps; the first request can take about a minute. Create the production admin by running `npm run admin:create` on your PC with the production `DATABASE_URL`, `BETTER_AUTH_SECRET` and URLs in `apps/api/.env`.

After the first deploy, check that rate limiting sees real client addresses; adjust `TRUST_PROXY` if all visitors share one limit.

## Testing

Run `npm run lint` and `npm run typecheck` for static checks. Run `npm run contracts:test` for the Solidity suite. For local demo accounts, set `SEED_PASSWORD` and run `npm run db:seed` against a development database.

> [!WARNING]
> The API and browser tests delete records. Use a **disposable local PostgreSQL database** for both. Browser tests require a local database. Stop existing processes on ports 3000, 4000 and 8545 before starting the browser suite.

In a fresh PowerShell window, replace the example URL with your disposable database URL. Run each step only after the previous one succeeds.

```powershell
$env:TEST_DATABASE_URL="postgresql://postgres:postgres@localhost:5432/cstest"
$env:E2E_DATABASE_URL=$env:TEST_DATABASE_URL
$env:DATABASE_URL=$env:TEST_DATABASE_URL
$env:DIRECT_URL=$env:TEST_DATABASE_URL
$env:NEON_POOL_FROM_DIRECT="false"
npm run db:generate
npm run db:migrate
npm test
npx playwright install chromium
npm run build
npm run test:e2e
```

Close the test shell to discard those environment overrides.

## Known limits

- Email verification and self-service password recovery require an email provider and are not configured. Administrators can use the local reset script described above.
- Revocation is one unit per transaction. A product batch holds up to 500 units.
- Removing a manufacturer on chain does not erase records they already registered.
- If a transaction hash was never received, units are recovered from contract state and show no transaction link.
