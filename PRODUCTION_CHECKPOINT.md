# Version Checkpoint: TrackWise Pro v2.0.0

**Milestone:** TrackWise v2 (Multi-Account Upgrade & Stage 1 Hardening)  
**Version:** `2.0.0`  
**Checkpoint Date:** December 28, 2026  
**Live Production URL (still serving `v1.1.0`):** [https://trackwise-ruddy.vercel.app/](https://trackwise-ruddy.vercel.app/)  
**Git Branch:** `stage-1-hardening`  
**Git Tag:** `v2.0.0`  

---

## 1. Checkpoint Verification Summary

TrackWise Pro `v2.0.0` is committed on the `stage-1-hardening` branch ahead of `main` (`v1.1.0-production`) so existing production users on `main` are not upgraded until backups and live Google account checks are completed.

| Component | Status | Verification Detail |
| :--- | :--- | :--- |
| **Multi-Account & Transfers** | **TESTED** | Arbitrary Bank, Cash, Credit Card, and Wallet accounts with opening balances, non-P&L transfers, and automatic migration from UPI/Cash |
| **9-Tab Sheets Sync Engine** | **TESTED** | Syncs Transactions, Budgets, Recurring Bills, Accounts, Categories, PaymentMethods, and Receipts plus read-only views; row/range protection against manual edits |
| **CSV Import Pipeline** | **TESTED** | Per-row income/expense detection, unclear-date warnings, and duplicate skipping |
| **Payment Method & Account Rules** | **TESTED** | Payment methods constrain selectable accounts; bulk Move Transactions dialog; wipe-data resets account balances to 0 |
| **Crash Recovery & Backups** | **TESTED** | Crash screen exports JSON backup (schema `2.0`) and clears IndexedDB, `localStorage`, and caches |
| **Offline PWA & Icon Bundle** | **TESTED** | Service Worker `trackwise-v5` caches full app shell for offline launch; explicit icon registry reduces `vendor-icons` to ~34 kB |
| **Legal Pages & Disconnect** | **TESTED** | `/privacy`, `/terms`, and one-step "Disconnect Google & Clear Local Data" flow |
| **Unit Tests & Build** | **PASSED** | `npm test` (5 test files, 106 tests via Vitest + `fake-indexeddb`) and `npm run build` (`tsc && vite build`) |

---

## 2. Pre-Deployment Checklist (Before Merging to `main`)

Per [PROJECT_DOCS.md](PROJECT_DOCS.md) Section 8.3–8.4, complete these before merging `stage-1-hardening` into `main` (which triggers Vercel production deployment):

- [ ] Export a JSON backup and copy the live Google Sheet (older versions cannot open the upgraded database).
- [ ] Test sign-in, 9-tab sync, receipt Drive upload, and one-step disconnect against a real Google account (current tests used a simulated Google API and Edge testing).
- [ ] Verify offline launch, SW update, bulk move, and crash recovery on a physical phone.
- [ ] Confirm `VITE_SUPPORT_EMAIL` / support address works and review Privacy Policy & Terms.
- [ ] Require the GitHub Actions CI check before merging to `main`.

---

## 3. Rollback & Branch Navigation

```bash
# Fetch all branches and tags
git fetch --all

# Inspect or work on TrackWise v2
git checkout v2.0.0
# or
git checkout stage-1-hardening

# Roll back to previous live production release (v1.1.0)
git checkout v1.1.0-production

# Install & verify
npm ci
npm test
npm run build
```

---
*Signed off: TrackWise Pro Engineering Team*
