# CampusHub Prompt Trajectory Report

An audit of how AI coding agents were steered to build CampusHub across Labs 1–11: how the context rules changed, how well the prompts for two major features worked, and what that means for the role of the developer.

**Evidence used:** the git history of the rule files (`AGENTS.md` and `CLAUDE.md`), the commit timeline, [lab4-steering-log.md](lab4-steering-log.md), [security-audit.md](security-audit.md), [live-e2e-results.md](live-e2e-results.md), CI run logs, and the agent session transcripts for Labs 7–11. Each claim below points to a commit, file or test where one exists.

## Lab timeline

| Lab | Commit(s)                                  | What the agent built                                                              |
| --- | ------------------------------------------ | --------------------------------------------------------------------------------- |
| 1   | `4c73cf4`                                  | Project scaffold, health endpoint, first rules file (`AGENTS.md`)                 |
| 2   | `2f9a8b1`                                  | OpenAPI contract, reservation and resource API; rules file renamed to `CLAUDE.md` |
| 3   | `541a614`                                  | Mongoose models and the overlap (conflict) query                                  |
| 4   | `d522ec5`                                  | Status updates, cancellation, resource filters, first steering log                |
| 5   | `5858680`                                  | React/TypeScript client; frontend rules added to `CLAUDE.md`                      |
| 6   | `6d274ad`                                  | Shared types package, async handler, central error handler, tenant middleware     |
| 7   | `0842a69`                                  | Jest, Supertest and mongodb-memory-server; adversarial unit and integration tests |
| 8   | `9c21f20` … `d9823de`                      | CI workflow and the AI auto-heal job                                              |
| 9   | `d514310`                                  | Playwright, Gherkin scenarios and accessible-locator E2E tests                    |
| 10  | `8dca730`                                  | Security scan and audit: NoSQL injection, IDOR, OWASP fixes                       |
| 11  | `9958fe7`, `d29029f`, `f5067a4`, `a757c4d` | Docker, Compose, Render deployment, CORS, login, seeding and the live E2E test    |

## 1. Context Rules Evolution

### 1.1 Version history

| Version | Lab | Commit    | File        | Size                | Change                                                                                                        |
| ------- | --- | --------- | ----------- | ------------------- | ------------------------------------------------------------------------------------------------------------- |
| v1      | 1   | `4c73cf4` | `AGENTS.md` | 88 lines, 703 words | Written for Codex ("CampusHub Backend — Codex Instructions"). Ten sections.                                   |
| v2      | 2   | `2f9a8b1` | `CLAUDE.md` | 88 lines            | Renamed for Claude Code. Only two lines changed: the title and "Codex working behavior" became "Claude Code". |
| v3      | 5   | `5858680` | `CLAUDE.md` | 98 lines, 952 words | Rewrote the scope paragraph and added a "Frontend guidelines (`client/`)" section. Unchanged since.           |

No `.cursorrules` file was ever used. The project moved from Codex to Claude Code in Lab 2, and the rules carried over almost word for word, which shows that a rules file written as plain, tool-neutral Markdown is portable between agents.

### 1.2 What the initial rules got right

Most of the Lab 1 rules survived unchanged to the end, because each one shut down a failure the agent would otherwise repeat. These were the rules that did the most work:

