# V35 — Production launch gates

Status: preparation only; production approval not granted.

## Required evidence before promotion
- Successful CI for exact release commit, including Customs regression tests.
- Signed AAB, verified upload certificate, unique increasing versionCode.
- Physical device acceptance results and internal/closed testing as required by Play Console.
- Social-only API deployment with separate database and secrets; verify no cash redemption, real-money links or payment bypass.
- Verify migrations, backup restoration, account deletion, privacy policy, data safety, age rating and billing recovery.
- Confirm actual cabinet artwork and store screenshots match shipped functionality.
- Confirm applicable Play policies and regional availability before publishing.

## Deployment
Record release commit, artifact digest, backend revision, migration version, operator and approval. Back up database before migration; test restore in staging. Deploy compatible backend before client rollout. Start with limited rollout where supported. Monitor crashes, API errors, balance discrepancies and purchase reconciliation.

## Stop and rollback
Halt rollout on critical crashes, incorrect balances, duplicate credits, security incidents or broken purchase recovery. Disable affected purchases server-side if supported. Preserve transaction records; never reset balances as a rollback shortcut. Restore compatible backend revision only after checking schema compatibility. Publish a corrected Android bundle with higher versionCode if necessary. Do not assume uninstalling or downgrading clients is possible.

## Approval
All evidence must be recorded and reviewed by the release owner before production promotion. No automatic Play submission.
