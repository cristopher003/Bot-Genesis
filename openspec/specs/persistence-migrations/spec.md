# Persistence Migrations Specification

## Purpose

Defines how the database schema is authored, generated, and applied: Drizzle schema-as-code producing committed SQL migrations, run through an explicit non-boot workflow.

## Requirements

### Requirement: Schema as TypeScript Source of Truth

The system MUST define all tables (`organizations`, `projects`, `bots`, `bot_versions`, `users`) as Drizzle TS schema files under `src/database/schema/`. This TS schema is the single source of truth for column types and constraints.

#### Scenario: Schema changes originate in TS

- GIVEN a developer needs a new column
- WHEN they edit the Drizzle TS schema file
- THEN this edit is the only authorized origin of a schema change (no hand-written SQL DDL added directly)

### Requirement: Generated and Committed Migrations

Running the migration generator MUST produce SQL migration files plus metadata, and these generated files MUST be committed to version control (not gitignored).

#### Scenario: Generate produces committed SQL

- GIVEN the TS schema has a change not yet reflected in `drizzle/`
- WHEN `drizzle-kit generate` runs
- THEN a new SQL migration file is written under `apps/control-plane-api/drizzle/`
- AND that file is tracked by git (not excluded by `.gitignore`)

#### Scenario: Clean tree has no pending diff

- GIVEN the committed migrations already reflect the current TS schema
- WHEN `drizzle-kit generate` runs again
- THEN no new migration file is produced

### Requirement: Explicit Non-Boot Migration Application

Migrations MUST be applied only via an explicit `db:migrate` script. The application process MUST NOT run migrations automatically on startup.

#### Scenario: Boot does not alter schema

- GIVEN a clean Postgres database with no tables
- WHEN the `control-plane-api` process starts (without running `db:migrate`)
- THEN the application starts without error
- AND no application tables exist in the database

#### Scenario: Explicit migrate creates schema

- GIVEN a clean Postgres database (e.g. `pgvector/pgvector:pg17`)
- WHEN `pnpm --filter @bot-genesis/control-plane-api db:migrate` runs
- THEN all 5 tables (`organizations`, `projects`, `bots`, `bot_versions`, `users`) exist with their constraints
