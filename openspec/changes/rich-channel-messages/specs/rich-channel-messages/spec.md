# Rich Channel Messages Specification

## Requirements

### Requirement: Structured outbound messages

`channel_response` MUST accept `config.messages[]` with `kind` in
`text | interactive | media`, write them to `FlowState.outbound_messages`, and
set `current_text` to a text fallback (first body/caption).

#### Scenario: Interactive buttons produce messages

- GIVEN a `channel_response` with interactive button messages
- WHEN the node executes
- THEN `outbound_messages[0].kind` is `interactive` and `current_text` is the body

### Requirement: RunResult exposes messages

On success, `RunResult.output.messages` MUST contain the outbound messages when
present. `output.text` MUST remain available as channel-agnostic fallback.

#### Scenario: Execute returns both text and messages

- GIVEN a flow ending with `channel_response` then `chat_output`
- WHEN execute succeeds
- THEN `output.messages` is non-empty and `output.text` is the fallback string

### Requirement: WhatsApp interactive inbound

WhatsApp `button_reply` / `list_reply` MUST map to `input.text = reply.id` so
`switch` / `if_else` can route without channel-specific nodes.

#### Scenario: Button reply becomes input text

- GIVEN an inbound interactive button with id `opt_1`
- WHEN the webhook normalizes the turn
- THEN the run receives text `opt_1`
