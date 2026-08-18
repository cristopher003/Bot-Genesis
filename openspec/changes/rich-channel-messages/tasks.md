# Tasks: rich-channel-messages

## 1. Schema + registry

- [x] 1.1 `channelResponseConfig` + `channel_response` en canvas/flow.ir
- [x] 1.2 `RunResult.output.messages[]` additive
- [x] 1.3 codegen + node-definitions

## 2. Runtime

- [x] 2.1 Nodo `channel_response` → `outbound_messages` + `current_text`
- [x] 2.2 `aexecute` expone `output.messages`
- [x] 2.3 tests `test_nodes_channel_response.py`

## 3. WhatsApp + Studio

- [x] 3.1 `send_channel_message` (text/interactive/media)
- [x] 3.2 inbound interactive → `input.text = reply.id`
- [x] 3.3 Studio seed + form JSON
- [x] 3.4 tests WA rich + worker/webhook mocks

## 4. Docs + verify

- [x] 4.1 manual + roadmap
- [x] 4.2 verify-report
