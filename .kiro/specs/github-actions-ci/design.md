# Design

## One file: `.github/workflows/ci.yml`

```yaml
name: CI

on:
  pull_request:
    branches: [main]
  push:
    branches: [main]
  workflow_dispatch:

permissions:
  contents: read

concurrency:
  group: ci-${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: true

jobs:
  verify:
    name: Build, check, test
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@<current major>
        with:
          persist-credentials: false
      - uses: actions/setup-node@<current major>
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm run build
      - run: npm run check
      - run: npm test
```

`<current major>` is filled in during implementation from each action's releases page (requirement 4.4). The tag is a major version such as `v4`, not a branch name.

## Why these choices
- **One job, four steps.** The steps are the commands the README already documents, so a contributor can reproduce a CI failure locally with the same four commands. Separate jobs would each repeat `npm ci` and the build.
- **Build before test.** `tests/hermetic-e2e.test.mjs` (E2E-6) checks that every `dist/` file named by a manifest exists, and `tests/scripts.test.mjs` imports `esbuild`. Without a build, those tests fail.
- **Check after build.** `scripts/check.mjs` reads the manifests and the files they reference, which are complete only after the build.
- **`npm ci`.** It fails when `package-lock.json` is out of sync with `package.json`. That is the exact problem the `markdown-it` change had until the lockfile was committed.
- **Node 22 only.** The README requires 21 or later because the test glob needs Node 21. Testing the version development uses is enough for a minimal setup. A second version can be added as a matrix later.
- **Ubuntu only.** The project's tests are filesystem and Node only. One test (a symlink test) is skipped on Windows without the right permission; on Ubuntu it runs.
- **`concurrency`.** Pushing again to a pull request cancels the older run.
- **`pull_request`, never `pull_request_target`.** A forked pull request runs with a read-only token and no secrets.

## Failure behavior
If any step exits non-zero, later steps do not run and the check shows as failed on the pull request. No retry.

## Documentation changes
- `README.md`, in "Commands" or just after it: one sentence on CI and the workflow path.
- `docs/build-and-test.mdx`: a short "Continuous integration" section with the four commands and the workflow path.
- `docs/DECISIONS.md`: a section "GitHub Actions CI" recording the choices above.

## Risks
- **First run is the real test.** The workflow cannot be run from the authoring sandbox (no GitHub Actions runner, and the npm registry is blocked). The first pull request that contains it will be its first run.
- **Action versions.** Action majors change over time; the versions must be read from the actions' releases pages when the file is written.
- **Branch protection.** CI only blocks a merge if the repository requires the check in its branch protection settings. That is a repository setting, not a file in the repo, so it is described but not changed.
