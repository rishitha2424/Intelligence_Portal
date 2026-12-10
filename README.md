# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.


## Updating KAM Master Data

All Key Account Manager (KAM) and General Manager (GM) data across the portal comes from **one generated JSON file**: `src/data/kam_master.json`.

- **Source Excel (only source of truth):** `data-source/KAM_details_SkyGeni_format.xlsx` (`Sheet1`, header on row 6: `#`, `Region`, `Country`, `Account_Name`, `Account Owner`, `General Manager`).
- **Approved name/country aliases:** `src/data/kam_aliases_approved.json`.
- **Region source & optional overrides:** Regions are read strictly from `src/data/master_telecom.json`. To override a country's KAM region later (e.g. India -> APAC), add it to `src/data/kam_region_overrides.json` and rebuild.

Whenever new rows are added to `data-source/KAM_details_SkyGeni_format.xlsx` (or new aliases / region overrides are edited), regenerate the master JSON and run the audit:

```powershell
npm run build:kam
npm run audit:kam
npm run build
```

Any newly matched operators on the website will automatically turn from **amber** (*Not verified*) to **blue** (*Confirmed in KAM data*).


## How to replace sample data with real data

Accounts from the KAM master Excel that do not yet match a website operator in `src/data/master_telecom.json` are seeded with sample analytics in **`data-source/sample_operator_data.xlsx`** (`Operators_Profile`, `Support_Tickets`, `AMC_Contracts`, and `Competitors`).

1. Open `data-source/sample_operator_data.xlsx`.
2. Find the operator row(s) you have real figures for and edit the metrics.
3. Change the **`Data Type`** column on those rows from **`Sample`** to **`Real`** (leave `Country`, `Operator`, `Region`, `KAM`, and `GM` matching the KAM master file).
4. Run the rebuild & Postgres load commands:

```powershell
npm run build:sample
npm run load:sample   # only when DATABASE_URL points to intel_db
npm run build
```

- Rows marked **`Real`** are never overwritten by `npm run build:sample`.
- If an operator later matches a real website operator (via `src/data/kam_aliases_approved.json`), its old **`Sample`** rows are dropped automatically on the next `npm run build:sample` run.
- To hide the **`Sample data`** badges globally without editing components, set `SHOW_SAMPLE_BADGE = false` in `src/utils/dataProvenance.jsx` and run `npm run build`.


## How to set up email

Invite and password reset emails are sent from the portal server (VM) using an SMTP relay. Ask the IT / VM team for these values and add them to `.env` on the server:

```env
SMTP_HOST=your-mail-relay-host
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASSWORD=
SMTP_FROM="Intelligence Portal <Bhargow.N@mobileum.com>"
SMTP_REJECT_UNAUTHORIZED=true
APP_BASE_URL=http://10.10.51.71
```

- **Port & TLS:** Set `SMTP_SECURE=true` only when using port `465`. Use `SMTP_SECURE=false` for port `587` (STARTTLS) or port `25`.
- **Internal relays with no login:** Leave `SMTP_USER` and `SMTP_PASSWORD` empty — the portal will not send login credentials.
- **Self-signed certificate:** If the test reports a certificate error on an internal relay, set `SMTP_REJECT_UNAUTHORIZED=false`.
- **Links in emails:** `APP_BASE_URL` controls the base link in invite/reset emails and Copy Link buttons (for the VM, `http://10.10.51.71`).

After saving `.env`, test email delivery from the VM folder:

```bash
npm run mail:test -- someone@mobileum.com
```

Then restart the app (`pm2 restart intelligence-main`) so the running server picks up the new `.env` values. If email cannot be sent, Admins/Owners can still use **Copy invite link** or **Copy reset link** in the **Users** dialog.
