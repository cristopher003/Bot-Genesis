# Basic Auth Specification

## Purpose

Defines email+password registration/login, JWT issuance/verification, the global fail-closed guard with `@Public()` opt-out, and org-scoped tenant isolation.

## Requirements

### Requirement: Registration Bootstraps Organization and Owner User

`POST /auth/register` MUST create a new Organization and a new owner User whose password is hashed with argon2id, and MUST NOT return the password hash.

#### Scenario: Register creates org and user

- GIVEN a unique email and a password
- WHEN `POST /auth/register` is called
- THEN a new Organization and owner User are persisted
- AND the User's stored password is an argon2id hash, never the plaintext
- AND the response body does not contain `password_hash`

### Requirement: Login Issues a Scoped JWT

`POST /auth/login` MUST verify credentials against the stored argon2id hash and, on success, MUST return an access token whose claims include `sub` (user id) and `organizationId`.

#### Scenario: Valid credentials return a token

- GIVEN a registered user with known credentials
- WHEN `POST /auth/login` is called with those credentials
- THEN the response includes a valid JWT access token
- AND decoding the token reveals `sub` and `organizationId` claims

#### Scenario: Invalid credentials are rejected

- GIVEN a registered user
- WHEN `POST /auth/login` is called with a wrong password
- THEN the API responds `401`
- AND no token is issued

### Requirement: Global Fail-Closed Guard with Public Opt-Out

The system MUST register a global `JwtAuthGuard` via `APP_GUARD` that rejects unauthenticated requests by default. Routes MUST be reachable without a token only when explicitly marked `@Public()`.

#### Scenario: Protected route requires a valid token

- GIVEN no `@Public()` decorator on a route
- WHEN a request arrives without a bearer token, or with an invalid/expired one
- THEN the API responds `401`

#### Scenario: Public routes bypass the guard

- GIVEN `/health` and `/auth/register`/`/auth/login` are marked `@Public()`
- WHEN a request hits these routes without a token
- THEN the request is processed normally, not rejected by the guard

#### Scenario: Valid token grants access

- GIVEN a valid access token for User U in Organization O
- WHEN U calls a protected CRUD endpoint
- THEN the guard allows the request through to the handler

### Requirement: Org-Scoped Tenant Isolation

Every data query MUST be scoped by the `organizationId` extracted from the JWT. A token from one organization MUST NOT be able to read, update, or delete resources belonging to another organization.

#### Scenario: Cross-org read is blocked

- GIVEN Organization A has Project P, and a valid token belongs to Organization B
- WHEN the Organization B token is used to `GET` Project P
- THEN the API responds `404` (not found from B's perspective)
- AND no data from P is returned

#### Scenario: Cross-org write is blocked

- GIVEN Organization A has Bot X, and a valid token belongs to Organization B
- WHEN the Organization B token is used to `PATCH` or `DELETE` Bot X
- THEN the request is rejected and Bot X is unchanged

### Requirement: Secrets Never Leak

`password_hash` and `JWT_SECRET` MUST NOT appear in any response DTO or log line.

#### Scenario: Response DTOs omit secrets

- GIVEN any endpoint returns a User-derived object
- WHEN the response body is inspected
- THEN it contains no `password_hash` field and no raw `JWT_SECRET` value
