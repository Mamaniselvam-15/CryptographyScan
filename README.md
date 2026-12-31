<p align="center">
  <img src="docs/cover.svg" alt="CryptographyScan — Scan a barcode. Check the record on Ethereum." width="100%">
</p>

<p align="center">
  <strong><a href="https://cryptographyscan-dev.vercel.app/">Live demo</a></strong> &nbsp; · &nbsp;
  <strong><a href="https://cryptographyscan-dev.vercel.app/verify">Verify a product</a></strong> &nbsp; · &nbsp;
  <a href="docs/setup.md">Developer guide</a> &nbsp; · &nbsp;
  <a href="apps/api/API.md">REST API</a> &nbsp; · &nbsp;
  <a href="packages/contracts/contracts/ProductRegistry.sol">Smart contract</a>
</p>

**CryptographyScan** lets a shopper check an individual product against a record its manufacturer signed on Ethereum Sepolia. A shopper can scan a label, upload an image or enter the code manually. Public verification works without an account or wallet.

**Try it without a label.** Open [Verify a product](https://cryptographyscan-dev.vercel.app/verify), select a marketplace if prompted, then choose **Enter Product ID**. Enter `DEMO-UNREGISTERED-01` to see how the app handles an unknown code. For a successful check, use a code from a registered unit.

## What a scan tells you

A copied barcode can pass a record check. Imagine two packages carrying the same label. Both scans point to the same registered unit. If the code appears across multiple marketplaces or in a burst of scans, CryptographyScan flags the activity for review.

| Result | What it means |
| --- | --- |
| `VERIFIED` | The product details and manufacturer wallet match an active registry entry. Check that the displayed details match the package. |
| `DUPLICATE` | The record matches, but the scan history looks unusual. Check the seller and purchase source. |
| `REVOKED` | The registration has been withdrawn. Review the revocation reason before relying on the product. |
| `PENDING` | The registration is awaiting confirmation. Try again shortly. |
| `FAILED` | The code is unknown, the registration is missing or a record check failed. Review the reason shown. |
| `UNAVAILABLE` | The service could not complete the check. No verdict was issued. |

[Explore the verification logic](apps/api/src/services/verify.ts) · [Review duplicate detection rules](apps/api/src/services/duplicate.ts)

## From registration to verification

1. **Approve a manufacturer.** The manufacturer signs a wallet challenge. An administrator reviews the application and approves the wallet.
2. **Register individual units.** The API normalizes each unit’s details and computes a SHA-256 hash. The manufacturer signs the registration transaction in MetaMask and prints a barcode for each unit.
3. **Check a scan.** The API recomputes the hash, checks the manufacturer wallet and revocation status, then evaluates recent scans for unusual patterns.

```mermaid
flowchart TD
    Web["Next.js · Scan and manage products"] -->|"/api"| API["Express · Better Auth"]
    API -->|Prisma| DB[("Neon PostgreSQL")]
    API -->|"Read via Alchemy"| Registry["ProductRegistry · Sepolia"]
    Web -->|"Request signature"| Wallet["MetaMask"]
    Wallet -->|"Signed transaction"| Registry
```

**What goes on chain?** The contract stores a digest of the unit ID, the product hash, the manufacturer wallet and registration or revocation timestamps. PostgreSQL holds the product details and scan history. A change to the batch number changes the hash. A change to the display price leaves it intact. See the [exact fields used for hashing](apps/api/src/services/hash.ts).

## Run locally

Use Node.js 22.12 or newer, Git and a dedicated development database. Start at the repository root.

```sh
git clone https://github.com/Mamaniselvam-15/cryptographyscan.git
cd cryptographyscan
npm ci
npm run setup:env
```

Follow the [developer guide](docs/setup.md) to configure Neon, deploy the local Hardhat contract and start the web app. In Windows PowerShell, use `npm.cmd` if the shell blocks `npm.ps1`.

> [!WARNING]
> The integration and browser tests clear their target databases. [Configure a disposable test database](docs/setup.md#testing) before running them.

## Explore the code

| Area | Start here | Main tools |
| --- | --- | --- |
| Web app | [Scanner](apps/web/src/features/verify/verify-client.tsx) · [Dashboard](apps/web/src/features/dashboard) | Next.js, React, TypeScript |
| Backend | [Routes](apps/api/src/routes/index.ts) · [API reference](apps/api/API.md) | Express, Better Auth |
| Data | [Schema](apps/api/prisma/schema.prisma) · [Migrations](apps/api/prisma/migrations) | Prisma, PostgreSQL |
| Blockchain | [Registry](packages/contracts/contracts/ProductRegistry.sol) · [Contract tests](packages/contracts/test) | Solidity, Hardhat |
| Shared code | [Types, validation and ABI](packages/shared) | TypeScript, Zod |
| Quality checks | [API tests](apps/api/tests) · [Browser tests](e2e) · [CI workflow](.github/workflows/ci.yml) | Vitest, Playwright |

[Deployment guide](docs/setup.md#deployment) · [Service health](https://cryptographyscan-dev.vercel.app/api/health) · [Report an issue](https://github.com/Mamaniselvam-15/cryptographyscan/issues)
