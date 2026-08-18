# Deterministic HTTP Tools Specification

## ADDED Requirements

### Requirement: Deterministic request normalization

Given the same `HttpToolProviderConfig`, template scope, and resolved secret names, the system
MUST produce the same normalized request tuple `(method, url, headers, body)` before any
network I/O. Header keys MUST be compared in a case-insensitive manner but serialized in a
stable order for fixtures.

#### Scenario: Identical scope yields identical request

- GIVEN an `http_tool` node with fixed config and scope `{ input: "hi", variables: { id: 1 } }`
- WHEN the executor builds the outbound request twice
- THEN both normalized requests are byte-identical

#### Scenario: JSON body uses stable serialization

- GIVEN a config body object `{ "a": 1, "b": [true] }` without placeholders
- WHEN the client prepares the payload
- THEN the on-wire JSON uses deterministic separators and key order from serialization

### Requirement: Safe non-executable templating

Placeholders MUST match `{{reference}}` where `reference` is a safe dotted path or legacy
top-level name. The system MUST NOT evaluate expressions, scripts, or nested templates.

#### Scenario: Whole-placeholder preserves JSON type

- GIVEN body string `{{variables.payload}}` where `variables.payload` is an object
- WHEN the body is resolved
- THEN the outbound body is that object, not a stringified JSON fragment

#### Scenario: Unsafe path is rejected

- GIVEN a placeholder referencing `__proto__` or an unknown path
- WHEN validation or execution resolves templates
- THEN the system MUST fail before sending the request

### Requirement: Explicit network and size policy

The HTTP client MUST enforce scheme/host validation, SSRF blocking (unless
`allowPrivateNetwork` is true), DNS resolution checks, `timeoutMs`, `maxResponseBytes`, and
redirect limits. Redirects MUST be disabled by default.

#### Scenario: Metadata host blocked

- GIVEN url `http://metadata.google.internal/` and `allowPrivateNetwork: false`
- WHEN the client validates the destination
- THEN validation MUST fail with a deterministic error

#### Scenario: Oversized response fails closed

- GIVEN `maxResponseBytes: 1024` and a stubbed response body of 2048 bytes
- WHEN the client reads the response
- THEN execution MUST return `status="error"` without returning partial secrets

### Requirement: Response extraction and output modes

`responseMappings` MUST write extracted values into flow variables using allowlisted paths.
`outputMode` MUST control whether `current_text` is replaced, preserved, or stored via
`outputVariable`.

#### Scenario: Mapping extracts nested field

- GIVEN a JSON response `{ "data": { "id": "abc" } }` and mapping `data.id → variables.ref`
- WHEN the node completes successfully
- THEN `variables.ref` equals `"abc"`

#### Scenario: storeBody requires outputVariable

- GIVEN `outputMode: storeBody` without `outputVariable`
- WHEN config is validated at persist time
- THEN validation MUST fail
