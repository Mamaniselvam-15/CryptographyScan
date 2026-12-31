# CryptographyScan

**Scan. Verify. Trust.** Blockchain-based product authentication and counterfeit detection using SHA-256 hashing and barcode verification.

> A verified record confirms that registered data is intact. A barcode can still be copied onto a counterfeit item.

`Next.js → (same-origin /api proxy) → Express → Prisma → Neon PostgreSQL`, with `ProductRegistry.sol` on Ethereum Sepolia (read through Alchemy, written with MetaMask).

| Folder | Contents |
|---|---|
| `apps/web` | Next.js App Router frontend |
| `apps/api` | Express API, Prisma schema and migrations, tests ([API reference](apps/api/API.md)) |
| `packages/contracts` | Solidity contract, Hardhat tests and deploy script |
| `packages/shared` | Types, Zod schemas, contract ABI |
| `e2e` | Browser journey test |

All commands run in PowerShell from the project root.

## 1–3. Prerequisites and install
Install [Node.js 22 LTS](https://nodejs.org) (22.12 or newer), [Git](https://git-scm.com), [VS Code](https://code.visualstudio.com) and the [MetaMask](https://metamask.io/download/) extension. Open the folder with `code .`, then:

```powershell
npm install
npm run setup:env
```

## 4–6. Neon database, environment, migrations
1. At [neon.tech](https://neon.tech) create a project. In **Connect**, copy the **pooled** string (host contains `-pooler`) and the **direct** string.
2. Put them in `apps/api/.env` as `DATABASE_URL` and `DIRECT_URL`. Never paste them into chat or commit them.
3. Create the tables:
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

## 7–10. Run locally (no real ETH)
**Terminal 1**, keep open:
```powershell
npm run chain:local
```
**Terminal 2:**
```powershell
npm run contracts:compile
npm run contracts:deploy:local
```
Copy the printed address into `CONTRACT_ADDRESS` in `apps/api/.env` (keep `CHAIN_ID=31337`), then:
```powershell
npm run dev
```
Open http://localhost:3000.

**MetaMask (local):** add a network with RPC `http://127.0.0.1:8545`, chain ID `31337`, symbol `ETH`. Import two of the throwaway accounts printed by `chain:local`: Account #0 is the contract admin, Account #1 the manufacturer. Those keys are public; never use them on a real network. After restarting the local chain, deploy again, clear MetaMask's activity data (Settings → Advanced), and register new products: the old chain records no longer exist.

## 11–16. Walkthrough

For an existing production administrator, create the ignored file `apps/api/.env.production-admin` locally. Set `ADMIN_EMAIL` to the account email and `NEON_HOST` to the direct production Neon hostname without credentials or a port. Run `node scripts/reset-production-admin.mjs` from the repository root. Confirm the email, paste the production connection string at the hidden prompt and enter the new password twice. A successful reset signs this administrator out of all sessions.

11. **First administrator:** `npm run admin:create` asks for email, and name for a new account. Supply `ADMIN_PASSWORD` (10+ characters) securely via a masked prompt or secret manager, not shell history; remove it afterward. There is no web signup for admins.
12. **Manufacturer:** in a second browser profile choose *Register as Manufacturer*, create the account, submit the company profile, then **Wallet → Sign ownership proof**. As admin (MetaMask on Account #0): **Manufacturer Approvals → Approve → Confirm**.
13. **Register a product:** manufacturer → **Register Product**, complete the steps, then sign the transaction.
14. **Barcodes:** download PNG/SVG on the product page, or print from **Barcode Generator**.
15. **Verify:** open *Verify Product* and use the camera, an uploaded image, or the printed code.
16. **Duplicate alert:** verify the same code in three new tabs within 10 minutes.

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

## 17. Deploy
**GitHub** (from the project root, after creating an empty repository):
```powershell
git init; git add .; git commit -m "CryptographyScan"; git branch -M main
git remote add origin https://github.com/YOUR_NAME/cryptographyscan.git
git push -u origin main
```
Use a new repository or branch so your old project stays untouched.

**Render (backend):** New → Blueprint → select the repository (`render.yaml`). Enter the variables it asks for. `FRONTEND_URL` and `BETTER_AUTH_URL` are both your **Vercel** address.

**Vercel (frontend):** import the repository, set **Root Directory** to `apps/web`, keep "include files outside the root directory" enabled, and set `BACKEND_URL` to the Render address. Leave `NEXT_PUBLIC_API_URL` empty. Redeploy after changing `BACKEND_URL`.

The browser talks only to Vercel, which forwards `/api/*` to Render, so cookies stay first-party. Render's free plan sleeps; the first request can take about a minute. Create the production admin by running `npm run admin:create` on your PC with the production `DATABASE_URL`, `BETTER_AUTH_SECRET` and URLs in `apps/api/.env`.

After the first deploy, check that rate limiting sees real client addresses; adjust `TRUST_PROXY` if all visitors share one limit.

## Scripts and tests
`dev`, `build`, `lint`, `typecheck`, `test`, `test:e2e`, `db:generate`, `db:migrate`, `db:seed` (demo accounts, local only; set `$env:SEED_PASSWORD`), `chain:local`, `contracts:compile|test|deploy:local|deploy:sepolia`.

`npm test` and `npm run test:e2e` **delete all data** in their database. Use a local PostgreSQL or a throwaway Neon branch:
```powershell
$env:TEST_DATABASE_URL="postgresql://postgres:postgres@localhost:5432/cstest"   # migrate it first
npm test
$env:E2E_DATABASE_URL=$env:TEST_DATABASE_URL
npx playwright install chromium
npm run build; npm run test:e2e   # stop other servers on ports 3000, 4000 and 8545 first
```
To migrate that test database, set `$env:DIRECT_URL` to it, run `npm run db:migrate`, then `Remove-Item Env:DIRECT_URL`.

## Known limits
- No email verification or password reset (no email provider configured).
- Revocation is one unit per transaction. A product batch holds up to 500 units.
- Removing a manufacturer on chain does not erase records they already registered.
- If a transaction hash was never received, units are recovered from contract state and show no transaction link.
