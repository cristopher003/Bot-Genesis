## ADDED Requirements

### Requirement: Knowledge base Studio client

Studio MUST be able to list/create knowledge bases for the current project
and upload text documents via the Control Plane client.

#### Scenario: Operator creates a KB from Studio

- GIVEN an authenticated Studio session on a project
- WHEN the operator creates a knowledge base and uploads text
- THEN the client calls the CP knowledge-base endpoints successfully
