# CampusHub Security Scan Results

**Scanned:** 2026-12-01 04:18 UTC on working tree based on commit `d514310` · Node v24.21.0 · npm 11.19.1 · ESLint 10.11.0 · eslint-plugin-security 4.2.1

**Result: clean. Zero high-severity and zero critical vulnerabilities** in dependencies and source files. Findings and fixes are described in [security-audit.md](security-audit.md).

## 1. Summary

| Scan                                                           | Critical | High | Moderate | Low | Total |
| -------------------------------------------------------------- | -------- | ---- | -------- | --- | ----- |
| Backend dependencies, all (`npm audit`)                        | 0        | 0    | 20       | 0   | 20    |
| Backend dependencies, production only (`npm audit --omit=dev`) | 0        | 0    | 0        | 0   | 0     |
| Client dependencies (`client/`, `npm audit`)                   | 0        | 0    | 0        | 0   | 0     |

| Static scan                                           | Errors | Warnings | In application code                                   |
| ----------------------------------------------------- | ------ | -------- | ----------------------------------------------------- |
| ESLint with `eslint-plugin-security` (`npm run lint`) | 0      | 16       | 0 (all 16 are triaged false positives, see section 3) |

**Gate:** `npm audit --audit-level=high` exits with code 0, the CI-friendly check that no high or critical advisory exists (see section 2).

**The 20 moderate advisories** are all in `glob` and `minimatch`, pulled in by two dev-only tools, Jest and ESLint. They do not ship to production (the production-only audit is clean). `npm audit fix --dry-run` resolves none of them, and `npm audit fix --force` would downgrade Jest across a major version (to 30.4.2), so they are accepted for now and should be re-checked when Jest and ESLint release updated dependencies.

**Before remediation** the backend had 2 high-severity advisories in production dependencies: body-parser 2.3.0 (GHSA-27r3-jxmh-p828) and mongoose 9.10.1 (GHSA-8332-j7wj-wjw4 and three related advisories). Both were fixed by upgrading to body-parser 2.4.0 and mongoose 9.13.1.

## 2. Dependency audit logs

### Gate: fail on high or critical

Command (in `repository root`): `npm audit --audit-level=high`. Exit code: **0**.

