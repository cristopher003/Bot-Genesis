## ADDED Requirements

### Requirement: Knowledge base HTTP surface

Control Plane MUST expose org-scoped knowledge base routes under
`/projects/:projectId/knowledge-bases` and
`/knowledge-bases/:kbId` (documents, retrieve) with JWT auth.

#### Scenario: Cross-org KB access denied

- GIVEN a knowledge base owned by org A
- WHEN a token for org B requests that knowledge base
- THEN the API returns 404
