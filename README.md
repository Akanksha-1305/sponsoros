# SponsorOS: sponsorship growth center

RISA Labs Growth APM assignment, **Challenge B: Sponsorship Growth**, festival city **Mumbai**.
Author: **Akanksha** (add your surname before submitting)

| Deliverable | Where |
|---|---|
| Three-slide strategy (PDF) | `slides/RISA_Growth_APM_Sponsorship_Akanksha.pdf` (source: `slides/slides.html`, build: `python3 scripts/build_slides.py --url <your live link>`) |
| Working product: dashboard, campaign and task management, collections ledger, embedded AI analyst | Live: https://claude.ai/artifact/DoHzsuh9KGXbiHKboMWByk. Vercel deployment: **TODO, add URL after `vercel --prod`** (also: open `index.html` directly, or the claude.ai artifact link once shared) |
| README: research, assumptions, calculations, framework, setup, tools, limitations | this file |

The whole product is one self-contained file, `index.html`, built from `src/`. It needs no server or install and runs from a link, from Vercel or GitHub Pages, or straight from disk.

---

## 1. The decision in one paragraph

The north-star metric is **net sponsorship cash received before the festival opens**, not deals signed. The 2025 data shows why this matters. It records ₹22.4L of confirmed partnership value, but ₹2.4L of that is in-kind, there are **no invoice or receipt records at all**, and one sponsor (Cobalt Learning) was confirmed at ₹80K and later withdrew. Every one of the 24 confirmed deals came from introductions, creator referrals or the inbound form. The 148 brands reached by cold email, LinkedIn and revival produced zero. So the plan:

- bets on trust and stated sponsor intent;
- runs cold outreach only as a capped, measured test;
- treats collection as a stage of the funnel with its own owner and thresholds.

**Base target: ₹24.0L cash collected. Stretch: ₹43.6L. Downside: ₹14.2L.**

## 2. Why Mumbai