| Rule (present since Lab 1)                                                              | Failure it prevented or corrected                                                                                                                                                                                                                                                                                                                                   |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "After changing TypeScript … run `format:check`, `typecheck`, `build`"                  | Turned the compiler into an automatic reviewer. In Lab 4 the agent's filter object failed `typecheck` (TS2379) and it corrected itself without the developer stepping in ([lab4-steering-log.md](lab4-steering-log.md)).                                                                                                                                            |
| "Do not suppress compiler or lint errors … Correct the underlying issue"                | Stopped the easiest escape from a failure loop. In Lab 10 the 16 security-lint warnings were triaged one by one in [security-scan-results.md](security-scan-results.md), with no `eslint-disable` comments.                                                                                                                                                         |
| "Never use `any` … use `unknown` and narrow it"                                         | Forced real validation of external input. The sanitize and auth middleware narrow `unknown` request data instead of casting it.                                                                                                                                                                                                                                     |
| Layer rules (`routes -> controllers -> services -> models`)                             | Kept fixes in the right place. The booking lock, the status state machine and ownership checks all landed in the service, so unit tests could reach them without HTTP.                                                                                                                                                                                              |
| "Include [the tenant identifier] in every relevant query"                               | Every query had `tenantId` from the first draft (Lab 3 overlap query). The Lab 10 audit found no cross-tenant read, only weaknesses in how the tenant was _authenticated_.                                                                                                                                                                                          |
| "Do not add a runtime or development dependency unless the user explicitly approves it" | Made the agent ask before adding `jose`, `eslint-plugin-security`, Jest and Playwright. In Lab 10 it offered `jose` versus a hand-written JWT, and custom sanitizing middleware versus a library, as explicit decisions.                                                                                                                                            |
| "If a request conflicts with these rules, point out the conflict and ask"               | Made deviations visible. When the Lab 11 instructions asked for `node:20-alpine` (end of life, while `package.json` requires Node 24) and the deprecated `npm ci --only=production`, the agent used `node:24-alpine` and `--omit=dev` and listed each deviation with its reason. Strictly, the rule says to ask _before_ deviating; the agent explained afterwards. |

### 1.3 The Lab 5 addition and why it was needed

v1 said: _"This repository contains only the Node.js backend service."_ Adding a React client in Lab 5 made that sentence false, and the rest of the file became ambiguous. The backend-only rules (Express and Mongoose only, no `.js` files, the four layers) do not make sense inside `client/`. An agent reading v2 had to either apply them to React code or ignore the file there. v3 fixed this in two ways:

1. **Scope:** the rules about the backend apply to `src/`, not `client/`, and `client/` is a separate application with its own dependencies.
2. **Frontend rules** aimed at the failures agents typically produce in React code:
   - **"Derive those shapes from `docs/openapi.yaml` rather than guessing field names"** targets the most common frontend hallucination, which is inventing response fields. The OpenAPI file became the contract both sides were checked against, and the Lab 11 login endpoint was added to `openapi.yaml` (v1.2.0) before the client used it.
   - **"Do not call APIs inline inside JSX"**, with a single typed API module, kept all HTTP calls in `client/src/api/campushubApi.ts`. In Lab 11 the bearer token could be added to every request in one place.
   - **Explicit prop interfaces, one styling approach, no unapproved client dependencies.**

### 1.4 Rules that moved out of prose and into tooling

After Lab 5 the rules file did not change, but the guardrails kept growing. They were written as configuration that _fails_, instead of sentences the agent might skim:

| Guardrail                                                                                                               | Added in | Failure loop it ended                                                                                                 |
| ----------------------------------------------------------------------------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------- |
| `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess` in `tsconfig.json`                                             | Lab 1    | Optional fields set to `undefined` and unchecked array access (the Lab 4 TS2379 incident).                            |
| `.gitattributes` with `eol=lf`                                                                                          | Lab 7    | `format:check` failing on twelve untouched files on Windows; the cause was CRLF line endings, not formatting.         |
| Jest `coverageThreshold` of 80% on every metric                                                                         | Lab 7    | Tests that only covered the happy path. The suite ended at 98.41% statements and 96.46% branches.                     |
| CI workflow (lint, Jest, Playwright on every push and PR)                                                               | Lab 8    | Changes that passed locally but not on a clean Linux machine, such as the millisecond-precision token-expiry test.    |
| Auto-heal limits (`isInsideSrc`, test files read-only, no heal on `fix/auto-heal-*`, lint/typecheck/test before the PR) | Lab 8    | An AI fixer that edits tests to make them pass, writes outside `src/`, or triggers itself in a loop.                  |
| Playwright `workers: 1`, `reuseExistingServer: false` for the API                                                       | Lab 9    | Flaky tests from parallel workers resetting one shared database, and E2E runs accidentally hitting the real database. |
| `eslint-plugin-security` with type-aware typescript-eslint rules                                                        | Lab 10   | Security mistakes in new code, found at lint time instead of in an audit.                                             |
| Live Playwright config with `trace: 'off'` and no HTML report                                                           | Lab 11   | The live test's password being saved in a trace or report.                                                            |

