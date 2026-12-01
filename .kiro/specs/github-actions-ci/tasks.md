# Implementation Plan

- [x] 1. Check the current major versions of `actions/checkout` and `actions/setup-node` on their releases pages. _Requirements: 4.4_
- [x] 2. Write `.github/workflows/ci.yml` as in the design: triggers, read-only permissions, concurrency, one job with `npm ci`, `npm run build`, `npm run check`, `npm test`. _Requirements: 1, 2, 3, 4_
  - Validate the YAML locally (parse it and check the keys), since the workflow cannot run here.
- [x] 3. Docs: one sentence in `README.md`, a "Continuous integration" section in `docs/build-and-test.mdx`, and a `docs/DECISIONS.md` entry. _Requirements: 6_
- [~] 4. Open a pull request (done; waiting for its run). Its own CI run is the first real run; confirm all four steps are green on GitHub. _Requirements: 2.3_
- [ ] 5. (Repository setting, by the owner) In Settings, Branches, require the **Build, check, test** check before merging into `main`. _Requirement: 2.3_
