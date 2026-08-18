# Delta for Studio Web

## ADDED Requirements

### Requirement: Organization secrets settings UI

Studio MUST offer a settings page to manage organization secrets: list names, create/update with a write-only value field, and delete. MUST NOT display stored secret values after save.

#### Scenario: User stores a secret name and value

- GIVEN an authenticated Studio user
- WHEN they add `GEMINI_API_KEY` with a value on the secrets page
- THEN Studio calls the control-plane upsert API
- AND subsequent list views show only the name

#### Scenario: Navigation to secrets settings

- GIVEN an authenticated user in Studio
- WHEN they open the secrets settings entry from the shell
- THEN Studio shows the secrets management page