**Key finding:** prose rules tell the agent _what_ is expected; executable checks tell it _when it is wrong_. Every failure loop the agent ended on its own (TS2379, lint errors, coverage gaps, CI failures) ended because a check failed with a clear message. The loops that needed the developer to step in were the ones no check caught.

### 1.5 Failure loops the rules did not prevent, and proposed v4 additions

These loops from Labs 7–11 show gaps in v3. The proposed rules are recommendations and are **not yet in `CLAUDE.md`**.

| Failure loop                                                                                                                                                                                                                                                                                                                                                                                                         | Proposed rule                                                                                                                                                                                                            |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Lab 7, Jest and the in-memory database.** "Missing required sub-document 'driver'". The agent cycled through guesses (MongoDB binary version, `directConnection`) and then patched a file in `node_modules`, breaking an existing rule. The developer rejected the tool call and changed the model. The real cause was a dynamic `import('os')` that fails inside Jest's VM, fixed with `runtimeAdapters: { os }`. | "When a fix fails twice, stop and report the evidence instead of trying a third guess. If a fix seems to need a change to `node_modules` or a copy of a dependency, stop and ask."                                       |
| **Lab 8, auto-heal job.** The agent built the job on GitHub Models from memory. That service had been retired, and the run returned a non-JSON "OK". The README's `@v1` example and the default `gpt-4.1` model were also out of date.                                                                                                                                                                               | "Before building on an external API, action, model or service, check its current documentation or changelog. Pin versions and note in the code where they were checked."                                                 |
| **Lab 11, live E2E.** After a failed login, Playwright's `error-context.md` page snapshot contained the typed password.                                                                                                                                                                                                                                                                                              | "Never write secrets to logs, test artifacts, traces, screenshots or chat. Clear credential fields after use and disable traces in tests that use real credentials. Treat any leaked secret as exposed and rotate it."   |
| **Lab 11, CI only.** A token-expiry test compared millisecond times with the JWT's whole-second `exp`. It passed locally by timing luck and failed in CI with an expiry of 3,600,063 ms instead of at most 3,600,000.                                                                                                                                                                                                | "Tests must be deterministic: no shared state between parallel workers, and no timing assertions finer than the system's real precision. Re-run a fixed flaky test many times (for example 25) before calling it fixed." |
| **Lab 11, live login 401.** The seed script and the Render service used connection strings that named different databases.                                                                                                                                                                                                                                                                                           | "For environment problems, confirm what each side is actually configured with, using read-only checks, before changing code."                                                                                            |

## 2. Steering Efficiency Analysis

### 2.1 Feature A: Reservation conflict logic (Labs 2–4, hardened in Labs 7 and 10)

**Initial prompts.** Lab 2 asked for an OpenAPI contract and a reservation API, Lab 3 for Mongoose models with code isolation, and Lab 4 for status updates, cancellation and resource filters. All three were feature descriptions ("implement X"); none listed edge cases.

**How effective they were.** For the core logic, very effective. The overlap query was correct on the first try and has not changed since Lab 3 (`541a614`):

```ts
startTime: { $lt: endTime },
endTime: { $gt: startTime },
status: { $ne: 'CANCELLED' },
```

It was tenant-scoped and excluded cancelled bookings from the start, because `CLAUDE.md` required the tenant in every query. But the prompts only described the expected behaviour, so the agent built exactly that and nothing more. Invalid input and concurrent requests were not considered.

**Hallucinations and failure loops.**

