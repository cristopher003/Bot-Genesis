# Delta for Flow Execution

## MODIFIED Requirements

### Requirement: Node-Type Dispatch for All Six Kinds

The compiler MUST dispatch each `FlowNode` by `type` to a dedicated executor for
`chat_input`, `llm`, `http_tool`, `stt`, `tts`, and `chat_output`. The `http_tool` executor
SHALL build template scope from shared flow state (`input`, `current_text`, `variables`) and
MUST apply `responseMappings` and `outputMode` before passing control to downstream nodes.

#### Scenario: http_tool updates variables for downstream LLM

- GIVEN `http_tool` with mappings into `variables.apiResult` followed by an `llm` node
- WHEN the flow executes with a stubbed 200 response
- THEN the LLM scope includes `variables.apiResult`
- AND execution completes with `status="success"`

#### Scenario: http_tool failure does not raise execute()

- GIVEN an `http_tool` whose transport raises or returns HTTP 500
- WHEN `execute(flow_ir)` runs
- THEN `ExecutionResult(status="error", trace_id=...)` is returned
