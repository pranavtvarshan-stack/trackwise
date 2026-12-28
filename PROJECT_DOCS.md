# Project Build & Architecture Document: TrackWise Pro

**Version:** 2.0.0  
**Last Updated:** December 28, 2026  
**Author / Engineering Team:** TrackWise Pro Development Team  
**Status:** v1.1.0 deployed for personal use. v2.0.0 (multi-account upgrade and hardening) is committed on the `stage-1-hardening` branch and not yet deployed to `main` (see Section 8 for open items)  

---

## 1. Project Overview & Core Purpose

### 1.1 Executive Summary
**TrackWise Pro** is an open, modern, privacy-first personal finance tracking progressive web application (PWA). Engineered specifically around hybrid payment ecosystems (any number of bank, cash, credit card and wallet accounts), TrackWise Pro eliminates user dependency on closed, subscription-gated third-party financial servers by adopting a **Local-First, Cloud-Synced Hybrid Architecture**.

### 1.2 Target Users & Market Positioning
- **Digital & Cash Transactors**: Users in hybrid cash/digital economies (specifically UPI users in India) who need clear tracking across several accounts, without rounding errors.
- **Privacy-Conscious Individuals**: Users who refuse to transmit sensitive financial ledgers, salary slips, and bank account credentials to proprietary fintech backends.
- **Cross-Device Mobile & Desktop Users**: Users requiring a lightweight, installable PWA that functions seamlessly across desktop browsers (Chrome, Opera, Edge, Brave, Safari), mobile browsers, and standalone PWA installations with resilient offline support.

### 1.3 Core Value Proposition
1. **True Data Ownership**: The application has no proprietary database backend. Data resides directly in the browser's persistent storage (IndexedDB with storage persistence lock) and synchronizes bidirectionally to a private spreadsheet on the user's personal Google Drive account.
2. **Instant Zero-Latency UI**: All ledger queries, analytics, category filters, and budget recalculations execute client-side in sub-millisecond timeframes.
3. **Automated Multi-Sheet Spreadsheet Architecture**: Syncs with Google Sheets via a structured 9-tab schema (`Transactions`, `Budgets`, `Recurring Bills`, `Accounts`, `Categories`, `PaymentMethods`, `Receipts`, and the read-only `UPI Expenses` and `Cash Expenses` views) allowing users to execute external analysis, pivot tables, or backups directly in Google Sheets.
4. **Direct Redirect Flow with PKCE S256 & CSRF Protection**: Uses Google's official OAuth 2.0 Authorization Code Flow (`response_type=code`) with PKCE (`code_challenge` / `code_verifier` S256) and CSRF `state` verification stored in `localStorage` with a 10-minute expiry—eliminating popup blockers, COOP (`Cross-Origin-Opener-Policy`) conflicts, and third-party cookie failures across desktop and mobile devices.
5. **XSS-Proof HttpOnly Cookies & Silent Token Refresh**: Refresh tokens are stored strictly inside an `HttpOnly; Secure; SameSite=Lax; Path=/api/auth` cookie (never accessible to JavaScript), auto-refreshed via `/api/auth/refresh` without hourly reconnect banners.
6. **Native iOS 16.4+ & Android PWA Direct Redirect Support**: Standalone Home Screen PWAs handle top-level OAuth navigation natively through in-app authentication sheets, persisting HttpOnly cookies and IndexedDB state directly inside the installed container without manual pairing codes.
7. **Live-Index Incremental Sync Engine**: Maps actual row positions dynamically from remote `values:batchGet` calls rather than caching static row indexes. Uses `values:batchUpdate` for modified rows, `values:append` for new entries, and executes zero remote writes if nothing changed.
8. **Asynchronous IndexedDB Storage with Account Isolation**: Namespaces local financial collections per user email (falling back to `guest` in offline mode) with `navigator.storage.persist()` to protect against Safari eviction.

---

## 2. Tech Stack & Dependencies

TrackWise Pro is constructed using a high-performance, strictly typed modern web stack with zero legacy runtime overhead.