| #   | Problem                                                                                                                                                                          | Found by                                                                                  | Corrected by                                                                                                                                                                             |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1  | The agent assumed an optional property could be passed as `undefined` (TS2379 under `exactOptionalPropertyTypes`). A small hallucination about this project's compiler settings. | `npm run typecheck`, required by `CLAUDE.md`                                              | The agent itself: it read the error and built the filter object conditionally. No developer input ([lab4-steering-log.md](lab4-steering-log.md)).                                        |
| A2  | `endTime` before `startTime`, zero-length and unparseable dates were all accepted. This gap lasted from Lab 2 to Lab 7.                                                          | The Lab 7 prompt for adversarial unit tests ("endTime before startTime", "1 ms overlaps") | A failing test exposed the gap. The agent added one negated comparison that also rejects `NaN` dates (`0842a69`) and reported it as a real bug, not a test problem.                      |
| A3  | Race condition: the service checked for a conflict and then inserted. In testing, 3 of 5 simultaneous identical bookings succeeded.                                              | The Lab 10 security-audit prompt (OWASP A04, insecure design)                             | A per-resource booking lock (one atomic `updateOne`, 5-second expiry, 503 with `Retry-After`) plus a test that fires five bookings at once ([security-audit.md](security-audit.md), M2). |
| A4  | Any status could be set, so a cancelled booking could be revived after its slot was rebooked, leaving two active bookings.                                                       | The Lab 10 audit                                                                          | A state machine enforced inside the update filter; CANCELLED is final; 409 `INVALID_STATUS_TRANSITION` (M1).                                                                             |
| A5  | The agent trusted `Types.ObjectId.isValid`, which accepts any 12-character string as an ID.                                                                                      | The Lab 10 audit                                                                          | A strict 24-hex-digit check and a regression test ("rejects a 12-character string that ObjectId.isValid would accept").                                                                  |

**How behaviour was corrected without writing syntax.** The developer did not write a line of the fixes. They steered with three kinds of input:

1. **Rules and checks:** A1 was fixed with no developer input, because the rules file required `typecheck` and forbade suppressing errors.
2. **Changing the question from "build it" to "break it":** A2–A5 were all present in code that passed its own happy-path checks. They came to light only when a prompt asked for adversarial tests or a security audit. Writing the edge cases into the prompt (1 ms overlaps, back-to-back bookings, wrong tenant, simultaneous requests) did more than any amount of review of the generated code.
3. **Decisions, not code:** where a fix had real trade-offs, the agent asked and the developer chose, for example JWT with `jose`, custom sanitizing middleware, and a test-only token route for E2E.

**Result.** The reservation service is covered by more than 35 unit tests (part of 149 Jest tests in 11 suites), with 98.41% statement and 96.46% branch coverage across the backend.

**Efficiency verdict.** The first prompts were efficient for the code they asked for and inefficient for what they left out: four real defects (A2–A5) went unnoticed for several labs (A2 until Lab 7, A3–A5 until the Lab 10 audit). A Lab 2 prompt that listed invariants ("no two active bookings may overlap, even under concurrent requests; reject invalid ranges; status changes follow a state machine") would probably have caught A2–A4 on the first pass.

### 2.2 Feature B: Playwright end-to-end testing (Lab 9, extended in Lab 11)

**Initial prompts.** Three prompts in sequence:

1. Install Playwright and configure `baseURL` and a `webServer` entry for both servers.
2. Write `e2e/scenarios/reservation.feature` as Gherkin user stories.
3. Generate `e2e/reservation.spec.ts` using accessible locators, then run it and fix ARIA and timing problems.

**How effective they were.** The sequence was well designed: the Gherkin file fixed the behaviour (17 scenarios) before any test code existed, and "accessible locators" was a clear constraint. One important detail was left unsaid: which database the E2E backend should use. The agent filled the gap safely by adding `src/test/e2e-server.ts` (an in-memory, seeded MongoDB with a reset endpoint) and `reuseExistingServer: false` for the API, so a test run could never touch the `.env` database.

**Hallucinations and failure loops.**

