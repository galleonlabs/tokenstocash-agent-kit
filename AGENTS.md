# tokensto.cash agent kit

The seller skill comes from tokensto.cash. Make changes in the product first. After the release, run `node scripts/sync-skill.mjs` here and review the diff against the deployed source. Keep both copies byte-for-byte identical.

Use Node.js 20.12 or newer. Run `node scripts/check.mjs` for the offline checks and `node scripts/sync-skill.mjs --check` to compare with the live bundle. CI tests Node 20 and 24. The Live bundle workflow also checks for drift on Mondays.

The examples in the README use public data. Keep provider credentials and wallet material out of the repository. Never create a listing or sign a transaction to test a documentation change.
