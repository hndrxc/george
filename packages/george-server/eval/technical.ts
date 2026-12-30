import type { Example } from './example.ts';

export default [
	{
		text: 'Please deploy version 2.4.1 to staging after @priya approves PR #1847 at https://staging.example.com/releases/2.4.1 today.',
	},
	{
		text: 'The new build have a memory leak that @priya flagged in PR #1847, so we should not promote version 2.4.1 yet.',
		expected:
			'The new build has a memory leak that @priya flagged in PR #1847, so we should not promote version 2.4.1 yet.',
	},
	{
		text: 'The API returned a 503 response for 42 seconds, so we rolled back to build 2026.12.29.1 and notified support@example.com immediately.',
	},
	{
		text: "Their is a stale cache on edge node 14, and the URL https://cdn.example.com/assets/app.js still serves last week's bundle to some users.",
		expected:
			"There is a stale cache on edge node 14, and the URL https://cdn.example.com/assets/app.js still serves last week's bundle to some users.",
	},
	{
		text: 'The new dashboard is live at https://metrics.example.com, and the team shipped it in just six days \u{1F680}.',
	},
	{
		text: "The server 192.168.10.42 is unresponsive because it's fan failed during the firmware update to version 8.3.1.",
		expected:
			'The server 192.168.10.42 is unresponsive because its fan failed during the firmware update to version 8.3.1.',
	},
	{
		text: 'The feature flag checkout_v2 is enabled for 10% of users, and the p95 latency dropped from 840 ms to 612 ms after the cache fix.',
	},
	{
		text: 'We have ran the load test on Kubernetes 1.31 and saw errors in 3.2% of requests at 500 requests per second.',
		expected:
			'We have run the load test on Kubernetes 1.31 and saw errors in 3.2% of requests at 500 requests per second.',
	},
	{
		text: 'We need to confirm the database migration, the API keys, and the rollback plan before we open the maintenance window on Friday; please reply by 16:00 UTC.',
	},
	{
		text: 'The credentials should be shared between @maya and I through the vault at https://vault.example.com/entries/902, not over email.',
		expected:
			'The credentials should be shared between @maya and me through the vault at https://vault.example.com/entries/902, not over email.',
	},
	{
		text: 'Sam Ortiz at sam.ortiz@example.com will review the Terraform plan for the eu-west-1 cluster and share comments in #platform by noon.',
	},
	{
		text: 'We rolled back the release on tuesday after prometheus alerted us at 03:40 UTC that error rates had reached 8.7% on kafka-02.',
		expected:
			'We rolled back the release on Tuesday after Prometheus alerted us at 03:40 UTC that error rates had reached 8.7% on kafka-02.',
	},
	{
		text: 'We tested Node 22.11.0 and Python 3.12.4 against PostgreSQL 16.2, and all 214 integration tests passed without a single failure.',
	},
	{
		text: 'The API keys in vault.example.com/data/keys-114 has expired, so @omar cannot pull the staging secrets for build 7712 \u{1F525}.',
		expected:
			'The API keys in vault.example.com/data/keys-114 have expired, so @omar cannot pull the staging secrets for build 7712 \u{1F525}.',
	},
	{
		text: 'Incident 4821 is documented at https://status.example.com/incidents/4821, and the next update from @alex will arrive within 30 minutes.',
	},
	{
		text: "The new indexing strategy performs more better on PostgreSQL 16.2, cutting query time from 1,240 ms to 310 ms for @priya's dashboard query.",
		expected:
			"The new indexing strategy performs better on PostgreSQL 16.2, cutting query time from 1,240 ms to 310 ms for @priya's dashboard query.",
	},
	{
		text: 'All smoke tests passed for release candidate 4.8.0, so we can celebrate the successful verification \u{1F389} before production deployment.',
	},
	{
		before: 'We agreed to freeze new deployments after 18:00 UTC on Friday.',
		text: 'During the freeze, only hotfix 2.4.2 may go to production, and @oncall must approve every change in the audit log.',
	},
	{
		text: 'The observability budget is $12,400 for Q1, covering 18 terabytes of log storage and a 99.95% uptime target for the primary region.',
	},
	{
		text: 'Great catch by @jordan on the race condition in worker-7; the patched build is already running smoothly \u{1F525}.',
	},
] satisfies Example[];