| #   | Problem                                                                                                                                                                                                                                                                                         | Corrected by                                                                                                                                                                                                                                                                                          |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1  | **Locators found nothing.** The generated spec assumed the UI had accessible names it didn't have: `getByRole('form', { name })` on an unnamed form, a nameless bookings list, and error text that was never announced. The agent wrote tests for the UI it expected, not the one that existed. | The constraint held: instead of falling back to CSS selectors, the agent fixed the components (`aria-labelledby` on the form and resource cards, `role="alert"` on errors, `aria-label="My bookings"` on the list) in `d514310`. The tests improved the app's accessibility, not just the test suite. |
| B2  | **`e2e:server` crashed** because ts-node ignored `src/types/express.d.ts`. The same bug had silently broken `npm run dev`.                                                                                                                                                                      | `"ts-node": { "files": true }` in `tsconfig.json`, with a comment explaining why. A test-setup failure found a real developer-experience bug.                                                                                                                                                         |
| B3  | **Flaky under `--repeat-each`.** Parallel workers reset and seeded the same database while other tests were running.                                                                                                                                                                            | The agent identified shared state as the cause, rather than adding waits or retries, and set `workers: 1` and `fullyParallel: false` with a comment.                                                                                                                                                  |
| B4  | **Lab 11 live test:** after a failed login, `error-context.md` stored a page snapshot containing the typed password.                                                                                                                                                                            | Artifacts deleted, the password field cleared in `finally`, `trace: 'off'` and no HTML report in `playwright.live.config.ts`, and the developer told to rotate the password.                                                                                                                          |
| B5  | **Lab 11 live test:** 401 "Invalid tenant, username or password" with correct credentials.                                                                                                                                                                                                      | Two read-only one-line checks showed the seeded database and the Render database were different. The fix was configuration (one identical connection string), not code. The live test then passed ([live-e2e-results.md](live-e2e-results.md)).                                                       |

**How behaviour was corrected without writing syntax.** In this feature the developer's main input was **evidence**: pasted terminal output ("Executable doesn't exist", "Sign out not visible"), screenshots of the login form and of diagnostic output, and answers about which credentials were used. The agent did the diagnosis and wrote every change. Two developer-side rules kept this safe:

- The agent never typed the production password; the developer ran `npm run seed` and the live test locally.
- Secrets were never pasted into chat. When an Atlas connection string with a password was pasted once, the agent's response was to have it rotated.

**Efficiency verdict.** These prompts were more efficient than Feature A's, for two reasons. The Gherkin step stated the expected behaviour before any test code was written. And the prompt named the likely failure classes ("fix ARIA and timing issues"), so the agent treated them as problems to solve properly rather than to patch over. The remaining loops (B4, B5) came from the live environment, which no local check can see.

### 2.3 Side-by-side comparison

| Aspect                      | Feature A: conflict logic                                    | Feature B: Playwright E2E                                               |
| --------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------- |
| Prompt style                | "Implement X" feature descriptions                           | Staged: setup, then Gherkin behaviour, then constrained test generation |
| First-pass quality          | Core query correct; invalid input and concurrency missed     | Config correct; test code assumed accessible names the UI didn't have   |
| Main way defects were found | Changing the prompt to "break it" (adversarial tests, audit) | Running the tests (failing locators, flakiness, live failures)          |
| Typical correction          | New validation or design in the service layer                | Fixing the product (ARIA, ts-node config) rather than weakening tests   |
| Developer's steering input  | Edge-case lists, audit criteria, design decisions            | Pasted logs and screenshots, credentials kept out of the agent's hands  |
| Defects that lived longest  | A2: Lab 2 to Lab 7; A3–A5: until the Lab 10 audit            | B1–B3 were fixed within Lab 9                                           |

## 3. Agentic SDLC Reflection

At the start of this course I measured progress in lines written. By Lab 11 I had written almost no application syntax myself, yet I was more responsible for the system than ever. The work moved from producing code to defining what correct means and proving that the agent's code met it.

The rules file became my first architectural artifact. Ten sections written in Lab 1 shaped every later change. When the agent fixed its own TS2379 error in Lab 4, no one had reviewed that line of code; a rule I wrote weeks earlier caught it. Architecture now meant designing constraints that keep working when I am not watching.

The harder lesson was that agents build exactly what is described. My early prompts said what the reservation API should do, and the agent delivered it, along with a race condition, a status-revival bug and missing date validation. Those flaws lived for weeks in code that passed every check I requested. They came out only when I changed my question from "build this" to "break this": adversarial tests, an OWASP audit, five simultaneous bookings. Auditing is not a final step; it is a different kind of prompt.

I also learned where the agent should not be trusted. It built a CI job on a retired API from memory, patched a dependency under pressure, and let a password slip into a test artifact. Each time, the fix came from me adding a boundary: verify current documentation, stop after two failed guesses, keep secrets out of artifacts, run the live test myself.

The role that remains is part architect, part auditor: decide the invariants, write them as checks that fail loudly, supply the evidence the agent cannot see, and own the decisions with real trade-offs. The syntax is cheap now. Judgement is the work.