### 2.1 Core Framework & Language
| Component | Technology | Version | Purpose |
| :--- | :--- | :--- | :--- |
| **Runtime & Bundler** | [Vite](https://vitejs.dev/) | `^6.0.3` | High-speed ESM dev server and optimized Rollup production bundler |
| **UI Framework** | [React](https://react.dev/) | `^18.3.1` | Component-driven declarative UI engine (StrictMode enabled) |
| **DOM Renderer** | React DOM | `^18.3.1` | Browser DOM rendering layer |
| **Language** | [TypeScript](https://www.typescriptlang.org/) | `^5.6.3` | Static typing, interface contracts, and compile-time correctness |
| **Vite React Plugin** | `@vitejs/plugin-react` | `^4.3.4` | Fast Refresh and JSX compilation |

### 2.2 Styling & Presentation
| Package | Version | Purpose |
| :--- | :--- | :--- |
| **CSS Framework** | [Tailwind CSS](https://tailwindcss.com/) | `^3.4.16` | Utility-first, mobile-responsive light/dark theme design system |
| **CSS Post-Processor** | [PostCSS](https://postcss.org/) | `^8.4.49` | Modern CSS transformation pipeline |
| **CSS Vendor Prefixer** | [Autoprefixer](https://github.com/postcss/autoprefixer) | `^10.4.20` | Cross-browser CSS ruleset optimization |
| **Class Merger** | [tailwind-merge](https://github.com/dcastil/tailwind-merge) | `^2.5.5` | Dynamic Tailwind class deduplication and conflict resolution |
| **Utility Helper** | [clsx](https://github.com/lukeed/clsx) | `^2.1.1` | Conditional class composition engine |

### 2.3 Visualization, Utilities & Icons
| Package | Version | Purpose |
| :--- | :--- | :--- |
| **Data Visualization** | [Recharts](https://recharts.org/) | `^2.15.0` | SVG-based responsive charting (Bar and Pie charts) |
| **Iconography** | [Lucide React](https://lucide.dev/) | `^0.468.0` | Comprehensive financial, navigation, and state SVG icons |
| **Date Engine** | [date-fns](https://date-fns.org/) | `^4.1.0` | Lightweight, immutable date manipulation and formatting |
| **IndexedDB Wrapper** | [idb](https://github.com/jakearchibald/idb) | `^8.0.4` | Promise-based IndexedDB access |

### 2.4 Testing (development only)
| Package | Version | Purpose |
| :--- | :--- | :--- |
| **Test Runner** | [Vitest](https://vitest.dev/) | `^5.1.2` | Unit tests (`npm test`) |
| **IndexedDB Stub** | [fake-indexeddb](https://github.com/dumbmatter/fakeIndexedDB) | `^6.2.9` | Runs storage and migration tests in Node |

### 2.5 Cloud & External APIs
| Service / Endpoint | Version / URL | Purpose |
| :--- | :--- | :--- |
| **Google OAuth 2.0 Endpoint** | `https://accounts.google.com/o/oauth2/v2/auth` | Full-page redirect, Authorization Code Flow with PKCE (`response_type=code`) |
| **Google Token Revocation** | `https://oauth2.googleapis.com/revoke` | Token revocation on sign-out and disconnect; the result is reported back to the app |
| **Google UserInfo API** | `https://www.googleapis.com/oauth2/v3/userinfo` | Authenticated Google user profile & avatar retrieval |
| **Google Drive API** | `v3` | Finding the TrackWise spreadsheet; storing receipt photos too large for a cell |
| **Google Sheets API** | `v4` | Workbook creation, `ensureSheetsExist`, `values:batchGet`, and atomic `values:batchUpdate` |
| **Web Service Worker** | Cache API (`trackwise-v5`) | Offline launch: network-first pages with a saved copy, cached build files, and no caching of `/api/*` or other sites |

---

## 3. Directory & File Structure

The project follows a modular, feature-oriented structure separating state contexts, service clients, reusable components, and utility libraries.

```
c:\Users\kitch\OneDrive\Documents\Expense Tracker\
├── .env                              # Local environment variables (client ID and secret; never commit)
├── .github/workflows/ci.yml          # Build and unit tests on every push and pull request
├── .env.example                      # Documented template for environment setup
├── .gitignore                        # Git exclusion rules (node_modules, dist, .env)
├── index.html                        # HTML5 SPA entry point, zero-flash theme script, splash screen
├── package.json                      # Dependency manifests, scripts, and build configuration
├── package-lock.json                 # Pinned dependency lockfile
├── postcss.config.js                 # PostCSS plugin registration (Tailwind, Autoprefixer)
├── PROJECT_DOCS.md                   # Complete Project Build & Architecture Document
├── README.md                         # Project introduction and quick-start instructions
├── TrackWise_Project_Summary.docx    # Pre-Stage-1 project summary & launch research notes
├── tailwind.config.js                # Design tokens, color palette, animations, and container specs
├── tsconfig.json                     # TypeScript compiler options and strictness rules
├── vite.config.ts                    # Vite dev server (port 5173) & Rollup manual chunk splitting
├── vitest.config.ts                  # Unit test configuration
│
├── api/auth/                         # Vercel serverless functions
│   ├── exchange.ts                   # Exchanges the OAuth code, sets the account's HttpOnly refresh cookie
│   ├── refresh.ts                    # Issues a fresh access token from the account's cookie
│   └── logout.ts                     # Revokes the token and ends one session, or all of them
│
├── public/                           # Static production assets
│   ├── favicon.ico, favicon.svg      # Browser tab icon, and the drawing the icons are made from
│   ├── icons/                        # wallet-*.png: tab, iOS and PWA icons. Rename them when they change
│   ├── trackwise.webmanifest         # Web App Manifest. Rename it too: Android saves the tab icon under its address
│   └── sw.js                         # Service Worker v7 (/api bypass, fresh HTML, offline copy of the app)
│
└── src/                              # Application source tree
    ├── App.tsx                       # Tab and legal-page routing, sync triggers, notices
    ├── index.css                     # Global Tailwind directives, scrollbar rules, custom utilities
    ├── main.tsx                      # React mount point, ErrorBoundary, SW registration, disconnect listener
    ├── registerServiceWorker.ts      # Service Worker lifecycle registration helper
    │
    ├── __tests__/                    # Vitest unit tests and an in-memory fake of the Google APIs
    │
    ├── components/
    │   ├── accounts/                 # AccountManager, AccountForm, CardDetails, ReconcileDialog, DeleteAccountDialog
    │   ├── analytics/                # AnalyticsReports, AccountSummary (per-account table), SpendRanking
    │   ├── auth/LoginPortal.tsx      # Login gate, OAuth errors, offline mode, disconnect result
    │   ├── budgets/BudgetManager.tsx # Monthly limits and alerts
    │   ├── common/                   # AccountFilter, AccountSelect, PaymentMethodSelect, Dialog, Notice,
    │   │                             #   useTransactionDisplay, CategoryIcon, iconRegistry, ErrorBoundary,
    │   │                             #   CrashRecovery, MethodAccountFields, formStyles, EmptyState,
    │   │                             #   PageSkeleton, ProgressBar, chartTheme, accountTiles,
    │   │                             #   PendingSettlements, RuleForm, UndoToast, PeriodBar, MonthPicker,
    │   │                             #   AnchoredPanel, IconPicker, useConfirm
    │   ├── dashboard/                # OverviewDashboard, SpendHero, StatCard, DailySpend, AccountStrip,
    │   │                             #   MoneyOwed
    │   ├── goals/                    # GoalsManager, GoalDialogs
    │   ├── layout/                   # Header (sync status, menus), Navbar (icon rail and bottom bar), Brand
    │   ├── lock/                     # AppLockGate, LockScreen, AppLockSection (settings)
    │   ├── legal/                    # LegalPage (/privacy and /terms), LegalLinks
    │   ├── modals/                   # Transaction, Recurring, Budget, Export, CsvImport, CsvPreviewTable, QuickEntryTab,
    │   │                             #   ShareFields, MonthlySummarySheet
    │   ├── recurring/                # RecurringManager, CalendarCard, CatchUpDialog, SkipDialog
    │   ├── settings/                 # SettingsView, RulesManager, DisconnectSection
    │   └── transactions/             # TransactionList, MoveTransactionsDialog, BulkActionDialogs
    │
    ├── config/appConfig.ts           # App name, support email, legal date, Google permissions link
    ├── constants/defaults.ts         # Default categories, payment methods, currencies, date formats, sample data
    │
    ├── context/
    │   ├── ExpenseContext.tsx        # Financial state, actions, filters, saving
    │   └── GoogleAuthContext.tsx     # OAuth redirect, tokens, sync lock and status
    │
    ├── services/
    │   ├── calendarSync.ts           # Bills in a Google calendar of their own
    │   ├── disconnect.ts             # Revoke Google access and erase local data
    │   ├── tokenRefresh.ts           # Whether a failed token renewal needs a new sign-in
    │   ├── googleSheetsService.ts    # Pull, merge and push cycle
    │   └── sheets/
    │       ├── googleApi.ts          # Authenticated requests and error handling
    │       ├── merge.ts              # Revision-based merging and tombstone expiry
    │       ├── receipts.ts           # Receipt photos in Google Drive
    │       └── schema.ts             # Tab columns, row reading and writing, header checks
    │
    ├── types/index.ts                # Canonical TypeScript interfaces
    │
    └── utils/
        ├── accounts.ts               # Balances, transfers, legacy migration, reassignment
        ├── budgets.ts                # Overall cap, month totals, safe-to-spend
        ├── bulkActions.ts            # Category, tag, delete and undo for many transactions
        ├── backup.ts                 # JSON backup and restore
        ├── categoryRules.ts          # Rules that choose a category from the text
        ├── creditCards.ts            # Statement cycle, due date, credit used
        ├── billForecast.ts           # Accounts that cannot cover their next bills
        ├── csvImport.ts              # CSV parsing, type detection, duplicate checks
        ├── dailySpend.ts             # Spending and bills per day
        ├── dates.ts                  # Strict date parsing
        ├── duplicate.ts              # Copying a transaction
        ├── extras.ts                 # Fields kept in the Details tab
        ├── filters.ts                # Amount range and receipt filters
        ├── formatters.ts             # Currency, dates, hidden amounts, payment method labels
        ├── funds.ts                  # Warnings about low balances, goal money and card limits
        ├── goals.ts                  # Money held by goals, and progress
        ├── ics.ts                    # Calendar file for bills
        ├── idbStorage.ts             # IndexedDB per user, upgrades, sample data, wipe
        ├── insights.ts               # Balance trend, month comparison, tags and payees
        ├── loans.ts                  # Money borrowed from people
        ├── monthlySummary.ts         # Figures for the printed summary
        ├── period.ts                 # The chosen period, or any one month
        ├── quickEntryParser.ts       # Short text and bank messages
        ├── reconcile.ts              # Balance adjustments
        ├── recurring.ts              # Due dates, logging and skipping cycles, when an item ends
        ├── shares.ts                 # Splits, own share, money owed by others
        └── storage.ts                # Settings and CSV export
```

---

## 4. System Architecture & Data Flow

TrackWise Pro utilizes a **Local-First, Dual-Tier Storage Architecture** paired with a **Popup-Free OAuth 2.0 Direct Redirect Flow**. User actions update local state immediately and are saved to IndexedDB, while an asynchronous synchronization engine debounces and pushes updates to Google Sheets in the background.

### 4.1 High-Level Architecture Diagram

```mermaid
flowchart TD
    User([User Device / Browser / PWA]) -->|User Interaction| ReactApp[TrackWise Pro React Application]
    
    subgraph ClientLayer [Client Execution Context]
        ReactApp --> StateEngine[ExpenseContext State Machine\nActive Views + Tombstone Store]
        StateEngine --> Calculation[Financial Engine: Exact Balances & Stats]
        StateEngine -->|Async Write with rev + Tombstones| LocalStore[(IndexedDB\ntrackwise_pro_db)]
        
        SW[Service Worker sw.js v5] -.->|Offline Copy of the App\nFresh HTML & API Bypass| ReactApp
    end

    subgraph SyncEngine [Hardened Multi-Device Sync & Redirect Auth Engine]
        ReactApp --> AuthContext[GoogleAuthContext]
        AuthContext -->|Full-Page Redirect + PKCE + CSRF State| OAuthEndpoint[Google OAuth 2.0\n/o/oauth2/v2/auth]
        OAuthEndpoint -->|Redirect ?code and state| CodeParser[Module-Level Code Consumer\nScrubs URL via replaceState]
        CodeParser --> AuthContext
        AuthContext -->|Exchange / Refresh / Logout| AuthAPI[Vercel Functions /api/auth/*\nHttpOnly Refresh Cookie]
        StateEngine -.->|1.5s Debounced / 15s Focus / Online Trigger| Mutex[Web Locks Mutex\ntrackwise_sheets_sync]
        Mutex --> MergeEngine[Pull-Before-Push Merge Engine\nrev -> updatedAt -> 30d Prune]
        MergeEngine --> GoogleSheetsClient[googleSheetsService.ts]
    end

    subgraph GoogleCloud [Google Cloud Platform Services]
        AuthContext -->|Profile Lookup| UserInfoAPI[Google UserInfo v3 API]
        GoogleSheetsClient -->|Drive API v3: Find Spreadsheet| DriveAPI[Google Drive REST API]
        GoogleSheetsClient -->|Sheets API v4: batchGet, batchClear, batchUpdate| SheetsAPI[Google Sheets REST API]
        DriveAPI --> TargetSheet[TrackWise Pro Spreadsheet\n12 Managed Tabs]
        SheetsAPI --> TargetSheet
    end
```

### 4.2 End-to-End Authentication & Data Synchronization Lifecycle

1. **OAuth 2.0 Direct Redirect with PKCE (S256) & CSRF Verification**:
   - When the user clicks **"Sign in with Google"**, `GoogleAuthContext.tsx` generates:
     - Cryptographic CSRF `state` nonce
     - PKCE code pair (`code_verifier` and `code_challenge` SHA-256 base64url)
   - These are saved into `localStorage` (`trackwise_oauth_pkce`) with a strict **10-minute expiry window** so mobile PWAs returning from an external browser or Custom Tab never lose session state.
   - The browser redirects to `https://accounts.google.com/o/oauth2/v2/auth` with:
     - `response_type=code`
     - `redirect_uri=window.location.origin` (strictly origin, no trailing slash)
     - `scope=openid email profile https://www.googleapis.com/auth/drive.file`, plus `calendar.app.created` only for someone who connects Google Calendar
     - `code_challenge`, `code_challenge_method=S256`, `prompt=consent`, `access_type=offline`
   - Because authentication uses top-level direct redirects, it eliminates popup blockers, COOP (`Cross-Origin-Opener-Policy`), `window.closed` polling errors, and third-party cookie restrictions across desktop, iOS Safari, and mobile PWAs.

2. **StrictMode-Safe Single-Use Code Consumption & Serverless Token Exchange**:
   - When Google redirects back to `${origin}/?code=...&state=...`, `consumeRedirectUrlParams()` runs immediately at module load:
     - Strips `?code=...&state=...` from the browser URL instantly via `window.history.replaceState`.
     - Validates returned `state` against `localStorage`, enforcing the 10-minute TTL.
     - Retrieves `code_verifier` and immediately wipes the PKCE session from `localStorage`.
   - A module-level `redeemedCodeSet` (`Set<string>`) guarantees that React 18 `<StrictMode>` double-mounting will **never** trigger duplicate `/api/auth/exchange` calls for the same single-use authorization code.
   - `/api/auth/exchange` exchanges the code with Google's token endpoint (`https://oauth2.googleapis.com/token`) using server-side `GOOGLE_CLIENT_SECRET`.
   - The returned `refresh_token` is saved in an **`HttpOnly; Secure; SameSite=Lax; Path=/api/auth`** cookie (max-age 180 days) rather than being exposed to browser JavaScript.
   - Each account has its own cookie, `trackwise_refresh_token_<Google user ID>`. The browser says which account it wants. A cookie without an ID, from before there were several accounts, is moved to the right name the first time it is used, after checking with Google whose it is.
   - The ephemeral `access_token` is returned to the client and silently refreshed via `/api/auth/refresh` whenever `Date.now() >= expiresAt - 60000`, removing hourly reconnect banners entirely. Only a clear "not signed in" from the server asks the user to reconnect. If the server or the connection fails, the session is kept, the pill says `Not synced`, and the app tries again after a minute (`tokenRefresh.ts`).

3. **Native iOS 16.4+ & Android PWA Authentication Architecture**:
   - Modern iOS (iOS 16.4+) and Android standalone Home Screen PWAs execute top-level redirects (`window.location.assign`) seamlessly inside native in-app authentication sheets.
   - Upon redirect completion, `HttpOnly` refresh cookies and local storage tokens are stored directly inside the isolated standalone container.
   - Tapping **"Sign in with Google"** works natively out-of-the-box across installed PWAs without requiring manual pairing codes or secondary devices.
   - For users browsing in Safari before installing, a subtle dismissible tip advises installing to the Home Screen and logging in directly for the best fullscreen experience.

4. **Live-Index Incremental Sync Engine & Mutex Web Locks**:
   - Every sync (`performSync`) acquires a cross-tab mutex via the browser **Web Locks API** (`navigator.locks.request('trackwise_sheets_sync', ...)`).
   - Inside the lock, `performSync` pulls remote rows first via `values:batchGet` and constructs a live `Map<id, actualSheetRowNumber>` directly from the pulled response (never relying on stale local row caches).
   - All seven record types (transactions, budgets, recurring items, accounts, categories, payment methods, receipts) are reconciled using monotonic `rev` precedence and `updatedAt` timestamps.
   - If nothing changed remotely (`!remoteChanged`), write calls are skipped entirely.
   - Only modified rows are updated at their live `actualSheetRowNumber` via `values:batchUpdate`, and brand-new rows are appended via `values:append`. `values:batchClear` + full rewrites are reserved for 30-day tombstone pruning, and never run while the Sheet contains a row that could not be read.
   - Syncing waits until the signed-in user's IndexedDB data has loaded. Edits made while a sync is running are merged with its result, not overwritten.

---

## 5. Database Schema & Data Models

### 5.1 Browser Storage

#### Financial data: IndexedDB (`src/utils/idbStorage.ts`)
Database `trackwise_pro_db`, version 4 (version 2 added `accounts`, version 3 `rules`, version 4 `goals`). An upgrade only creates missing stores; existing records are not changed. Every record is keyed by `[namespace, id]`, where the namespace is the signed-in email or `guest`. All collections keep soft-delete tombstones; the UI only shows active records.

| Object store | Contents | Synced to Google Sheets |
| :--- | :--- | :--- |
| `transactions` | Transaction ledger, including receipt images | Yes; large receipt photos go to Drive (see `Receipts` below) |
| `budgets` | Monthly category limits, and the overall cap (`categoryId` is `__overall__`) | Yes |
| `recurring` | Recurring bills and income | Yes |
| `accounts` | Bank, cash, credit card and wallet accounts | Yes |
| `categories` | Default and custom categories | Yes |
| `paymentMethods` | Default and custom payment methods | Yes |
| `rules` | Text that chooses a category | Yes |
| `goals` | Savings goals | Yes |

Older `trackwise_*_v1` financial keys in `localStorage` are migrated into IndexedDB when a user's data loads.

#### Accounts and transfers (`src/utils/accounts.ts`)
- **Account**: `id`, `name`, `type` (`bank`, `cash`, `credit_card`, `wallet`), `openingBalance` (negative for money owed), `isDefault`, `isArchived`, `createdAt`, `updatedAt`.
- **Transaction**: `type` is `expense`, `income` or `transfer`. `accountId` is required. A transfer also has `transferToAccountId`.
- **Balance** = opening balance + income − expenses − transfers out + transfers in. The combined total includes archived accounts.
- **Transfers** move money between the user's own accounts. They are never counted as income or expenses in the dashboard, budgets, reports or exports.
- **Payment method and account pairs**: `Cash` goes only with `cash` accounts; every other method goes only with `bank`, `wallet` and `credit_card` accounts. Transfers can use any two accounts. The transaction and recurring forms choose the payment method first, offer only accounts that fit, and block saving a pair that does not. If a saved record has a pair that does not fit, the form keeps the account, corrects the method, and says so.
- **Moving transactions** to another account changes the payment method only if it would not fit the new account.
- **Deleting an account** moves its transactions, recurring items and opening balance to another account, so the total does not change. Transfers between the two accounts are removed.

#### Migration from the two-wallet version
Runs on every load and only touches records without an account, so it is safe to repeat:
1. If there are no accounts, `UPI / Primary Bank` (`acc_upi_primary`, default) and `Cash` (`acc_cash`) are created with an opening balance of 0.
2. Transactions and recurring items paid with `Cash` go to `Cash`; everything else goes to `UPI / Primary Bank`. Each account's balance equals the old wallet balance.
3. The account IDs are fixed, so several devices that migrate the same data produce the same accounts.

#### Settings and session: `localStorage`
| Key | Description |
| :--- | :--- |
| `trackwise_settings_v1` | Currency, theme, date format, decimals, and whether amounts are hidden. Each device has its own. `index.html` reads the theme from it before React starts |
| `trackwise_init_<namespace>` | Prevents sample data from being added twice in offline mode |
| `trackwise_dismiss_ios_tip` | Hides the iOS install tip |
| `trackwise_auth_user` | Google profile of the open account |
| `trackwise_saved_accounts` | Everyone signed in on this device: profile, linked Sheet and last sync. No tokens |
| `trackwise_auth_token` | Short-lived Google access token |
| `trackwise_auth_expires_at` | Access token expiry (epoch ms) |
| `trackwise_offline_mode` | Whether the user chose offline mode |
| `trackwise_sheet_id`, `trackwise_sheet_url` | Linked Google Sheet |
| `trackwise_last_sync` | Time of the last completed sync |
| `trackwise_custom_google_client_id` | Legacy fallback client ID |
| `trackwise_adopt_guest` | Set when an offline user signs in, so their offline data moves into the account |
| `trackwise_add_tab` | The tab the Add form opens on: `quick` or `manual` |
| `trackwise_daily_view` | Spending by day on Home: `week` or `month` |
| `trackwise_calendar_<Google user ID>` | Google Calendar reminders: days before, calendar ID, what was last sent, and the last problem |
| `trackwise_calendar_pending` | The account waiting for Google's calendar permission page |
| `trackwise_app_lock` | App lock: salted PIN hash, when to lock, and the fingerprint credential ID |
| `trackwise_app_lock_tries` | Wrong PINs in a row, and when the next may be tried |
| `trackwise_last_backup_<namespace>`, `trackwise_backup_snooze_<namespace>` | Last full backup downloaded here, and when its reminder was put off |
| `trackwise_sheet_full_seen` | When the "nearly full" warning was last closed |
| `trackwise_logout_pending` | Sign-out could not reach the server; finished on the next visit. Holds account IDs, or `true` for everyone |
| `trackwise_oauth_pkce` | PKCE verifier and CSRF state, valid for 10 minutes |

The refresh tokens are not in browser storage. Each is kept in an HttpOnly cookie, `trackwise_refresh_token_<Google user ID>`.

### 5.2 Google Sheets 12-Tab Workbook Schema

The application creates and maintains a dedicated Google Sheets workbook entitled **`TrackWise Pro - Personal Finance`**. Missing/empty `Rev` cells on legacy sheets automatically default to `1`.

#### Protection against manual edits
| What happened in the Sheet | What TrackWise does |
| :--- | :--- |
| A header was renamed, moved or removed | Stops the sync before writing anything, and names the column to fix |
| A row has an unreadable amount, date, type or ID | Skips the row, shows a warning with the row number, and keeps the local copy |
| A tab was deleted | Rebuilds it from this device; for `Transactions` and `Budgets` it also says so |
| The Sheet comes from an older version | Adds the new columns and tabs in place |

Local IndexedDB data is never overwritten by data that could not be read. User text is written as plain text, so it cannot run as a formula. `Row Check` repeats the row's ID; if they differ (an older app version rewrote the row), the newer columns in that row are ignored.

#### Sheet 1: `Transactions` (`A1:P`)
*Stores every historical transaction record including soft-delete tombstones and monotonic revision numbers.*
| Col | Field Name | Type | Description / Example |
| :--- | :--- | :--- | :--- |
| **A** | ID | `string` | Unique identifier (UUID or `tx_*`) |
| **B** | Date | `string` | ISO 8601 Date (`YYYY-MM-DD`) |
| **C** | Title | `string` | Transaction description (e.g., "Grocery Shopping") |
| **D** | Type | `string` | `expense` \| `income` \| `transfer` |
| **E** | Category ID | `string` | Category ID (e.g., `cat_groceries`); empty for transfers |
| **F** | Amount | `number` | Monetary value with full decimal precision (`450.50`) |
| **G** | Payment Method | `string` | `UPI`, `Cash`, or the ID of a custom method |
| **H** | Notes | `string` | Optional descriptive context |
| **I** | Tags | `string` | Semicolon-separated tags (`"food;weekend"`) |
| **J** | Updated At | `string` | ISO timestamp of last modification |
| **K** | Is Deleted | `boolean` | Soft-delete tombstone flag (`FALSE` / `TRUE`) |
| **L** | Rev | `number` | Monotonic revision counter (`1`, `2`, `3`...) |
| **M** | Account ID | `string` | Account; for a transfer, the one the money leaves |
| **N** | Transfer To Account ID | `string` | Receiving account, transfers only |
| **O** | Import Key | `string` | Identifies the bank statement row it was imported from |
| **P** | Row Check | `string` | Copy of the ID |

#### Sheet 2: `UPI Expenses` (`A1:G`, cleared on `A2:H`)
*Auto-filtered active view containing only non-deleted UPI expenses, with a dynamic `=SUMIFS` total.*
- **Header (Row 1)**: `Date`, `Title`, `Category ID`, `Amount`, `Notes`, `Tags`, `Updated At`
- **Rows 2..N**: Active expense records where `isDeleted === false` and `paymentMethod === 'UPI'`
- **Footer Row**: Labelled **"TOTAL UPI EXPENSES"** with dynamic formula:
  `=SUMIFS(Transactions!F2:F, Transactions!D2:D, "expense", Transactions!G2:G, "UPI", Transactions!K2:K, FALSE)`

#### Sheet 3: `Cash Expenses` (`A1:G`, cleared on `A2:H`)
*Auto-filtered active view containing only non-deleted Liquid Cash expenses, with a dynamic `=SUMIFS` total.*
- **Header (Row 1)**: `Date`, `Title`, `Category ID`, `Amount`, `Notes`, `Tags`, `Updated At`
- **Rows 2..N**: Active expense records where `isDeleted === false` and `paymentMethod === 'Cash'`
- **Footer Row**: Labelled **"TOTAL CASH EXPENSES"** with dynamic formula:
  `=SUMIFS(Transactions!F2:F, Transactions!D2:D, "expense", Transactions!G2:G, "Cash", Transactions!K2:K, FALSE)`

Expenses that use a custom payment method appear in neither view, but are always in `Transactions`.

#### Sheet 4: `Budgets` (`A1:G`)
*Configured monthly spending limits, alert thresholds, tombstones, and revisions.*
| Col | Field Name | Type | Description / Example |
| :--- | :--- | :--- | :--- |
| **A** | ID | `string` | Budget record ID |
| **B** | Category ID | `string` | Category identifier |
| **C** | Monthly Limit | `number` | Monthly budget ceiling |
| **D** | Alert Threshold | `number` | Percentage warning threshold (e.g., `80`) |
| **E** | Updated At | `string` | ISO timestamp |
| **F** | Is Deleted | `boolean` | Soft-delete tombstone flag (`FALSE` / `TRUE`) |
| **G** | Rev | `number` | Monotonic revision counter (`1`, `2`, `3`...) |

#### Sheet 5: `Accounts` (`A1:N`)
*Columns A–D are a readable summary; the records start at column E. `P1:Q1` shows the total balance.*
- **Summary (A–D)**: `Wallet / Account`, `Live Balance`, `Currency`, `Last Synced (UTC)`
- **Record (E–N)**: `ID`, `Name`, `Type`, `Opening Balance`, `Is Default`, `Is Archived`, `Created At`, `Updated At`, `Is Deleted`, `Rev`

#### Sheet 6: `Recurring Bills` (`A1:P`)
*Subscription tracker and repeating bill definitions with monotonic revision tracking and tombstones.*
| Col | Field Name | Type | Description / Example |
| :--- | :--- | :--- | :--- |
| **A** | ID | `string` | Unique bill identifier |
| **B** | Title | `string` | Subscription name (e.g., "Netflix Premium") |
| **C** | Amount | `number` | Recurring cost with decimal precision (`649.00`) |
| **D** | Type | `string` | `expense` \| `income` |
| **E** | Category ID | `string` | Category identifier (`cat_utilities`) |
| **F** | Payment Method | `string` | Assigned payment method (`UPI`, `Cash`, etc.) |
| **G** | Frequency | `string` | `daily` \| `weekly` \| `monthly` \| `yearly` |
| **H** | Next Due Date | `string` | ISO due date (`YYYY-MM-DD`) |
| **I** | Start Date | `string` | ISO start date (`YYYY-MM-DD`) |
| **J** | Active | `boolean` | `TRUE` / `FALSE` |
| **K** | Notes | `string` | Optional notes/reminders |
| **L** | Rev | `number` | Monotonic revision counter (`1`, `2`, `3`...) |
| **M** | Updated At | `string` | ISO timestamp of last modification |
| **N** | Is Deleted | `boolean` | Soft-delete tombstone flag (`FALSE` / `TRUE`) |
| **O** | Account ID | `string` | Account the item is paid from or into |
| **P** | Row Check | `string` | Copy of the ID |

#### Sheet 7: `Categories` (`A1:I`)
`ID`, `Name`, `Type`, `Icon`, `Color`, `Is Default`, `Updated At`, `Is Deleted`, `Rev`. Includes custom categories.

#### Sheet 8: `PaymentMethods` (`A1:G`)
`ID`, `Label`, `Icon`, `Is Default`, `Updated At`, `Is Deleted`, `Rev`.

#### Sheet 9: `Receipts` (`A1:H`)
`Transaction ID`, `Storage`, `MIME Type`, `Size (Bytes)`, `Reference`, `Updated At`, `Is Deleted`, `Rev`.

| Storage | When | Reference |
| :--- | :--- | :--- |
| `inline` | The encoded photo is at most 45,000 characters (a cell holds 50,000) | The photo itself |
| `drive` | Larger photos | ID of an image file TrackWise creates in the user's Drive, using the same `drive.file` scope |
| `local-only` | The upload failed | Empty; the user is warned and the next sync tries again |

#### Sheets 10 to 12: `Rules`, `Goals` and `Details`
These tabs are created when missing. No existing tab gained, lost or moved a column.
- **`Rules`**: `ID`, `Pattern`, `Category ID`, `Created At`, `Updated At`, `Is Deleted`, `Rev`.
- **`Goals`**: one row per savings goal, with the same revision columns.
- **`Details`**: `ID`, `Kind`, `Record ID`, `Data`, `Updated At`, `Is Deleted`, `Rev`. `Data` is JSON with the newer fields of a transaction (`splits`, `owed`, `settles`, `goalId`, `goalOut`, `loan`), a recurring item (`transferToAccountId`, `skip`, `billDay`, `endDate`, `paymentsLeft`) or an account (`creditLimit`, `statementDay`, `dueDay`, `interestRate`). It has its own revision (`extraRev`), so an older app version that edits the record cannot erase these fields.

Older app versions ignore the three tabs. They skip recurring transfers, and goal contributions within one account, as unreadable rows. They show only the starting amount of a goal, count borrowed money as income and repayments as spending, and show the overall cap as a budget with no known category.

---

## 6. Core Features & Implementation Details

### 6.1 Executive Dashboard (`src/components/dashboard/OverviewDashboard.tsx`)
- **Account Filter & Account Strip**: Balance and period spending for each account plus the combined total. Selecting one filters the Dashboard, Transactions and Reports. Budgets always cover all accounts.
- **Expandable Metrics Cards (Mobile & Desktop)**:
  - *Net Savings Card*: Shows net savings, savings rate, and the total or selected account balance; expands to the period's activity.
  - *Total Income Card*: Displays aggregated period income; expands on click in both mobile and desktop views to show an itemized breakdown of every income source.
  - *You Spent Block (`SpendHero`)*: Comes first. Shows the period's expenses and how much is left of this month's budgets across all accounts; expands on click to list every expense item.
  - *Top Category Card*: Highlights the highest spending category; expands on click to show all expenses in that category.
- **Period**: Ready-made periods, or any month with **Pick a month** (`PeriodBar`, `utils/period.ts`). Home, Ledger and Insights share the choice.
- **Spending by Day** (`DailySpend`, `utils/dailySpend.ts`): Bars for one week, or the month as a calendar where darker days had more spending. It follows the chosen account and month. A dot marks days when a bill is due, and a day opens its expenses.
- **Money Owed**: One line each for what others owe the user and what the user owes, linking to the details in Insights and Accounts.
- **Charts** are in Insights (`src/components/analytics/`), to keep Home short:
- **Net Worth Trend**: The total, or one account's balance, at the end of each of the last 12 months. It is worked back from the balance now, so the last point always matches.
- **This Month vs Last**: The top five categories compared with the same days of last month. For a chosen month that is over, both months are compared in full.
- **Cash Flow Chart**: Recharts `BarChart` comparing income and expenses for the six months up to the chosen one.
- **Category Spend Distribution**: Recharts `PieChart` / `DonutChart` displaying proportional spend breakdown.
- **Recent Activity Ledger**: Quick-access list of recent transactions with inline edit/delete controls.

### 6.2 Transaction Management (`src/components/transactions/TransactionList.tsx` & `TransactionModal.tsx`)
- **Advanced Filtering Engine**: Filter across search keywords, accounts, transaction types (`all`, `income`, `expense`, `transfer`), categories, payment methods, date ranges, amount range, and receipts.
- **Multi-Field Sorting & Pagination**: Sort by date, amount, title, or category; paginate large ledgers smoothly.
- **Decimal-Accurate Monetary Input**: Preserves exact paise/cents across input, storage, dashboard cards, and Google Sheets sync.
- **Bulk Actions**: `Select` in the ledger picks entries shown by the current filters. The logic is in `src/utils/bulkActions.ts`. Each action is one state update, so it makes one IndexedDB transaction and one sync, however many rows it changes.
  - **Move account** moves income and expenses, for example old credit card entries that migration placed in `UPI / Primary Bank`. Transfers are skipped.
  - **Category** needs only expenses or only income, and offers the categories that fit.
  - **Add tag** keeps existing tags and skips entries that already have the tag.
  - **Delete** asks first, then offers **Undo** for 10 seconds, also on other pages. Undo restores entries as a newer version, so it works even after the deletion has synced.
- **Add Form**: Tags, notes, the receipt, borrowed money, goals and sharing with others are under **More details**. It opens by itself when any of them is filled in, and lists them when it is closed.
- **Quick and Manual**: A new entry can be added in two tabs, and the form opens on the one used last. **Quick** (`QuickEntryTab`) reads short text (`250 lunch gpay`) or a pasted bank message on the device, shows what it understood, and saves it. If something is missing it opens Manual at that field. A message about an OTP, or a payment that failed or has not happened, must be checked in Manual first. If no category matches, the user has to choose one. Clearing the text also clears the main fields in Manual.
- **Copy and edit, and Repeat today**: Open a filled-in copy, or save one with today's date.
- **Splits and Shares**: An expense can be split across categories, and parts of it can be owed by others. Balances use the full amount. Income, spending and budgets use only the user's own share. A payback changes the balance but is not income.
- **Older Payment Methods**: Payment methods no longer listed in Settings appear in the filter as "older entries".
- **Tagging & Notes**: Structured metadata tags and notes per transaction.
- **Ledger Rows**: A row shows the title, category, account and amount. Opening it shows the payment method, notes, tags and receipt, and on phones also Edit and Delete.
- **Filters on Phones**: Search and period stay visible. The other filters and the sort order open with **Filters**, which shows how many are set.

### 6.3 Budgeting & Financial Guardrails (`src/components/budgets/BudgetManager.tsx` & `BudgetModal.tsx`)
- **Dynamic Progress Meters**: Color-coded utilization bars (`< 70%` Emerald, `70%–90%` Amber, `> 90%` Rose).
- **Month Selector**: Shows spending in earlier months against today's limits. Past limits are not stored.
- **Overall Cap**: An optional limit on all spending, separate from category budgets.
- **Safe to Spend Today**: What is left of the cap, or of all category budgets if there is no cap, divided by the days left including today. Never below 0. For a past month, Home shows the average spent per day instead, as budgets are about the current month.
- **Threshold Alerts**: Visual warning badges when spending approaches or passes a limit.

### 6.4 Recurring Bills & Subscriptions (`src/components/recurring/RecurringManager.tsx` & `RecurringModal.tsx`)
- **Frequency Scheduling**: Supports `daily`, `weekly`, `monthly`, and `yearly` recurrences with due-date countdowns and header overdue badges.
- **Logging**: Mark Paid logs one cycle. When several cycles are overdue, the user chooses one or all. Nothing is logged automatically.
- **Skip**: Moves the due date on by 1 to 99 cycles without logging. The card shows how many were skipped, with Undo. From 3 days before the bill returns, the page offers Keep, Skip more or Pause.
- **Ends**: An item can end on a date or after a number of payments, such as an EMI. The card shows how many are left and what they add up to. A finished item is kept, but no longer counts in totals, forecasts, reminders or the calendar. Skipping does not use up a payment, so a bill with a set number ends later.
- **Pause**: Stops a bill until it is resumed. It then starts from its next due date, so the paused months are not overdue.
- **Not enough money for bills** (`utils/billForecast.ts`, also on the dashboard): follows each account except cards through its recurring items for 30 days, in date order. Goal money is left out, and expected recurring income is counted and mentioned. It shows what is missing on the first date, then what later bills need.
- **Limits**: Reminders appear only while the app is open. Skipping or pausing does not stop a real autopay.
- **Transfers**: A recurring item can be a transfer, such as a card payment.
- **Google Calendar Reminders** (`CalendarCard`, `services/calendarSync.ts`): Optional, and only when signed in. TrackWise makes a calendar called TrackWise Bills with a repeating event per active bill, and a reminder at 9 am 1, 3 or 7 days before.
  - It uses the `calendar.app.created` scope, which covers only calendars the app made. The scope is asked for when the user chooses Connect, never at sign-in.
  - After each Sheet sync, changed bills are sent. If nothing changed, Google is not asked. A problem here never stops the Sheet from syncing.
  - The calendar's ID is noted on the Sheet file (`appProperties`), so all devices use one calendar. Each device connects by itself, and the last one to send a change decides the reminder time.
  - Turn off deletes that calendar. Signing out leaves it as it is.
  - Setup in Google Cloud: enable the **Google Calendar API**, and add the scope under Data Access.
- **Export to Calendar**: An `.ics` file with a repeating event per active bill and a reminder at 9 am the day before. It is a copy, so it must be exported again after bills change.
- **Full Cloud Sync**: Syncs bidirectionally with the dedicated `'Recurring Bills'` Google Sheet tab across devices.

#### Savings goals (`src/components/goals`, `utils/goals.ts`)
- **What a goal holds** is worked out from transactions and never stored: a transfer with `goalId` adds money, one with `goalOut` as well takes it out, and an expense with `goalId` was paid from the goal. `currentAmount` is only the starting amount, kept in `linkedAccountId`.
- **Contributions** ask for the account the money comes from and the account it is saved in. If they are the same, nothing moves and that part is only reserved.
- **Free to spend** is the balance minus goal money. Net Savings also shows what was put into goals, paid from goals, and left over.
- **Deleting a goal** turns its money into regular savings, either where it is or moved to another account.

#### Dates (`common/DateField.tsx`)
Every date field uses the app's own calendar, because the browser's cannot be styled or kept inside the screen. It opens under the field on a computer and at the bottom of the screen on a phone, and works with the arrow keys, Page Up/Down, Enter and Escape. The title above the days opens the months, and then the years, 12 at a time.

#### Not enough money (`utils/funds.ts`, `common/FundsGate.tsx`)
- **Refused**: anything that takes a bank, cash or wallet account below zero, or a card over its limit. This covers transactions, transfers, goals, bills, repayments, and moving or deleting entries. Deleting checks only for accounts below zero. A change that does not make an account worse is always allowed.
- **Ways to fix it**: `FundsGate` offers Add money, Pay with a card that has room, and Change account. It works from live balances and saves by itself once they are enough. If all accounts together are not enough, it says how much is still missing.
- **Add money** (`common/AddMoneyDialog.tsx`): from one or several accounts, as income, as borrowed money, or in the opening balance.
- **Goal money** is never counted as free. Spending it asks first.
- **Not refused**: CSV import, sync, restoring a backup, deleting an account, and interest or fees on a card, because these record what has already happened. An account below zero is labelled and offers Add money.

#### Borrowed money (`utils/loans.ts`, `common/BorrowedMoney.tsx`)
Borrowing is an income entry with `loan` set to the person's name, and repaying is an expense entry with the same name. Both change the balance, and neither counts as income or spending.

#### Credit cards (`utils/creditCards.ts`)
- A card shows what is owed and what can still be spent. Paying more than is owed leaves extra money, which is spent before the limit.
- **Bill**: what was owed on the last statement day, less what has been paid since. The dashboard and Bills page show it from 7 days before the due date, and after it if it is late.
- **Interest** is only estimated, from the yearly rate and the days each billed purchase was owed. The real charge is entered with Add interest or fee, and goes to the category `Interest & Fees`.

### 6.5 Financial Analytics & Reporting (`src/components/analytics/AnalyticsReports.tsx`)
- **Account Summary**: Income, expenses, transfers in and out, and current balance per account, with a combined row.
- **Payment Method and Category Breakdown**: Distribution across all payment methods and a category analytics matrix.
- **Top Merchants and Tags**: Spending by title and by tag. An expense with several tags counts under each.
- **Day-of-Week Spending**: Bar chart showing which days have the most spending.

### 6.6 Header, Navigation & Resilient Avatars (`src/components/layout/Header.tsx` & `Navbar.tsx`)
- **Cloud Sync Status Pill**: Displays live states (`Synced`, `Syncing...`, `Not synced` with a retry, `Reconnect` on token expiry, or `Sign in to Backup` in offline mode).
- **Resilient Google Profile Avatars**: Renders user photos with `referrerPolicy="no-referrer"` (preventing Google CDN `403` blocks) and automatic `onError` fallback to an initial badge in `common/AccountAvatar.tsx`.
- **Accounts** (`AccountMenu.tsx`, `services/savedAccounts.ts`): The profile menu switches between the Google accounts signed in on the device, adds another, and signs out of one or all. Each account keeps its own data, Sheet and session. Switching reloads the page, and other open tabs follow, so nothing of one person can reach another's Sheet. It also works offline. If an account's session has expired, it opens with its local data and offers Reconnect. Settings such as the currency and theme are shared on the device.
- **Hide Amounts**: The eye button shows `₹••••` in place of amounts. Exports, and amounts being typed or imported, are not masked.
- **Lock**: The lock button locks the app at once, or sets up the app lock if it is off. On phones it takes the place of the theme button, which is also in Settings.
- **Navigation**: From 1024 px wide, a floating icon rail lists every page. Below that, a bottom bar holds Home, Ledger, the add button, Budgets and More. **More** opens Accounts, Goals, Subscriptions & Bills, Analytics & Insights, and Settings.
- **Global Shortcuts**: Keyboard shortcuts (`N` or `Ctrl/Cmd+K`) open the Add Transaction modal from anywhere. They do nothing while a form is open. "Add Transaction" on the installed app's icon (`/?action=add`) opens the same form.

### 6.7 Data Portability & Settings (`src/components/settings/SettingsView.tsx`, `CsvImportModal.tsx`, `ExportModal.tsx`)
- **Export**: `.csv` by period, account and type, a one-page monthly summary to print or save as PDF, and a full `.json` backup.
- **Currency and Dates**: Nine currencies and six date formats. Changing the currency does not convert amounts.
- **Categories**: For expenses, income or both, with icons chosen from pictures.
- **Confirmations** use the app's own dialog (`useConfirm`), never the browser's.
- **Locked Production OAuth Config**: The custom Client ID input is intentionally omitted from Settings UI so users cannot break cloud sync by misconfiguring credentials.
- **Wipe Data**: Deletes all transactions, budgets, recurring items and goals, on this device and in the Sheet. Accounts and categories are kept, and every opening balance is reset to 0.
- **App Lock** (`services/appLock.ts`, `components/lock/`): An optional PIN of 4 to 8 digits, with fingerprint where the device has it (WebAuthn, checked by the device without a server). It is set per device and covers every account.
  - It locks when the app is opened, and after the chosen time away. Nothing is loaded before the first unlock. Later locks only hide the app, so a half-filled form is kept.
  - After 5 wrong PINs each further one means a longer wait, up to 15 minutes. A forgotten PIN can only be solved by erasing the device's data.
  - It keeps other people out of the app. It does not encrypt the data, so it does not stop someone who can use the browser's developer tools.
- **Backup Reminder** (`utils/backupReminder.ts`): The dashboard asks for a full backup after 30 days offline or 90 days with Google. Later hides it for a week.
- **Sheet Size**: Settings shows how much of Google's limit of 10 million cells is used. From 80% a warning appears, and returns a week after it is closed.
- **Disconnect Google & Clear Local Data**: After confirmation, revokes Google access for every account signed in there, erases every user's TrackWise data in the browser, and reloads all open tabs. The Sheet and receipt files stay in the user's Drive. If Google does not confirm the revocation, the login screen links to the Google permissions page.
- **Sample Data**: Added only in offline mode, never for a signed-in user.

### 6.8 CSV Import Pipeline (`src/utils/csvImport.ts`, `CsvImportModal.tsx`)
1. **Account first**: the file picker stays disabled until an account is chosen.
2. **Reading**: handles quoted text, `,` `;` or tab separators, and statements with lines above the header row. Columns are detected and can be changed.
3. **Type per row**: from debit/credit or withdrawal/deposit columns, a Dr/Cr marker, or signed amounts. If nothing shows the direction, the user must choose. Every row can be overridden.
4. **Strict dates**: unrecognised dates are flagged, never replaced with today's date. If dates could be day-first or month-first, the app says how it is reading them.
5. **Duplicates**: rows are compared with the chosen account by date, amount, and normalised description or reference. Matches are skipped, so importing a file twice adds nothing. Two identical purchases on the same day are both kept.
6. **Import** stays disabled until each problem row is fixed or skipped.

### 6.9 Offline Launch (`public/sw.js`)
- When the service worker installs, it saves the app page and every JS and CSS file that page needs, so the app opens offline after one online visit.
- Pages always come from the network when it is available. A new release replaces the saved copy only after all its files have been saved.
- The web font comes from Google and is not saved, so the app may use a system font offline.

### 6.10 Crash Recovery (`src/components/common/CrashRecovery.tsx`)
- The crash screen offers **Download JSON Backup** before anything can be erased. It reads IndexedDB directly and saves one file per user on the device.
- **Erase data and reload** asks for confirmation, then clears IndexedDB, `localStorage`, and the saved copy of the app. The saved copy is kept if the server cannot be reached, because the app could not load without it.

### 6.11 Icons (`src/components/common/iconRegistry.ts`)
Categories, payment methods and accounts store an icon name. Every name that can be saved must be listed in this file; unknown names show a tag icon. Do not use `import * as` with `lucide-react`: it adds about 750 kB.

### 6.12 Legal Pages (`src/components/legal/LegalPage.tsx`)
`/privacy` and `/terms` open without signing in. They are linked from the footer, login screen and Settings.

### 6.13 Design Tokens (`src/index.css`, `tailwind.config.js`)
- Colors are CSS variables with a light and a dark value, so one class (for example `bg-surface` or `text-fg-muted`) works in both themes. Do not add raw Tailwind palette colors or `dark:` color variants.
- `accent`, `income`, `expense` and `warn` each have a solid for white text (`bg-income`), `-text`, `-soft`, `-line` and `-vivid` (bars and charts only; it is too light for white text). Transfers use `transfer-text` and `transfer-soft`.
- `hero-*` is the deep emerald of the menu and the main dashboard block, with gold highlights. `tile-*` (mint, peach, butter, sky, lilac) are block colors that carry normal text. `accountTiles.ts` gives each account type its color.
- Shared classes: `card`, `btn`, `btn-primary`, `btn-secondary`, `icon-btn`, `pill-select`. Form fields use `FIELD_CLASS` in `formStyles.ts`.
- Use a normal `<select>`: `index.css` styles the open list in browsers that support `appearance: base-select`. Others show their own picker. `optionDot` adds a category color.
- `glass` (emerald tint, blur, light edge) is for the menu only: a floating bar on phones, a rail (`glass-rail`) on computers. It turns solid without blur support or when the device asks for reduced transparency.
- The font is Figtree. All digits have equal width (`tabular-nums` on `body`).
- Animations stop when the device asks for reduced motion.

---

## 7. Environment Variables, Configuration & Build Setup

### 7.1 Environment Variables
Client-exposed variables use the `VITE_` prefix. The client secret must not:

```ini
# .env.example
# Google Cloud Console OAuth 2.0 Client ID (Web Application type)
VITE_GOOGLE_CLIENT_ID=your-google-client-id.apps.googleusercontent.com

# Client secret (serverless functions only; never commit or expose to the browser)
GOOGLE_CLIENT_SECRET=

# Support / grievance email on /privacy and /terms (optional; defaults to the address in src/config/appConfig.ts)
VITE_SUPPORT_EMAIL=
```

> **Security Note:** The Google OAuth Client ID is a public client identifier. Token issuance is strictly restricted by Google Cloud Console's **Authorized JavaScript Origins** and **Authorized Redirect URIs** rules.

#### Required Google Cloud Console OAuth Settings:
- **Application Type**: Web application
- **Authorized JavaScript Origins** (no trailing slash `/`):
  - `http://localhost:5173`
  - `http://localhost:5174`
  - `https://trackwise-git-main-pranav-28ae.vercel.app`
  - `https://trackwise-ruddy.vercel.app`
- **Authorized Redirect URIs** (Required for Direct Redirect Flow, no trailing slash `/`):
  - `http://localhost:5173`
  - `http://localhost:5174`
  - `https://trackwise-git-main-pranav-28ae.vercel.app`
  - `https://trackwise-ruddy.vercel.app`
- **OAuth Consent Screen**:
  - Add your Gmail address(es) under **Test users** while in Testing mode, or click **Publish App** for general access.
- **Enabled APIs in GCP Console**:
  1. Google Drive API
  2. Google Sheets API

### 7.2 Local Development Setup

#### Prerequisites
- Node.js `v18.0.0` or higher (Node.js 20+ recommended)
- npm `v9.0.0` or higher

#### Step-by-Step Installation
```bash
# 1. Clone repository
git clone https://github.com/pranavtvarshan-stack/trackwise.git
cd trackwise

# 2. Install dependencies
npm install

# 3. Configure environment
cp .env.example .env
# Edit .env and set VITE_GOOGLE_CLIENT_ID

# 4. Start local development server
npm run dev
```
The dev server starts on strict port `http://localhost:5173/`.

### 7.3 Build & Code Splitting Optimization

`vite.config.ts` splits heavy vendor dependencies into dedicated cacheable chunks via Rollup's functional `manualChunks`:

```typescript
// vite.config.ts
build: {
  rollupOptions: {
    output: {
      manualChunks(id) {
        if (id.includes('node_modules')) {
          if (id.includes('recharts') || id.includes('d3')) {
            return 'vendor-charts';
          }
          if (id.includes('lucide-react')) {
            return 'vendor-icons';
          }
          return 'vendor';
        }
      }
    }
  },
  chunkSizeWarningLimit: 900
}
```

#### Production Build Command
```bash
# Type check and build optimized production bundle
npm run build
```
Emitted `/dist` bundles:
- `dist/index.html` (~9.9 kB)
- `dist/assets/index-[hash].css` (~64.9 kB)
- `dist/assets/index-[hash].js` (~301.2 kB)
- `dist/assets/vendor-[hash].js` (~256.3 kB)
- `dist/assets/vendor-charts-[hash].js` (~332.3 kB)
- `dist/assets/vendor-icons-[hash].js` (~34.2 kB)

#### Unit Tests
```bash
npm test
```
On Windows, run builds and tests from PowerShell. They can fail in Git Bash when the working directory has a lowercase drive letter (`c:`).

### 7.4 Deployment Configuration (Vercel)

Structured for zero-configuration continuous deployment on [Vercel](https://vercel.com):
- **Framework Preset**: Vite
- **Root Directory**: `./`
- **Build Command**: `npm run build`
- **Output Directory**: `dist`
- **Install Command**: `npm install`
- **Environment Variables**: Configure `VITE_GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in Vercel Project Settings → Environment Variables.

---

## 8. Current Status, Known Gaps & Next Steps

### 8.1 Completed Milestones
- [x] **XSS-Proof OAuth Authorization Code Flow (HttpOnly Refresh Cookie)**:
  - Backend serverless routes (`/api/auth/exchange`, `/api/auth/refresh`, `/api/auth/logout`) with 180-day HttpOnly cookie token storage.
  - Silent background token refresh (`getValidAccessToken()`) within 60 seconds of expiration, completely eliminating the hourly reconnect banner.
  - Full-page redirect sign-in with PKCE and CSRF state, limited to the `openid email profile https://www.googleapis.com/auth/drive.file` scopes. `calendar.app.created` is asked for only when the user connects Google Calendar.
- [x] **Asynchronous IndexedDB Storage + Persistence Lock + Account Isolation**:
  - High-performance asynchronous storage layer (`idbStorage.ts`) powered by `idb` with per-user account isolation namespaced by user email (`guest` offline fallback).
  - Browser storage persistence locked via `navigator.storage.persist()` on app initialization.
  - Seamless zero-data-loss migration from legacy `localStorage` on initial startup; `localStorage` now holds only settings and session values (see Section 5.1).
- [x] **Live-Index Incremental Sync Engine (No Stale Row Caching)**:
  - Dynamically builds live row index maps (`Map<id, actualSheetRowNumber>`) from pulled `values:batchGet` responses.
  - Granular diff engine: updates modified rows via single-row `values:batchUpdate`, appends new rows via `values:append`, and completely skips all write calls when `!remoteChanged`.
  - Automatic 30-day tombstone purge with clean `values:batchClear` full rewrite strictly reserved for initial setup or tombstone pruning.
  - Dynamic `=SUMIFS` formulas and account balances refreshed in `UPI Expenses`, `Cash Expenses`, and `Accounts`.
- [x] **Stage 1: Foundation & Multi-Account Upgrade** (built, not yet deployed):
  - Accounts, transfers, and automatic migration from the UPI/Cash version.
  - Full Sheets sync, including accounts, custom categories, payment methods and receipts, with protection against manual edits.
  - New CSV import pipeline, legal pages, one-step disconnect, and unit tests.
- [x] **Stage 1 Hardening** (v2.0.0, on `stage-1-hardening`, not yet deployed to `main`):
  - Payment method and account rules, bulk move, offline launch, and crash recovery with backup.
  - Icon bundle reduced from 780 kB to 34 kB, and GitHub Actions checks.
- [x] **Feature batch** (on `v2-feature-batch`, not yet deployed): bulk actions, category rules, recurring transfers and catch-up, duplicate, quick entry, credit cards, reconciliation, goals, splits and shares, budget cap, new insights, hidden amounts, more filters, calendar and PDF export, currencies and date formats.
- [x] **PWA Optimization & Service Worker**:
  - Service Worker with strict network-only bypass for all `/api/*` endpoints.
  - PNG icons with separate files for `any` and `maskable`. Android builds its opening screen from the manifest's name, icon and `background_color`, which match the splash in `index.html`.
  - Removed static GIS script tag from `index.html`.

### 8.2 Production Deployment & Credentials Checklist
1. **Google Cloud Console OAuth 2.0 Credentials**:
   - In Google Cloud Console under **APIs & Services > Credentials > OAuth 2.0 Client IDs**:
     - **Authorized JavaScript origins**: `http://localhost:5173` (for local development) and `https://<your-vercel-domain>.vercel.app` (for production).
     - **Authorized redirect URIs**: `http://localhost:5173` and `https://<your-vercel-domain>.vercel.app`.
2. **Environment Variables**:
   - `VITE_GOOGLE_CLIENT_ID`: Public Google OAuth 2.0 Web Client ID.
   - `GOOGLE_CLIENT_SECRET`: Private client secret configured in `.env` (for local Vite dev) and in Vercel Project Settings → Environment Variables (for serverless token exchange and refresh).

### 8.3 Status Check: December 29, 2026
- `npm run build` (TypeScript check and Vite build) passes.
- `npm test` passes: 385 tests covering the calendar sync, spending by day, when bills end, periods, the app lock, backup reminders, Sheet size, sign-in sessions, account switching, balances, budgets, splits, goals, funds warnings, bill forecasts, cards, recurring items, quick entry, calendar and summary exports, currencies, transfers, migration, payment method rules, bulk actions and undo, crash backups, CSV import, Sheet reading and writing, merging, and full sync cycles against a fake Google API.
- The main flows were also checked in Microsoft Edge with a simulated Google backend. Sign-in, sync, Drive uploads and token revocation have **not** been tested against real Google services.
- Offline launch, updating to a new release, bulk move and crash recovery were checked in Microsoft Edge on Windows, not on a phone.

### 8.4 Known Issues

**Sync**
- [ ] **Mixed versions:** a device still running the two-wallet version does not understand accounts or transfers. Update every device before adding accounts.
- [ ] **Newer fields:** update every device before using recurring transfers or goal contributions, or an end for a bill. An older version skips recurring transfers, does not count money added to goals, and keeps repeating a bill that has ended.
- [ ] **Bills that already moved:** bills due on the 29th to 31st no longer move to an earlier day, but one that an earlier version already moved must be corrected once by editing its next due date.
- [ ] **Sample data from earlier versions:** samples that an earlier version already merged into a user's Sheet are not removed automatically.

**Launch requirements**
- [ ] Export a JSON backup and copy the Google Sheet before deploying. Older versions cannot open the upgraded database.
- [ ] Test sign-in, sync, receipt upload, switching between two accounts, and disconnect with real Google accounts.
- [ ] Confirm the support email address works, and have the privacy policy and terms reviewed.
- [ ] Check the OAuth consent screen's publishing status and branding.
- [ ] Require the CI check before merging to `main` in GitHub. CI reports failures, but does not stop Vercel from deploying by itself.

### 8.5 Roadmap
1. **Foundation:** built (Stage 1). The open items above remain.
2. **Fast entry:** typed and pasted-message entry are built. Voice is not started.
3. **Android app** (not started): capture payment notifications, with the user approving each entry.
4. **Extras:** safe-to-spend is built. Subscription alerts and shared household tracking are not started.

**Later ideas:** currency conversion, biometric app lock, and bank sync through Account Aggregator (needs a licence or regulated partner).

---
*End of Document. Last checked against the code on December 28, 2026.*