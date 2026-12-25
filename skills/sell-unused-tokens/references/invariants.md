# tokensto.cash invariants

Read only when the user asks how credentials, listing, pricing, or payouts work.

## Agent access

Browser sign-in creates an encrypted one-time pairing code that expires after 10 minutes. Exchange records only a SHA-256 code digest and timestamps so a code cannot be reused. The returned opaque listing token expires after eight hours and embeds the bound user and payout wallet under AES-256-GCM.

That token works for the provider catalog, routed-provider hosts, credential probe, and offer create/read. For listings the same session created, it can also pause, resume, relist, and raise the minimum. A listing request that sets selling hours changes them for the whole account. Cash-out, sends, other settings, lowering a minimum, and delete still require a normal Privy browser session. The local session file is mode `0600`; `logout` deletes it.

## Provider credentials

The CLI reads pairing codes and provider keys through a hidden terminal prompt. It does not accept them as command arguments. A provider key transits the tokensto.cash route in memory and is sent to Surplus, which stores it encrypted per listing. If Surplus cannot check the key, tokensto.cash may ask the provider that issued it. tokensto.cash does not persist the provider key.

## House seller

tokensto.cash holds one Surplus seller identity. Users never SIWE with Surplus and never see a seller key. The server chooses the signed-in wallet or an ownerless payout split for that wallet. Neither the CLI nor a request can choose a different recipient. A commission split fixes the seller and treasury shares at creation. A qualifying referrer receives part of the commission without reducing the seller's share.

Untrusted upstreams only route to buyers who opted in. Trusted-only is Surplus's default for buyers.

## Pricing

Autopilot keeps each listing just under the cheapest healthy, trusted competitor it can beat, floored at the chosen cost basis. Dead offers at the top of the book do not count, nor does a competitor that buyers go past to pay someone dearer. A quote at or below the floor is ignored rather than chased.

The CLI posts one model per request. The server accepts 1-8. Its recommendation includes only text models with demand that the chosen floor can plausibly win. This is a ranking signal, not an earnings forecast.

## Money

Earnings accrue per request and Surplus batches Base USDC payouts. Accrued and in-flight earnings come from Surplus's per-recipient payout snapshot. Received earnings include direct payments from known Surplus relayers and verified releases of the seller's share from payout splits. A batch paid into a split can still be waiting for release. Only the wallet balance is available to spend. Other inbound transfers do not count as earnings.

Cash-out remains a separate browser workflow. The agent token has no authority to create an order, transfer USDC, or approve a wallet action.

## Support

gm@galleonlabs.io

## Owner-controlled sessions

Agent access is registered on the owner account. The owner can inspect active sessions and revoke one at https://tokensto.cash/agent. Revocation refuses future requests from every copy; it does not undo listings or interrupt a request already in progress. Local `logout` only deletes the local credential. Older unregistered sessions fail closed and need one new pairing. Up to 12 active sessions are permitted per account.

The CLI first returns a plan without creating listings. `--approve-plan <planId>` creates only the exact plan whose non-secret hash was reviewed. A changed plan stops before listing.

Revocable credentials are version 2. The CLI must be refreshed before pairing; older bundles cannot read the new session format. Older immutable deployments cannot accept v2 sessions or pairing codes.
