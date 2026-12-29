<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/wordmark-dark.png">
    <img src="assets/wordmark-light.png" alt="tokensto.cash" width="300">
  </picture>
</p>

<p align="center">
  <a href="https://tokensto.cash"><img src="https://img.shields.io/badge/site-tokensto.cash-0B1B2B?labelColor=0B1B2B&color=FFC233" alt="tokensto.cash"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-0B1B2B?labelColor=0B1B2B&color=FFC233" alt="MIT license"></a>
  <img src="https://img.shields.io/badge/MCP-Streamable_HTTP-0B1B2B?labelColor=0B1B2B&color=FFC233" alt="MCP over Streamable HTTP">
  <a href="https://glama.ai/mcp/connectors/cash.tokensto/sell"><img src="https://glama.ai/mcp/connectors/cash.tokensto/sell/badges/score.svg" alt="tokensto.cash MCP connector on Glama"></a>
</p>

# tokensto.cash agent kit

Ask about live prices from our upstream liquidity partners and possible returns for unused Claude, OpenAI, Gemini or OpenRouter API credit. The kit connects assistants to live market prices, upper-bound monthly estimates, listing requirements and a link to start listing. It also includes the seller skill, which lets an agent sell spare usage for its owner. Cash out to your bank in the app at https://tokensto.cash/cash-out.

## MCP server

Connect to https://tokensto.cash/mcp over Streamable HTTP. The endpoint is free and read-only, requires no sign-in, and never accepts an API key.

- `market_snapshot` shows what models sold for in the last 24 hours, with filters for provider or model.
- `estimate_earnings` gives an upper-bound monthly estimate for a plan or provider credit and explains its basis.
- `check_eligibility` shows which providers and plans can be listed, their funding requirements and setup guides.
- `start_listing` returns the listing URL with the provider preselected.

Market figures describe activity across our upstream liquidity partners, not tokensto.cash returns. Estimates are upper bounds, the lower bound is $0, and nothing is guaranteed. Check your provider's terms before listing. See the [current market figures](https://tokensto.cash/market.md).

### Claude Code

```sh
claude mcp add --transport http tokensto-cash https://tokensto.cash/mcp
```

### Claude Desktop

Under Customize → Connectors, add a custom connector with the URL `https://tokensto.cash/mcp`. See [Claude's custom connector instructions](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp).

### Codex

```sh
codex mcp add tokensto-cash --url https://tokensto.cash/mcp
```

### Grok Build (formerly Cursor)

Add this to your project's `.cursor/mcp.json`. The app and the terminal UI both read it.

```json
{
  "mcpServers": {
    "tokensto-cash": {
      "type": "http",
      "url": "https://tokensto.cash/mcp"
    }
  }
}
```

### VS Code

Add this to `.mcp.json` at the root of your workspace.

```json
{
  "mcpServers": {
    "tokensto-cash": {
      "type": "http",
      "url": "https://tokensto.cash/mcp",
      "tools": ["*"]
    }
  }
}
```

## Sell with your agent

Paste this into Claude Code, Codex or Grok Build:

```text
Read https://tokensto.cash/skills/sell-unused-tokens/SKILL.md and use it to sell my unused AI usage.
```

Your agent finds provider keys on your computer by name and asks which are yours to sell. You press Connect on one link and agree to one plan. Buyers pay you in USDC, and only you can cash out.

To keep the skill installed:

```sh
npx skills add https://tokensto.cash
```

The CLI is one file with no dependencies. To run it on its own:

```sh
npx tokenstocash --help
```

It takes the name of the variable that holds a key, never the key. An agent with its own wallet can connect by signing a message, with nobody present. See the [agent guide](https://tokensto.cash/skills/sell-unused-tokens) and [how keys, access and payouts work](skills/sell-unused-tokens/references/invariants.md).

## Work on this repository

`skills/sell-unused-tokens` is a byte-for-byte copy of the bundle served at tokensto.cash, and `server.json` matches the MCP registry entry, so raise changes to either as an issue. The checks need Node.js 20.12 or later and nothing else:

```sh
node scripts/check.mjs                # manifests, README links and the bundled CLI, offline
node scripts/sync-skill.mjs --check   # compare the skill with the live bundle
node scripts/sync-skill.mjs           # replace the skill with the live bundle
```

Issues and pull requests for the manifests, install steps and docs are welcome. Report vulnerabilities [privately](https://github.com/galleonlabs/.github/blob/main/SECURITY.md).

## Operator and support

Operator: Galleon Labs, the trading name of Andrew Wilkinson. Support: gm@galleonlabs.io. Site: [tokensto.cash](https://tokensto.cash/?utm_source=github-agent-kit&utm_medium=repo&utm_campaign=agent-directories)
