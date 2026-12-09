---
id: PL-89
kind: feature
area: platform
needs: []
value: high
status: shipped
plan: component-semantic-versions
---

# Every component ships as a semantic-version release

Owner, 2026-11-02: "Every component, including storefronts that we offer, should move to the same consistent, semantic
versioning approach." Then: "We can't release .153 until this release process per component is implemented properly and tested and validated on every
repo." Scope: "repositories that the builder directly owns." And: "anytime code is pushed it should follow the same release process.
Code doesn't make it out to SC's for the extension until we release it, right? The components should follow the same pattern."

**This blocks beta.153.**

Merging to `main` reaches SCs today for meshes (on develop), the ERP pair, the shell and block libraries, with no version,
notes or hold. It came to light when merging the two ERP repositories.

Plan: `.rptc/plans/component-semantic-versions/overview.md`. It replaces PL-88's branch model, and it stops the updater row described below.

Order matters. The release updater looks up every component instance with a `repoUrl`, and applying its row deletes the
clone and deploys nothing. No App Builder repository gets a first release until that stops and the extension release
carrying the fix is out.

## Shipped so far

- 2026-11-02  fix(updates): one reader of releases, and no release row a component cannot apply (`3590d20e6`)
- 2026-11-02  docs(plans): every owned component ships as a semantic-version release (`ff82bb206`)
- 2026-11-02  feat(updates): a collaborator on early access can try a component's alpha (`f2b5cad78`)
- 2026-11-02  feat(updates): meshes and App Builder components ship by release (`2f63756aa`)
- 2026-11-02  docs(updates): state that components ship by release (`4b82b895f`)
- 2026-11-02  fix(updates): a mesh folder with no git history is cloned again at its release (`351d1cf38`)
- 2026-11-02  refactor(updates): a plain guard in the update check's candidates (`f0a849e6b`)
- 2026-11-02  fix(updates): a Headless update moves the clone, and keeps the SC's edits (`a98695dae`)
- 2026-11-02  fix(eds): a failed patches lookup never hands a storefront an unreleased commit (`453794065`)
- 2026-11-02  feat(eds): a storefront has a version, and a release of fixes alone reaches it (`2278f0328`)
- 2026-11-02  feat(releases): libraries, brand assets and buildright ship by release, with one lookup (`a4ed0e4e2`)
- 2026-11-02  refactor(updates): one early-access rule, and the archive helper is gone (`96cfa68a9`)
- 2026-11-02  fix(mesh): a mesh deploy records the commit it shipped (`12541d4d4`)
- 2026-11-02  fix(updates): removing a component drops its version record, and the live test results (`b51b0bc4e`)
- 2026-11-02  feat(releases): every component is on the beta track until the extension reaches 1.x (`fd1e9225d`)
- 2026-11-02  feat(releases): the release process is a convention, checked across every repository (`fd8289fcc`)
- 2026-11-02  fix(patches): the release watchdog ignores commits no storefront reads (`ea45b9d44`)
- 2026-11-02  feat(components): the watchdog fails a workflow that holds back a check tool (`a5b1804cc`)
- 2026-11-20  2026-11-20 every owned repository released (owner go): first beta of app-builder-shell, bodea-source, buildright-eds, commerce-erp-integration, demo-builder-block-library, demo-erp, demo-inspector-sdk (1.0.0-beta.1); citisignal-nextjs and commerce-eds-mesh 1.0.0-beta.6, eds-accs-mesh 1.0.0-beta.3, headless-commerce-mesh 1.0.0-beta.2. Each main is at its release. fix/node-24 (2 repos) and fix/shared-order-cases merged first. eds-demo-patches: gate run, nothing a storefront reads changed. Left: delete the branch fallback (refOfSource, installer)
- 2026-11-21  Final step done in 2a55b819d: the branch fallback for owned repositories is deleted; an unreadable release refuses (ReleaseUnreadableError). Full gate passed; pushed to develop.
- 2026-11-21  docs(backlog): PL-89 built (`de275a31c`)
- 2026-11-20  fix(release): the ERP integration's release reads demo-erp's betas (`0570cbf5f`)
- 2026-12-09  Shipped in v1.0.0-beta.154: the branch fallback named as left was deleted in 2a55b819d, which is in the tag.