```text
# npm audit report

glob  9.0.0 - 14.0.5
Severity: moderate
Glob: AbortSignal cancellation bypass allows post-timeout filesystem traversal - https://github.com/advisories/GHSA-3g3m-2fjr-6pw4
Glob : `ignore` patterns lack the braceExpandMax limit applied to `pattern` - https://github.com/advisories/GHSA-qxr8-q827-836c
Depends on vulnerable versions of minimatch
fix available via `npm audit fix --force`
Will install jest@30.4.2, which is a breaking change
node_modules/glob
node_modules/test-exclude/node_modules/glob
  @jest/reporters  >=30.5.0
  Depends on vulnerable versions of @jest/transform
  Depends on vulnerable versions of glob
  node_modules/@jest/reporters
    @jest/core  >=30.5.0
    Depends on vulnerable versions of @jest/reporters
    Depends on vulnerable versions of @jest/transform
    Depends on vulnerable versions of jest-config
    Depends on vulnerable versions of jest-resolve-dependencies
    Depends on vulnerable versions of jest-runner
    Depends on vulnerable versions of jest-runtime
    Depends on vulnerable versions of jest-snapshot
    node_modules/@jest/core
      jest  >=30.5.0
      Depends on vulnerable versions of @jest/core
      Depends on vulnerable versions of jest-cli
      node_modules/jest
      jest-cli  >=30.5.0
      Depends on vulnerable versions of @jest/core
      Depends on vulnerable versions of jest-config
      node_modules/jest-cli
  jest-config  >=30.5.0
  Depends on vulnerable versions of babel-jest
  Depends on vulnerable versions of glob
  Depends on vulnerable versions of jest-circus
  Depends on vulnerable versions of jest-runner
  node_modules/jest-config
  jest-runtime  >=30.5.0
  Depends on vulnerable versions of @jest/globals
  Depends on vulnerable versions of @jest/transform
  Depends on vulnerable versions of glob
  Depends on vulnerable versions of jest-snapshot
  node_modules/jest-runtime
    jest-circus  >=30.5.0
    Depends on vulnerable versions of @jest/expect
    Depends on vulnerable versions of jest-runtime
    Depends on vulnerable versions of jest-snapshot
    node_modules/jest-circus
    jest-runner  >=30.5.0
    Depends on vulnerable versions of @jest/transform
    Depends on vulnerable versions of jest-runtime
    node_modules/jest-runner
  test-exclude  >=7.0.0
  Depends on vulnerable versions of glob
  Depends on vulnerable versions of minimatch
  node_modules/test-exclude
    babel-plugin-istanbul  >=8.0.0
    Depends on vulnerable versions of test-exclude
    node_modules/babel-plugin-istanbul
      @jest/transform  >=30.5.0
      Depends on vulnerable versions of babel-plugin-istanbul
      node_modules/@jest/transform
        babel-jest  >=30.5.0
        Depends on vulnerable versions of @jest/transform
        Depends on vulnerable versions of babel-plugin-istanbul
        node_modules/babel-jest
        jest-snapshot  >=30.5.0
        Depends on vulnerable versions of @jest/transform
        node_modules/jest-snapshot
          @jest/expect  >=30.5.0
          Depends on vulnerable versions of jest-snapshot
          node_modules/@jest/expect
            @jest/globals  >=30.5.0
            Depends on vulnerable versions of @jest/expect
            node_modules/@jest/globals
          jest-resolve-dependencies  >=30.5.0
          Depends on vulnerable versions of jest-snapshot
          node_modules/jest-resolve-dependencies

minimatch  7.0.0 - 11.0.0
Severity: moderate
minimatch has potential denial of service via globparts amplification - https://github.com/advisories/GHSA-g3hv-75wg-m249
fix available via `npm audit fix --force`
Will install jest@30.4.2, which is a breaking change
node_modules/minimatch
node_modules/test-exclude/node_modules/glob/node_modules/minimatch
  @eslint/config-array  0.23.0 - 0.23.5
  Depends on vulnerable versions of minimatch
  node_modules/@eslint/config-array
  eslint  10.0.0-alpha.0 - 10.14.0
  Depends on vulnerable versions of minimatch
  node_modules/eslint

20 moderate severity vulnerabilities

To address issues that do not require attention, run:
  npm audit fix

To address all issues (including breaking changes), run:
  npm audit fix --force
```

### Backend, production dependencies only

Command (in `repository root`): `npm audit --omit=dev`. Exit code: **0**.

```text
found 0 vulnerabilities
```

### Client dependencies

Command (in `client/`): `npm audit`. Exit code: **0**.

```text
found 0 vulnerabilities
```

### Backend, all dependencies (full report)

Command (in `repository root`): `npm audit`. Exit code: **1**.

