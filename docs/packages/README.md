# Official Tidelight packages

简体中文版：[README.zh-CN.md](README.zh-CN.md)

`TidelightOrg/tidelight` is the canonical source repository. npm and PyPI currently serve `0.1.3`. The `@tidelight/sdk` package was created on 2026-10-18 (`0.1.0` the same day); `0.1.2` was published on 2026-10-22. PyPI `tidelight` `0.1.2` was uploaded on 2026-10-22. The Developer Center reads current versions from npm and PyPI and links to each registry artifact.

## Published packages

| Package | Source | Current version | Install | Registry |
|---|---|---:|---|---|
| TypeScript SDK | `sdk/typescript` | 0.1.3 | `npm install @tidelight/sdk` | [npm](https://www.npmjs.com/package/@tidelight/sdk) |
| MCP bridge | `public/components/mcp/server` | 0.1.3 | `npm install @tidelight/mcp` | [npm](https://www.npmjs.com/package/@tidelight/mcp) |
| Python SDK | `sdk/python` | 0.1.3 | `python -m pip install tidelight` | [PyPI](https://pypi.org/project/tidelight/) |
| React | `packages/react` | 0.1.3 | `npm install @tidelight/react` | [npm](https://www.npmjs.com/package/@tidelight/react) |
| CLI | `packages/cli` | 0.1.3 | `npm install @tidelight/cli` | [npm](https://www.npmjs.com/package/@tidelight/cli) |

Install reproducibly by pinning `0.1.3` in application manifests and lockfiles. Do not expose Tidelight API keys in browser code, public repositories, client logs, or shared MCP config; use a trusted server or protected process environment. The React package takes a server-provided client interface and never accepts privileged credentials.

## AgentKey release compatibility

Version `0.1.3` includes AgentKey research in the [TypeScript SDK](../../sdk/typescript/README.md), [Python SDK](../../sdk/python/README.md), and [CLI](../../packages/cli/README.md). Use a project key with `research:run` for the [hosted AgentKey REST endpoint](https://dev.tidelight.app/#agentkey) and its clients. The MCP stdio proxy discovers tools from the hosted MCP server at runtime.

## Try a multi-venue lookup without a key

From the [canonical repository](https://github.com/TidelightOrg/tidelight) root, use Node 22.18+:

```sh
npm ci --ignore-scripts
node scripts/demo-instrument-mcp.mjs
```

The [example](../../scripts/demo-instrument-mcp.mjs) pairs an in-memory MCP client and server. After installing dependencies, it runs offline. It uses the **0.1.4 source** [instrument index](../../sdk/typescript/README.md#multi-venue-identity-014-source-not-in-013), not the 0.1.3 registry build. These are local fixture tools, not hosted MCP capabilities.

Three synthetic listings share `XYZ/USD`. Exact lookup finds North’s spot product with a source and observation time. The provider time stays `null`. Only the two spot listings have an explicit mapping to `example:issuer-42`; South’s swap does not. Asking for North’s swap returns `null` instead of substituting South’s. No quotes, eligibility decisions or orders are involved.

To check the installed **0.1.4 source builds** against shared fixtures, run:

```sh
npm run test:package-consumers
python scripts/check-python-package.py sdk/python
```

The probes need no Tidelight key and make no Tidelight API calls. They check exact venue/product IDs and their two source clocks: `observedAt` records collection; `providerTimestamp` stays null when the publisher gives no time. The REST listing's `generated_at` describes the assembled page, not an exchange quote time. A permission hold is distinct from an empty page: SDKs keep `provider_terms_unconfirmed` without retrying, and the in-memory MCP consumer receives an error with the same code. The [market fixtures](../../tests/fixtures/tic-market-consumer.json) are synthetic, not market quotes.

## MCP container

The deployable stdio MCP bridge is also distributed as a multi-architecture OCI image from GHCR. The image is built from the same canonical MCP source as the npm package and runs as the unprivileged `node` user. Its build includes provenance and an SBOM; the API key is supplied at container runtime.

```sh
docker pull ghcr.io/tidelightorg/tidelight-mcp:0.1.3
export TIDELIGHT_API_KEY='YOUR_TIDELIGHT_PROJECT_KEY'
docker run --rm -i -e TIDELIGHT_API_KEY ghcr.io/tidelightorg/tidelight-mcp:0.1.3
```

The image supports `linux/amd64` and `linux/arm64`. Pin the version tag for reproducible deployments; `latest` tracks a main-branch build. Browse [the GHCR package](https://github.com/orgs/TidelightOrg/packages/container/package/tidelight-mcp) and [MCP package instructions](https://tidelight.app/developers/packages/mcp).

## Package boundaries and safety

- The SDK owns typed HTTP transport, pagination, bounded retries/timeouts, research-job polling, and supported webhook operations.
- The MCP bridge adapts the hosted, scope-filtered service to stdio clients. The hosted service remains authoritative for authorization and research behavior.
- Python mirrors the supported REST surface. React contains browser-safe hooks and UI only. The CLI uses the SDK and protected OS credential storage where available.
- The API contract remains documented in `docs/tic-openapi.yaml`; no separate API contract package is published.
- Results preserve source context and do not expose private model reasoning. Package examples are illustrative; actual market coverage and data access remain subject to account scopes and provider terms.

## Release and verification

`.github/workflows/publish-packages.yml` is the protected manual npm/PyPI publisher. It validates the requested version, builds and tests source packages, verifies archive integrity and checksums, and only publishes after the required environment protections. npm uses the configured `NPM_TOKEN` secret for this first release path; PyPI uses its Trusted Publisher. The release artifacts and registry hashes are verified against the tested workflow candidate.

The MCP container workflow tests the package and Docker entry point. After the matching npm release is available, it publishes versioned, commit-SHA, and `latest` tags. A separate job pulls the image anonymously and checks startup without a key.

The registry-backed Developer Center endpoint refreshes npm and PyPI metadata every five minutes. If a registry lookup fails, package pages continue to show the last known release version and a visible unavailable status rather than inventing a new version.

## Follow-up administration

- Configure npm Trusted Publishing for later releases and retain the token path only as the authorized fallback for environments where npm OIDC is unavailable.
- Review package ownership, organization/team access, provenance, dependency policy, and registry account recovery procedures on a regular cadence.
- Maintain the Node.js, Python, React, MCP protocol, and API compatibility matrix based on tested releases.
- Publish dated migration guidance for breaking changes and keep the canonical repository as the source of truth for npm, PyPI, and GHCR artifacts.
