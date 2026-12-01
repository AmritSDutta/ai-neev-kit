# Requirements: Minimal GitHub Actions CI

## Introduction

The repository has no CI. Today the build, the static checks, and the tests run only on a contributor's machine, so a broken `main` or a pull request that fails to build can be merged unnoticed. One recent example: two tests in `tests/scripts.test.mjs` failed for several merges because nobody ran the full suite where `esbuild` was installed.

This adds one small GitHub Actions workflow that runs the same commands the README already lists: install, build, check, test. It does not publish, deploy, or release anything.

## Requirements

### 1. When it runs
1.1 WHEN a pull request is opened or updated against `main` THEN the workflow SHALL run.
1.2 WHEN a commit is pushed to `main` THEN the workflow SHALL run.
1.3 The workflow SHALL also be startable by hand (`workflow_dispatch`).
1.4 WHEN a newer run starts for the same branch or pull request THEN the older, still-running one SHALL be cancelled.

### 2. What it runs
2.1 The workflow SHALL run these commands, in this order, in one job: `npm ci`, `npm run build`, `npm run check`, `npm test`.
2.2 `npm run build` SHALL run before `npm test`, because the E2E-6 test and `scripts.test.mjs` need the `dist/` folders and `esbuild`.
2.3 The first failing step SHALL fail the job, and the pull request SHALL show a failed check.
2.4 The workflow SHALL use `npm ci`, not `npm install`, so a `package-lock.json` that does not match `package.json` fails the run.

### 3. Environment
3.1 The job SHALL run on `ubuntu-latest` with Node.js 22. The README says Node 21 or later, and development used Node 22.
3.2 Installed packages SHALL be cached by `actions/setup-node` using the npm cache.
3.3 The job SHALL stop after 10 minutes.

### 4. Safety
4.1 The workflow's `GITHUB_TOKEN` SHALL have read-only access to repository contents (`permissions: contents: read`), and nothing else.
4.2 The workflow SHALL use no secrets, no API keys, and no network calls other than the npm registry and GitHub's own actions. The tests are already hermetic (no live keys), and the workflow SHALL NOT change that.
4.3 The workflow SHALL NOT use the `pull_request_target` trigger, so code from a fork never runs with write access or secrets.
4.4 Third-party actions SHALL be limited to the official `actions/checkout` and `actions/setup-node`. Each SHALL be pinned to a major version that is current when the workflow is written, and the version SHALL be checked against the action's releases page, not assumed.
4.5 `actions/checkout` SHALL use `persist-credentials: false`, since the job never pushes.

### 5. Out of scope
5.1 No publishing, releases, or deployments. `npm run package` is not run.
5.2 No matrix of operating systems or Node versions, no linter, no coverage, no scheduled runs. These can be added later.
5.3 No change to extension code, tests, or `package.json` scripts.

### 6. Documentation
6.1 `README.md` and `docs/build-and-test.mdx` SHALL say that CI runs build, check, and test on every pull request and on pushes to `main`, and SHALL name the workflow file.
6.2 `docs/DECISIONS.md` SHALL record the choices: single job, Node 22 only, Ubuntu only, and why `build` precedes `test`.