```text
# npm audit report

glob  9.0.0 - 14.0.5
Severity: moderate
Glob: AbortSignal cancellation bypass allows post-timeout filesystem traversal - https://github.com/advisories/GHSA-3g3m-2fjr-6pw4
Glob : `ignore` patterns lack the braceExpandMax limit applied to `pattern` - https://github.com/advisories/GHSA-qxr8-q827-836c
Depends on vulnerable versions of minimatch
fix available via `npm audit fix --force`
Will install jest@30.4.2, which is a breaking change
node_modules/glob
node_modules/test-exclude/node_modules/glob
  @jest/reporters  >=30.5.0
  Depends on vulnerable versions of @jest/transform
  Depends on vulnerable versions of glob
  node_modules/@jest/reporters
    @jest/core  >=30.5.0
    Depends on vulnerable versions of @jest/reporters
    Depends on vulnerable versions of @jest/transform
    Depends on vulnerable versions of jest-config
    Depends on vulnerable versions of jest-resolve-dependencies
    Depends on vulnerable versions of jest-runner
    Depends on vulnerable versions of jest-runtime
    Depends on vulnerable versions of jest-snapshot
    node_modules/@jest/core
      jest  >=30.5.0
      Depends on vulnerable versions of @jest/core
      Depends on vulnerable versions of jest-cli
      node_modules/jest
      jest-cli  >=30.5.0
      Depends on vulnerable versions of @jest/core
      Depends on vulnerable versions of jest-config
      node_modules/jest-cli
  jest-config  >=30.5.0
  Depends on vulnerable versions of babel-jest
  Depends on vulnerable versions of glob
  Depends on vulnerable versions of jest-circus
  Depends on vulnerable versions of jest-runner
  node_modules/jest-config
  jest-runtime  >=30.5.0
  Depends on vulnerable versions of @jest/globals
  Depends on vulnerable versions of @jest/transform
  Depends on vulnerable versions of glob
  Depends on vulnerable versions of jest-snapshot
  node_modules/jest-runtime
    jest-circus  >=30.5.0
    Depends on vulnerable versions of @jest/expect
    Depends on vulnerable versions of jest-runtime
    Depends on vulnerable versions of jest-snapshot
    node_modules/jest-circus
    jest-runner  >=30.5.0
    Depends on vulnerable versions of @jest/transform
    Depends on vulnerable versions of jest-runtime
    node_modules/jest-runner
  test-exclude  >=7.0.0
  Depends on vulnerable versions of glob
  Depends on vulnerable versions of minimatch
  node_modules/test-exclude
    babel-plugin-istanbul  >=8.0.0
    Depends on vulnerable versions of test-exclude
    node_modules/babel-plugin-istanbul
      @jest/transform  >=30.5.0
      Depends on vulnerable versions of babel-plugin-istanbul
      node_modules/@jest/transform
        babel-jest  >=30.5.0
        Depends on vulnerable versions of @jest/transform
        Depends on vulnerable versions of babel-plugin-istanbul
        node_modules/babel-jest
        jest-snapshot  >=30.5.0
        Depends on vulnerable versions of @jest/transform
        node_modules/jest-snapshot
          @jest/expect  >=30.5.0
          Depends on vulnerable versions of jest-snapshot
          node_modules/@jest/expect
            @jest/globals  >=30.5.0
            Depends on vulnerable versions of @jest/expect
            node_modules/@jest/globals
          jest-resolve-dependencies  >=30.5.0
          Depends on vulnerable versions of jest-snapshot
          node_modules/jest-resolve-dependencies

minimatch  7.0.0 - 11.0.0
Severity: moderate
minimatch has potential denial of service via globparts amplification - https://github.com/advisories/GHSA-g3hv-75wg-m249
fix available via `npm audit fix --force`
Will install jest@30.4.2, which is a breaking change
node_modules/minimatch
node_modules/test-exclude/node_modules/glob/node_modules/minimatch
  @eslint/config-array  0.23.0 - 0.23.5
  Depends on vulnerable versions of minimatch
  node_modules/@eslint/config-array
  eslint  10.0.0-alpha.0 - 10.14.0
  Depends on vulnerable versions of minimatch
  node_modules/eslint

20 moderate severity vulnerabilities

To address issues that do not require attention, run:
  npm audit fix

To address all issues (including breaking changes), run:
  npm audit fix --force
```

## 3. ESLint security scan

`eslint.config.mjs` enables `eslint-plugin-security`'s recommended rules (all 15 at "warn") together with typescript-eslint's type-aware rules. The client is linted by its own tool (oxlint); the same security rules were also run once over its 11 source files, with no findings.

### Triage of the 16 warnings

No warning is in application code (middleware, services, controllers, routes, models, utilities or app setup). None is suppressed with a disable comment, because CLAUDE.md forbids hiding lint findings.

