# Feed import prototype
Offline adapter only; not connected to monitoring or deployment. Invoke prepareFeedImport with verified schema v1 inputs, pinned catalog/master SHAs and existing listing history. Partial runs can produce a dry-run result but cannot qualify for automatic publication. Caller must independently verify Git blob provenance, schema, CI, latest pointer, freshness and discovery scope. Candidate registration, member-only pricing, ambiguous editions and unavailable products require review. Date-only sale ends are not converted to timestamps. No files are written. Tests and integration are required before activation.

## Offline replay command
`node scripts/run-feed-dry-run.cjs scripts/fixtures/feed-import-dec18-four-stores.json feed-preview`
Creates a new directory with games.preview.json, posts.preview.json and report.json. Never overwrites an existing directory or authorizes publication. CI uploads the preview for review. Input is an assembled pinned fixture, not a live feed fetch. Member offers are reported separately and require editorial handling until production mapping is implemented.

## Pinned input assembly
Use authenticated local clones and `node scripts/assemble-feed-input.cjs PROD_CLONE FEED_CLONE FEED_SHA YYYY-MM-DD NEW_INPUT.json`. Only a matching complete pointer is accepted. No network fetch, credentials, or publication is performed. General discounted prices retain priority in the existing single-offer-per-platform model; PS Plus-only discounts may be mapped when the general price is regular and the membership is unambiguous. All membership observations remain in the report. Displaying both prices simultaneously would require a separate catalog/UI change. Schema/CI verification and current-head checks remain required before publication.

## Independent coverage gates
Price coverage and discovery coverage are reported separately. The eleven required discovery scopes follow the feed repository's 2026-12-18 discovery operations proposal. A partial discovery does not invalidate verified prices, but automatic publication remains disabled until an explicit partial-publication policy and live validation are implemented. Dry-run override always disables automatic publication.

## Live dry-run and price-only readiness
The latest pointer may be partial; priceUpdateReady is separate from discovery completion and never authorizes publication. Preflight checks local origin/main snapshots and JST freshness. The manual live workflow needs a read-only FEED_READ_TOKEN secret for the private feed repository and must be available on the default branch before dispatch. No write permissions or publication. Schema validation, remote-head race protection, and end-to-end verification remain required.

## Trusted contract validation
The schema and validator are vendored from feed commit 4069238eaeeeb54333e599281ee217f90fcb81df. The production-side dry run validates assembled inputs with this reviewed copy, rather than executing code from a newly fetched feed commit. Contract upgrades require review. Live authentication and final publication remain disabled pending integration testing.

## Publication plan (no write)
preparePublicationPlan checks expected catalog/feed heads, price readiness and discovery policy, and returns only changed canonical game/month files. Partial discovery requires an explicit opt-in. It never authorizes publication, commits, or pushes. The caller must validate schema, freshness and remote heads, then use atomic compare-and-swap when implementing a real publisher. Successful-path testing awaits a suitable full feed.