- Mumbai has India's densest concentration of brand marketing and partnership decision-makers (FMCG, fintech, media and D2C headquarters). Sponsorship sales are relationship sales, and in-person meetings within days shorten the cycle.
- Mumbai already has a mature college-festival sponsorship market (for example IIT Bombay's Mood Indigo and Techfest), so brands have budget lines for it. That is a proof of category, not a forecast of our scale.
- Alumni, incubator and agency networks supply the warm introduction paths that the 2025 data says convert.

## 3. Data: sources, rules and verified numbers

**Source:** `data/Sponsor_Dataset.xlsx`, the RISA Challenge B dataset (synthetic CampusFest 2025, festival 12–13 Apr 2025, records 15 Jan–20 Apr 2025). `scripts/build_data.py` exports it to `data/source.json` with no changes; duplicate rows are kept on purpose so the app can show that it removes them.

**Calculation rules,** taken from the dataset's own Read me and applied in `src/engine.js`:

1. A selected date means end of that day in IST. Nothing after the cutoff leaks into a snapshot.
2. Qualification and opportunity histories are full-state versions. The engine uses the latest version per brand or opportunity on or before the cutoff and never sums history rows.
3. Identical rows sharing a stable ID are import retries and are ignored.
4. Confirmed value is not cash, and in-kind is excluded from cash.
5. Campaign attribution uses the opportunity's originating campaign and is observational.

**Data-quality findings:**

| Table | Raw rows | Kept | Duplicate IDs |
|---|---|---|---|
| Interactions | 953 | 950 | SI00001, SI00019, SI00110 |
| Qualification history | 434 | 433 | BQ0003 |
| Opportunity history | 230 | 228 | OH00001, OH00015 |

**Headline numbers** as of 11 Apr 2025 (festival eve). These are reproduced independently by `scripts/verify_metrics.py` (pandas) and match the app exactly.

| Metric | Value |
|---|---|
| Brands touched / with a real conversation (positive reply, meeting held, introduction or inbound) | 180 / 79 |
| Qualified brands (latest status) vs revised goal | 60 vs 55 |
| Opportunities / reached proposal stage | 58 / 46 |
| Confirmed partnerships vs revised goal | 24 vs 28 (86%) |
| Confirmed value | ₹22.4L (cash ₹20.0L from 20 deals; in-kind ₹2.4L from 4) |
| Average confirmed cash deal | ₹1,00,000 |
| Confirmed after reaching proposal | 24 / 46 = 52% |
| Open opportunities at festival eve | 26, ₹14.4L proposed, all from cold campaigns |
| Reversed confirmations | 1 (Cobalt Learning, confirmed 25 Feb, withdrew 20 Mar) |
| Median days from opportunity creation to confirmation | 10 |
| Cash receipts in the source | none |

**By originating campaign:**

| Campaign | Brands touched | Conversations | Opps | Reached proposal | Confirmed | Value |
|---|---|---|---|---|---|---|
| Warm Partner Introductions | 8 | 8 | 9 | 9 | 8 | ₹7.85L |
| Creator Network Referrals | 19 | 19 | 9 | 9 | 9 | ₹7.85L |
| Partner Interest Form | 17 | 17 | 7 | 7 | 7 | ₹6.70L |
| Brand Discovery Email | 91 | 14 | 11 | 7 | 0 | ₹0 |
| Brand Leader LinkedIn | 37 | 13 | 12 | 8 | 0 (1 reversed) | ₹0 |
| Past Conversation Revival | 20 | 8 | 10 | 6 | 0 | ₹0 |

**What the data cannot tell us:** cash collected, spend or cost per channel, team hours, sponsor ROI or attendance outcomes, causal uplift of any campaign, and why deals were lost. The app says this explicitly wherever it matters, and so does the AI analyst.

## 4. Target model: detailed calculations

The model is built bottom-up per channel. Counts round at each stage (`Math.round`), and every rate is conversion from the previous stage. Cash = deals × average deal × collection rate.

### Base case (75% collection)

| Bet | Prospects | → Conv. | → Proposals | → Deals | Avg deal | Signed | Cash |
|---|---|---|---|---|---|---|---|
| Alumni & partner intros | 40 | ×0.75 = 30 | ×0.60 = 18 | ×0.60 = 10.8 → 11 | ₹1.10L | ₹12.10L | ₹9.075L |
| Creator referrals | 40 | ×0.70 = 28 | ×0.55 = 15.4 → 15 | ×0.55 = 8.25 → 8 | ₹1.00L | ₹8.00L | ₹6.000L |
| Sponsor-intent microsite | 35 | ×0.68 = 23.8 → 24 | ×0.55 = 13.2 → 13 | ×0.55 = 7.15 → 7 | ₹0.95L | ₹6.65L | ₹4.988L |
| AI-scored outbound (test) | 150 | ×0.24 = 36 | ×0.60 = 21.6 → 22 | ×0.12 = 2.64 → 3 | ₹1.00L | ₹3.00L | ₹2.250L |
| Category syndicates | 20 | ×0.60 = 12 | ×0.60 = 7.2 → 7 | ×0.45 = 3.15 → 3 | ₹0.75L | ₹2.25L | ₹1.688L |
| **Total** | **285** | **130** | **75** | **32** | **₹1.00L** | **₹32.00L** | **₹24.00L** |

### Stretch (85% collection)

| Bet | Prospects | Conv. | Proposals | Deals | Avg deal | Signed | Cash |
|---|---|---|---|---|---|---|---|
| Alumni & partner intros | 60 | 45 | 27 | 16 | ₹1.20L | ₹19.20L | ₹16.32L |
| Creator referrals | 60 | 42 | 23 | 13 | ₹1.10L | ₹14.30L | ₹12.16L |
| Sponsor-intent microsite | 50 | 34 | 19 | 10 | ₹1.05L | ₹10.50L | ₹8.93L |
| AI-scored outbound | 200 | 48 | 29 | 3 | ₹1.00L | ₹3.00L | ₹2.55L |
| Category syndicates | 30 | 18 | 11 | 5 | ₹0.85L | ₹4.25L | ₹3.61L |
| **Total** | **400** | **187** | **109** | **47** | **₹1.09L** | **₹51.25L** | **₹43.56L** |

**Downside:** the warm-channel sign rate falls to 40% (outbound unchanged) and collection falls to 60%. That gives 24 deals and ₹23.7L signed, so **₹14.2L** cash.

### Why these assumptions

| Assumption | Value | Evidence and reasoning |
|---|---|---|
| Average deal | ₹1.0L base | Equals the 2025 average confirmed cash deal (₹20.0L ÷ 20). Intros are priced slightly higher (decision-maker access); syndicate tickets are lower (shared). |
| Warm channels, conversation rate | 68–75% | 2025: 44 of 44 warm-sourced brands reached a conversation. Cut hard because the pool is 3–5x larger and less pre-filtered. |
| Warm channels, proposal to signed | 55–60% | 2025: 24 of 25 proposals won. A rate that high on n=25 synthetic records will not survive scale, so it is roughly halved. |
| Cold outbound, conversation and proposal rates | 24%, 60% | 2025 cold: 35 of 148 brands conversed (24%); 21 of 35 reached proposal (60%). |
| Cold outbound, proposal to signed | 12% | 2025: 0 of 21. Assumes better targeting; this is the most speculative rate, which is why the bet is framed as a test with a stop rule. |
| Collection | 75% base, 85% stretch | No receipt data exists. 75% assumes 50% at signing and the balance by T−7, with some late or partial payers. The stretch assumes upfront terms. |
| Capacity | 75 proposals in 10 weeks | 7–8 a week across 1 PM and 3 associates; the 2025 team produced 46. |

All plan inputs can be edited live on the **2026 plan** page. Totals, the priority ranking and the AI analyst all recompute from the same model.

## 5. Prioritisation framework

**Priority score = base cash (₹ lakh) × confidence (0–1) ÷ effort (team-weeks).** Confidence and effort are stated judgement calls.

| Rank | Bet | Base cash | Confidence | Effort | Score | Budget |
|---|---|---|---|---|---|---|
| 1 | Alumni & partner introductions | ₹9.08L | 0.7 | 4 | 1.59 | ₹20K |
| 2 | Creator-led sponsor referrals | ₹6.00L | 0.6 | 4 | 0.90 | ₹30K |
| 3 | Sponsor-intent microsite | ₹4.99L | 0.5 | 5 | 0.50 | ₹45K |
| 4 | AI-scored targeted outbound | ₹2.25L | 0.3 | 4 | 0.17 | ₹30K |
| 5 | Category sponsor syndicates | ₹1.69L | 0.4 | 5 | 0.14 | ₹25K |
| | **Total** | **₹24.0L** | | | | **₹1.5L** |

**Deprioritised or rejected,** with evidence from the 2025 data:

- **Mass cold email:** 91 brands, 223 attempts, 0 deals, 7 opt-outs.
- **LinkedIn volume:** 37 brands, 0 kept deals.
- **Reviving dead conversations:** 20 brands, 0 deals.
- **Paid ads aimed at brands:** no evidence for them in the data.
- **Bespoke activations beyond team capacity:** they slow the path to cash.

**Overlap rule:** one shared brand list with one owner per brand, and one primary source per deal, so channel contributions never double count.

## 6. Experiments and thresholds

The thresholds live on slide 3. The app's verdict engine applies the historical-data versions of them:

- **Scale** when brand-to-deal conversion is at least 25% with 3 or more confirmed.
- **Stop or rework** when 5 or more opportunities have produced 0 confirmed.
- **Stop** outbound when positive replies are under 3% after 100 sends.
- **Too early** under 10 brands touched and 3 opportunities.

The cash guardrail: at least 60% of signed value must be received by T−14. Between 40% and 60% triggers escalation. Below 40%, the team freezes new custom deals and works only on collections.

**Payment-terms experiment.** Comparable sponsors get either 50/50 terms or 100% upfront plus one extra approved digital placement. The primary metric is the share of signed value received by T−14; guardrails are days to pay and net value per deal.

## 7. The product

### What it does, mapped to the brief

| Brief requirement | SponsorOS |
|---|---|
| **Measure performance** | **Overview:** the cash ledger (confirmed, cash share, invoiced, received, forecast), KPIs against the dated source targets, the full funnel to cash received, value and open pipeline by campaign, and the weekly trend. Every view honours the **Data as of** selector (latest, festival eve, end of history, or any date). |
| **Diagnose** | **Campaigns:** per-campaign funnel, win rate after proposal, forecast, a scale / change / stop / too-early verdict with its reason, and a "where each campaign leaks" table comparing every stage with the all-campaign rate. **What the data says:** deterministic insights, each with its evidence. |
| **Support decisions** | Verdicts, the cash forecast (weighting open pipeline by each campaign's own win rate), the editable 2026 plan with priority scores, and tracking of each bet against plan. |
| **Manage execution** | **Campaigns:** create; edit status, owner, budget, spend, targets and notes. **Pipeline:** create opportunities (new brands too); update stage and value, which appends a new history version; update brand qualification. **Collections:** invoices, receipts and refunds with validation. **Tasks:** a kanban board with owner, due date, priority, links, edit, complete and delete. **Data:** log interactions. Every change updates all analytics immediately and persists across reloads. |
| **AI analyst** | Covered in the next section. |

### Architecture

```
data/Sponsor_Dataset.xlsx --build_data.py--> data/source.json (untouched, duplicates kept)
                                   |
src/engine.js   deterministic analytics: as-of snapshots, dedup, funnel, campaigns, forecast, plan model
src/ui.js       views, forms, persistence (localStorage layer on top of the source)
src/ai.js       analyst: 16 tools that call engine.js, provider adapters, task-confirmation flow
                                   |
scripts/build_app.py --> index.html (single self-contained file)
api/chat.js     optional Vercel proxy so Gemini (Google AI Studio key) works without exposing a key
api/state.js    optional Vercel proxy that persists the changes layer in Supabase (supabase/schema.sql)
```

The source data is never mutated. User changes are an append-only layer: new history versions, payments, tasks and so on, stored in `localStorage` under `sponsoros.v1`. When the app is deployed with Supabase configured (section 8), the same layer is also saved to a Supabase table through `/api/state`, so it survives a browser change; the sidebar chip shows *Synced to Supabase* or *Saved in this browser*. **Data → Reset to original dataset** restores the exact RISA data for testing. **Copy changes as JSON** and **Import changes** move a test state between browsers.

### Embedded AI growth analyst

**Grounding.** The model receives no data dump. It must call tools, and each tool calls the same engine that draws the dashboard, so the chat and the charts cannot disagree. The tools are:

| Group | Tools |
|---|---|
| Performance | `get_overview`, `get_funnel`, `get_campaign_performance`, `get_bottlenecks`, `get_weekly_trend` |
| Records | `list_opportunities` (filters and group-by), `get_opportunity_history`, `get_brand`, `query_interactions` (group by event, outcome, campaign, owner, week, month, industry or channel) |
| Cash, targets and plan | `get_collections`, `get_targets`, `get_plan_model` |
| Execution | `list_tasks`, `propose_task` |
| Honesty and arithmetic | `get_data_coverage`, `calculate` (exact arithmetic) |

**Guardrails in the system prompt:**

- Every number must come from a tool.
- Named dates are passed as `as_of`.
- Signed is never treated as cash.
- Evidence, interpretation and assumption are kept separate.
- When data is missing, the analyst says so and names the data that would answer the question.
- Recommendations are made concrete and offered through `propose_task`.

**Insight to action.** `propose_task` creates nothing on its own. It renders a card in the chat with **Confirm and create**, **Edit first** and **Dismiss**. Only confirmation writes the task, which is tagged "AI suggested" on the task board and persists after a refresh.

**Providers,** picked automatically in this order:

1. **Claude**, when the app is opened at the claude.ai link (uses the artifact runtime's `sample` capability).
2. **Gemini via `/api/chat`**, when deployed to Vercel with `GEMINI_API_KEY` set.
3. **Gemini with a key** pasted in Settings. The key is stored only in that browser and sent only to Google.
4. **Offline analyst.** A deterministic router over the same tools that answers the common question types (counts as of a date, campaigns, bottlenecks, a brand, cash, tasks, plan, data gaps, drafting tasks) and says plainly when a question needs an LLM.

The chat footer shows which tools were checked, the as-of date and the mode, for every answer.

### Demo workflow (about 3 minutes)

1. **Overview** shows ₹0 cash collected against ₹20.0L of confirmed cash value. Switch **Data as of** to *Festival eve* and back.
2. Ask the analyst: *"Which channel should we double down on, and why?"* It returns evidence plus the small-sample caveat.
3. Follow up: *"And how much cash did those channels actually collect?"* It answers that the data has no receipts.
4. Go to **Pipeline**, open a negotiating opportunity, set it to *Confirmed*. The overview, funnel, campaign verdicts and forecast all update.
5. Ask: *"Why did the forecast change?"* The analyst re-queries and explains the new confirmed cash.
6. Ask: *"What should we do to protect cash this week?"* It proposes "Invoice all confirmed cash deals". Click **Edit first**, set the owner, confirm.
7. Go to **Tasks** and see the AI-suggested task. Move it to In progress, refresh the page, and it is still there.
8. In **Collections**, record a receipt and watch the cash ledger move. Ask *"How much cash have we collected?"*; the answer now reflects the receipt.

### Tests run before submission

| Test | How | Result |
|---|---|---|
| Historical correctness | Confirmed partnerships as of 26 Feb, 1 Mar and 11 Apr 2025 | 8, 10 and 24. The Cobalt confirmation appears on 26 Feb and 1 Mar and is gone after its 20 Mar withdrawal. |
| Target versioning | Target in effect on 1 Mar vs 11 Apr | Launch plan (40 / 20), then revised plan (55 / 28) |
| Deduplication | Re-log interaction SI00634 with an identical payload | Raw rows 953 → 954, kept rows stay 950, funnel unchanged |
| Dynamic recalculation | Move a negotiating opportunity to confirmed | Latest confirmed cash ₹20.0L → ₹20.9L; the festival-eve snapshot is unchanged |
| Missing evidence | "How much cash did we collect last year?" | Says the source has no invoice or receipt data, and reports confirmed value separately |
| Out-of-scope question | "What is the ROI of creator referrals?" | Says ROI and attendance are not in the data, and offers the closest supported view |
| Action persistence | Propose, confirm, edit and complete a task, record a receipt, reload | Task and payment persist; analytics reflect both |
| Validation | Receipt larger than confirmed value, or on an unconfirmed deal | Blocked with a clear message |
| Independent check | `python3 scripts/verify_metrics.py` | Matches every headline number |

## 8. Setup

**Just use it.** Open the live link, or double-click `index.html`. That gives you the offline analyst; add a Gemini key in **Analyst → Settings** for the full LLM analyst.

**Deploy to Vercel with Gemini and Supabase (recommended for reviewers):**

1. Supabase: create a project, run `supabase/schema.sql` in the SQL editor, copy the project URL and the `service_role` key.
2. Google AI Studio: create a Gemini API key.
3. Vercel: import this folder (or `vercel` from the CLI) and add the variables from `.env.example`.


```bash
npm i -g vercel            # once
vercel                     # from this folder; index.html and api/chat.js deploy as-is
vercel env add GEMINI_API_KEY   # key from Google AI Studio (free tier is fine)
vercel env add SUPABASE_URL
vercel env add SUPABASE_SERVICE_KEY
vercel --prod
```

Optional: set `GEMINI_MODEL` (default `gemini-3.8-flash`) and `GEMINI_FALLBACK_MODELS` (default `gemini-3.7-flash,gemini-3.5-flash-lite`). When Gemini answers "high demand" (HTTP 429/503), the proxy retries the same model twice with backoff, then tries each fallback model; within one multi-step answer it stays on the model that answered first. A retired model is skipped immediately; a bad key or bad request fails fast. The proxy asks for `thinkingLevel: low` (override with `GEMINI_THINKING_LEVEL`), because the analyst only reads tool results and Gemini 3 otherwise defaults to slow, high-effort thinking. Each call is capped at 12 s and the whole request at 26 s, under the 30 s function limit in `vercel.json`, so a slow model moves on to the next one instead of timing out. The chat footer shows which model answered.

**Rebuild after editing `src/`:**

```bash
python3 scripts/build_data.py   # only if the dataset changes
python3 scripts/build_app.py    # writes index.html
python3 scripts/verify_metrics.py
```

## 9. Tools used, plans, and what was reused, modified and verified

The status column separates what is built and tested in this repo from what depends on an external account.

| Tool | Role in this project | Plan | Status in this repo |
|---|---|---|---|
| **VS Code** | Editing, version control, tasks (`.vscode/tasks.json`: build app, verify metrics, build slides) | Free | Config included |
| **Google AI Studio** (Gemini `gemini-3.8-flash`) | Embedded analyst LLM with function calling, via `api/chat.js` or a key pasted in Settings | Free tier | Implemented; needs a `GEMINI_API_KEY` |
| **Supabase** | Persistent workspace storage (table in `supabase/schema.sql`), through `api/state.js` so keys stay server-side | Free | Implemented and tested against a mocked API; **not yet tested against a live project** |
| **Vercel** | Hosting the single-page app and the two serverless functions (`vercel.json`) | Hobby (free) | Config included; you run the deploy |
| **Lovable** | Not used for this build: the app is hand-built plain HTML/JS because the engine and analyst needed exact control over the funnel maths. If you want a Lovable version, point it at `src/engine.js` and the metrics tables in section 3. | n/a | Not used |
| Claude (Anthropic) | Analysis, code and slide design help; also an analyst provider when opened as a claude.ai artifact | your plan | Describe your own use accurately |
| Python 3, pandas, openpyxl | Dataset export and the independent check `scripts/verify_metrics.py` | Open source | Used |
| Playwright + Chromium | Rendering the slide PDF; end-to-end browser checks | Open source | Used |
| Inter (SIL OFL) | Typeface for the deck; static TrueType files bundled in `slides/fonts/` so the PDF text layer stays searchable | Open source | Used |

**Reused:** standard browser APIs, the RISA dataset, Inter, Playwright. No templates or third-party app code were copied.
**Modified:** nothing in the dataset; `data/source.json` is a lossless export, duplicates kept on purpose.
**Verified:** headline metrics reproduced by pandas (`python3 scripts/verify_metrics.py`); every model number on the slides recomputed from the tables in section 4 (downside: 24 deals, ₹23.7L signed, ₹14.2L cash); slide PDF checked for text overflow on every build, and its text layer checked so every number and the app link can be copied, searched and clicked; Supabase sync checked in a browser with a mocked `/api/state` (load on open, save on change, graceful failure chip).

**Colours:** the only RISA brand asset available is the black-on-white wordmark in the assignment PDF, so the deck and app use near-black, warm off-white and white. Green is used only for cash (the north-star metric); amber and red only for change and stop. Swap the CSS variables at the top of `slides/slides.html` and `src/shell.html` if you have the official palette.

## 10. Known limitations

- **Synthetic, small data.** The 100% and 0% channel results come from 7–21 records each. Every channel conclusion is observational and the plan treats it as a hypothesis to test.
- **No cash data in the source.** Collected cash starts at ₹0 and is measured only through the in-app ledger. The forecast's collection rate is an assumption.
- **Spend and budgets** are not in the source. 2026 budgets are plan assumptions; 2025 spend can be entered per campaign but is labelled as user input.
- **Persistence** is `localStorage` per browser by default. With Supabase configured it is one shared workspace row with no user login, so everyone with the link sees the same state. Real accounts (Supabase Auth plus row-level policies) and one table per entity are the production step.
- **The in-app forecast** uses each campaign's historical confirmed-after-proposal rate, so new campaigns borrow the overall rate until they have 3 proposals.
- **The offline analyst** covers common question types only; open-ended analysis needs Claude or Gemini.
- **Times** are entered and shown in IST; in-app edits are stamped with the current IST time, so view them with *Latest*.
- **The claude.ai link** is private until shared. If Claude access is unavailable to a viewer, the app falls back to the offline analyst.
