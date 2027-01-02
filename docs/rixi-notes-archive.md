# 只言片语：历史补齐与每周增量

The original preparation stage described below was deliberately **non-activated**. See the later activation and verification sections for the current state. The normal weekly
25-post job, private rolling snapshot, OAuth credentials, public routes and budget
are unchanged. Preview uses 40 clearly marked fixtures only. No live X request is
made by this branch, preview, or offline tests.

## Implemented and tested

- Own-timeline pagination, exclusive since/until IDs (strings, not floats);
  all-page completion required before advancing the committed high-water mark.
- Isolated private archive keyed by the exact read ETag. A partial scan records
  a continuation boundary; the old live feed is untouched. A completed initial
  scan establishes history, later scans merge only newer verified owned posts.
- Conservative local per-run spend arithmetic at general post read price plus
  media read price, bounded requests and no retry of charge/limit/auth errors.
  Never reset the user's application-wide monthly $2 cap or auto-recharge.
  Current rates: https://docs.x.com/x-api/getting-started/pricing
- Explicitly withheld/community-scoped data and unrelated authors rejected;
  reposts retain only the owner's action and link. Archive photo mirroring reuses
  the existing allowlist. No pruning while staging.
- A Batch Compliance transport for the current documented API and a pure
  result applier; delete removes stored entries, edit hides and queues for
  verification/rehydration under budget. Unknown/incomplete proofs never renew
  the data. Per-entry visibility expires after 24h rather than a renewed
  snapshot-wide timestamp keeping old content visible indefinitely.

## Activation gates (not yet verified)

1. Confirm the actual remaining X billing-cycle allowance and app-owner rate;
   leave room for normal weekly reads and media. The timeline has a provider
   ceiling of 3,200 most recent posts; if more exist or budget/time prevents
   completion, report the actual coverage, keep the checkpoint and do not claim
   a full account history.
2. Confirm access and current cost for Batch Compliance and provide the existing
   app's **app-only Bearer Token** via a Production-only sensitive Vercel secret
   (never in source, logs, or chat). Current OAuth2 user credentials are not
   assumed to be an app-only bearer. Docs:
   https://docs.x.com/x-api/compliance/batch-compliance/quickstart
   https://docs.x.com/x-api/compliance/batch-compliance/integrate
3. Batch jobs are asynchronous and may take up to 36 hours. Before enabling an
   archive, wire deletion/revoke delivery and a timely owner-visibility and
   edit/withholding check, including a fail-closed freshness policy and an
   authenticated immediate purge path. Confirm actual entitlement, event
   delivery and recurring operating cost. X's requirements:
   https://docs.x.com/developer-terms/policy
   https://docs.x.com/developer-guidelines
   The current weekly reader alone cannot guarantee the 24h removal deadline.
4. Wire the isolated store and the transport behind an explicit production-only
   flag and an authenticated, single-flight, budget-limited history job; reserve
   the weekly normal lease and do not reopen retired one-off routes. Integrate
   the public feed, avatar and photo authorization with the same verified
   visibility set, and only prune photos that no authorized live/staged record
   references. Handle revised posts via a verified owner lookup and edit-ID
   association; the preparatory queue does not by itself rehydrate a post.
5. Preview/build and verify live authorized test with the user's approval,
   then run the single history backfill. The weekly job must not erase history;
   only increment after real compliance coverage is verified. Do not
   expose unverified archive content as a workaround.

Offline tests: `node --test tests/rixi-notes/*.mjs`.

## January 1 bounded staging
The first historical pagination job is restricted to one claim, only after the real batch-compliance create and upload succeeded. It has a conservative $1 upper envelope for the date-limited backfill; keeps data private and never changes the rolling feed or weekly attempt. Completion of compliance proof, actual ongoing entitlement, budget, and integration are still necessary before publication.

## Live archive activation (January 1, 2027)
The production backfill completed 101 public owner activities and 45 photos in five pages, with $0.76 estimated conservative upper read cost (not a verified invoice). The live route uses the archive and shows only records with verified public owner visibility and per-post proof less than 24 hours old; no fallback to the rolling snapshot when the archive is expected. Photo and avatar routes use exactly the same authorization. Friday sync uses exclusive since_id, exact same auth/weekly lease and $0.25 conservative per-attempt envelope; only completed ranges advance the checkpoint. The X console's $2 monthly cap and no auto-recharge remain authoritative. Four distinct daily cron checks (UTC 00/06/12/18) poll asynchronous Batch Compliance, renew owner checks at most every 16 hours, and submit a fresh batch only when no outstanding job and the previous attempt is at least 16 hours old. Failed proof expires rather than asserting public availability; explicit deletes/edits remove stale stored records. Initial check remains separately scheduled until its verified result is applied. No third-party content bodies, new OAuth permissions or X write actions; no change to Notion or site configuration.


## Production verification and retirement (January 2, 2027)
The initial 25-ID check completed without deletions or edits and was applied to the archive. Strong matching Blob revision validation was deployed after storage lock acquisition failed before sending X requests. The normal maintenance job at 08:04 UTC+08 submitted all 101 IDs; at 14:41 UTC+08 the owner and the completed batch were verified, with 0 deletions and 0 edits. The public notes API then returned 101 unique activities and 45 images. The two dated compliance cron entries have been retired; their guarded, expiring routes and private receipt are retained, and the four ordinary daily checks and Friday incremental cron continue unchanged. No credential, archive or billing setting changed.