| Location                                                  | Rule                             | Verdict        | Why it isn't exploitable                                                                                                                                                                                        |
| --------------------------------------------------------- | -------------------------------- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scripts/auto-heal.mts:39`                                | `detect-non-literal-regexp`      | False positive | The pattern is a constant (an ANSI colour-code matcher). It's built from `String.fromCharCode(27)` only to avoid a control character in a regex literal, and contains no input.                                 |
| `scripts/auto-heal.mts:65, 80, 93`                        | `detect-non-literal-fs-filename` | False positive | Paths found in the Jest log and in import specifiers are kept only if they are normalized and inside `src/` (`isInsideSrc`), so `src/../…` and absolute paths are rejected before any file is read.             |
| `scripts/auto-heal.mts:193`                               | `detect-non-literal-fs-filename` | False positive | Writes only paths in the set of application files that were sent to the AI agent; test files and any other path are rejected first.                                                                             |
| `scripts/auto-heal.mts:210, 234, 246, 261, 262, 263, 270` | `detect-non-literal-fs-filename` | False positive | Paths come from environment variables set by the CI workflow itself (`GITHUB_OUTPUT`, `AUTO_HEAL_SUMMARY`, `AUTO_HEAL_LOG`, `AUTO_HEAL_DIR`, `AUTO_HEAL_RESPONSE`), not from users. The script runs only in CI. |
| `scripts/auto-heal.mts:200`                               | `detect-object-injection`        | False positive | `process.env[name]` is read only with variable names hard-coded at the call sites.                                                                                                                              |
| `src/config/__tests__/config.test.ts:13, 15, 17`          | `detect-object-injection`        | False positive | Test code; `name` is typed as one of three fixed environment-variable names.                                                                                                                                    |

### Full ESLint output

Command (in `repository root`): `npx eslint . --no-color`. Exit code: **0**.

```text

D:\data\luluData\NEU\Course\5500_FoundationSE\Labs\campushub-backend\scripts\auto-heal.mts
   39:22  warning  Found non-literal argument to RegExp Constructor                                  security/detect-non-literal-regexp
   65:10  warning  Found readFileSync from package "node:fs" with non literal argument at index 0    security/detect-non-literal-fs-filename
   80:36  warning  Found existsSync from package "node:fs" with non literal argument at index 0      security/detect-non-literal-fs-filename
   93:48  warning  Found existsSync from package "node:fs" with non literal argument at index 0      security/detect-non-literal-fs-filename
  193:5   warning  Found writeFileSync from package "node:fs" with non literal argument at index 0   security/detect-non-literal-fs-filename
  200:17  warning  Variable Assigned to Object Injection Sink                                        security/detect-object-injection
  210:5   warning  Found appendFileSync from package "node:fs" with non literal argument at index 0  security/detect-non-literal-fs-filename
  234:5   warning  Found writeFileSync from package "node:fs" with non literal argument at index 0   security/detect-non-literal-fs-filename
  246:28  warning  Found readFileSync from package "node:fs" with non literal argument at index 0    security/detect-non-literal-fs-filename
  261:3   warning  Found mkdirSync from package "node:fs" with non literal argument at index 0       security/detect-non-literal-fs-filename
  262:3   warning  Found writeFileSync from package "node:fs" with non literal argument at index 0   security/detect-non-literal-fs-filename
  263:3   warning  Found writeFileSync from package "node:fs" with non literal argument at index 0   security/detect-non-literal-fs-filename
  270:17  warning  Found readFileSync from package "node:fs" with non literal argument at index 0    security/detect-non-literal-fs-filename

D:\data\luluData\NEU\Course\5500_FoundationSE\Labs\campushub-backend\src\config\__tests__\config.test.ts
  13:17  warning  Variable Assigned to Object Injection Sink  security/detect-object-injection
  15:12  warning  Generic Object Injection Sink               security/detect-object-injection
  17:5   warning  Generic Object Injection Sink               security/detect-object-injection

✖ 16 problems (0 errors, 16 warnings)

```

## 4. How to reproduce

```bash
npm audit --audit-level=high
npm audit --omit=dev
npm audit
npm run lint
cd client && npm audit
```
