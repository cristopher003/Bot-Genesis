# Tasks: document-attachments-input

## 1. Contract

- [x] 1.1 `RunRequest.input.attachments[]` additive en shared-types
- [x] 1.2 codegen TS + Python

## 2. Runtime

- [x] 2.1 `aexecute(..., input_attachments=)` → `variables._attachments`
- [x] 2.2 runtime-api + standalone `run_bundle` pasan attachments
- [x] 2.3 tests de seed en flow-executor

## 3. WhatsApp

- [x] 3.1 inbound document/image/audio/video → attachments + caption/placeholder
- [x] 3.2 `fetch_media` (meta URL + download) con MockTransport
- [x] 3.3 fail-closed genérico si run/send falla

## 4. Docs + verify

- [x] 4.1 manual + casos de uso
- [x] 4.2 verify-report
