# Domain Model Specification

## Purpose

Defines the entity hierarchy, invariants, and lifecycle rules for the control plane's persisted state: `Organization -> Project -> Bot -> BotVersion`, plus `User`.

## Requirements

### Requirement: Strict 1:N Hierarchy

The system MUST persist a strict 1:N hierarchy: one Organization has many Projects, one Project has many Bots, one Bot has many BotVersions, one Organization has many Users. The system MUST NOT support multi-org Projects or project-less Bots.

#### Scenario: Full hierarchy creation

- GIVEN an authenticated user in Organization O
- WHEN they create Project P, then Bot B under P, then BotVersion V under B
- THEN each record persists with the correct parent foreign key
- AND V is only reachable through B, B only through P, P only through O

### Requirement: Identity and Audit Columns

Every entity table MUST use a UUID primary key and MUST carry `created_at`/`updated_at` timestamps set by the database.

#### Scenario: Row creation sets timestamps

- GIVEN a valid create request for any entity
- WHEN the row is inserted
- THEN `id` is a UUID, `created_at` and `updated_at` are populated automatically

### Requirement: BotVersion Uniqueness

The database MUST enforce a unique constraint on `(bot_id, version)` for `bot_versions`.

#### Scenario: Duplicate version rejected

- GIVEN BotVersion `1.0.0` already exists for Bot B
- WHEN a second BotVersion `1.0.0` is created for Bot B
- THEN the database rejects the insert via the unique constraint
- AND no duplicate row is persisted

### Requirement: Cascade Delete

Deleting a parent entity MUST cascade-delete all descendant rows via `ON DELETE CASCADE` foreign keys.

#### Scenario: Deleting a project removes its bots and versions

- GIVEN Project P has Bot B with BotVersion V
- WHEN P is deleted
- THEN B and V are also removed from the database
- AND no orphaned rows remain

### Requirement: Organization secrets store

The system MUST persist organization-scoped secrets in `organization_secrets` with `organization_id`, unique `name` per org, ciphertext, and timestamps. Secret values MUST NOT be stored in plaintext.

#### Scenario: Secret row is org-scoped

- GIVEN an organization A and organization B
- WHEN a secret named `GEMINI_API_KEY` is stored for A
- THEN B MUST NOT be able to read or overwrite that row via org-scoped APIs

### Requirement: BotVersion Immutability

Once created, a BotVersion's `canvas`, `flow_ir`, `version`, and `schema_version` MUST NOT change. Iteration MUST occur by creating a new BotVersion row.

#### Scenario: No mutation path exists

- GIVEN BotVersion V exists
- WHEN any code path attempts to modify V's columns after creation
- THEN no service method, repository method, or route exists to perform that update
- AND the only way to represent a new iteration is inserting a new BotVersion row

#### Scenario: Organization deletion has no route

- GIVEN Organization O exists with active Users, Projects, Bots, and BotVersions
- WHEN a delete is attempted against Organization O
- THEN no delete capability exists for Organization (deferred by design)
- AND O and all descendants remain intact
