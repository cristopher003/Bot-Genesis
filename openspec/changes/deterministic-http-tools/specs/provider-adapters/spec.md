# Delta for Provider Adapters

## MODIFIED Requirements

### Requirement: HTTP Tool Adapter Behavior

The `http_tool` node MUST build its request from `HttpToolProviderConfig` using the shared
deterministic templating module, apply declarative auth (`auth` or legacy `authEnvVar`) via
`resolve_secret`, enforce SSRF/redirect/size policy in the HTTP client, substitute
`{{variable}}` placeholders without code evaluation, and map transport or HTTP failures into
`ExecutionResult(status="error")` without raising to the caller. Resolved credentials MUST NOT
appear in logs, spans, or results.

#### Scenario: Auth header uses resolved secret without leakage

- GIVEN `auth: { type: bearer, envVar: API_TOKEN }` and overlay providing the token
- WHEN the HTTP tool executes against a fake transport
- THEN the request includes `Authorization: Bearer …`
- AND logs and `RunResult` do not contain the token value

#### Scenario: Blocked destination fails before connect

- GIVEN a url resolving to a private IP with default SSRF policy
- WHEN the node executes
- THEN `ExecutionResult(status="error")` is returned
- AND no HTTP connection is attempted

#### Scenario: Deterministic fake transport in CI

- GIVEN CI with no outbound network and `httpx.MockTransport` injected
- WHEN the HTTP tool suite runs
- THEN all tests pass without real provider credentials
