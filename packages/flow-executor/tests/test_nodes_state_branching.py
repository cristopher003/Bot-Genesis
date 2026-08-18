"""tests/test_nodes_state_branching.py — `set_variable`/`if_else`/`switch`
node execution and structured condition evaluation (design.md's state-and-
branching sections; specs/state-and-branching "Allowed Conditions",
"Deterministic State Updates", "Explicit Switch").

Scope is deliberately limited to these 3 node kinds — `delay`/`merge` are
out of scope for this change (see design.md's explicit merge-barrier note).
"""

from __future__ import annotations

import pytest
from flow_executor.errors import NodeExecutionError
from flow_executor.nodes.state_branching import (
    choose_route,
    evaluate_condition,
    execute_branch,
    execute_set_variable,
    resolve_operand,
)
from flow_schema import FlowNode


def _state(*, input_text: str = "hi", current_text: str = "hi", variables: dict | None = None) -> dict:
    return {
        "input_text": input_text,
        "input_audio": None,
        "variables": variables if variables is not None else {},
        "session_id": "sess-1",
        "current_text": current_text,
        "audio": None,
        "node_traces": {},
        "failures": [],
    }


def _literal(value: object) -> dict:
    return {"kind": "literal", "value": value}


def _var_ref(path: str) -> dict:
    return {"kind": "reference", "ref": {"source": "variables", "path": path}}


def _text_ref() -> dict:
    return {"kind": "reference", "ref": {"source": "text"}}


def _input_ref() -> dict:
    return {"kind": "reference", "ref": {"source": "input"}}


class TestResolveOperand:
    def test_literal_returns_its_value_verbatim(self) -> None:
        assert resolve_operand(_literal(42), _state()) == 42
        assert resolve_operand(_literal(None), _state()) is None
        assert resolve_operand(_literal([1, "a", True]), _state()) == [1, "a", True]

    def test_reference_to_input_reads_input_text(self) -> None:
        assert resolve_operand(_input_ref(), _state(input_text="original")) == "original"

    def test_reference_to_text_reads_current_text(self) -> None:
        assert resolve_operand(_text_ref(), _state(current_text="rewritten")) == "rewritten"

    def test_reference_to_variables_walks_dotted_path(self) -> None:
        state = _state(variables={"user": {"tier": "gold"}})
        assert resolve_operand(_var_ref("user.tier"), state) == "gold"

    def test_reference_to_missing_variable_path_is_missing_sentinel(self) -> None:
        state = _state(variables={"user": {}})
        # exists/eq treat MISSING specially, so callers must be able to tell
        # "unset" apart from any real JSON value (including None/False/0).
        assert resolve_operand(_var_ref("user.tier"), state) is not None
        assert evaluate_condition({"op": "exists", "operand": _var_ref("user.tier")}, state) is False

    def test_reference_through_a_non_object_segment_is_missing_not_a_crash(self) -> None:
        state = _state(variables={"user": "not-an-object"})
        assert evaluate_condition({"op": "exists", "operand": _var_ref("user.tier")}, state) is False


class TestEvaluateConditionComparisonOps:
    @pytest.mark.parametrize(
        ("op", "left", "right", "expected"),
        [
            ("eq", 1, 1, True),
            ("eq", 1, "1", False),  # cross-type eq is False, never coerced
            ("eq", True, 1, False),  # bool is never equal to an int, even 1
            ("neq", 1, 2, True),
            ("lt", 1, 2, True),
            ("lte", 2, 2, True),
            ("gt", 3, 2, True),
            ("gte", 2, 2, True),
            ("contains", "hello world", "world", True),
            ("starts_with", "hello", "he", True),
            ("ends_with", "hello", "lo", True),
            ("in", "b", ["a", "b", "c"], True),
        ],
    )
    def test_ops_evaluate_as_expected(self, op, left, right, expected) -> None:
        condition = {"op": op, "left": _literal(left), "right": _literal(right)}
        assert evaluate_condition(condition, _state()) is expected

    def test_lt_between_incomparable_types_is_false_not_a_typeerror(self) -> None:
        condition = {"op": "lt", "left": _literal("a"), "right": _literal(1)}
        assert evaluate_condition(condition, _state()) is False

    def test_eq_against_a_missing_reference_is_false(self) -> None:
        condition = {"op": "eq", "left": _var_ref("missing"), "right": _literal(1)}
        assert evaluate_condition(condition, _state()) is False

    def test_neq_against_a_missing_reference_is_true(self) -> None:
        # neq is defined as `not eq`; a MISSING operand makes eq() False, so
        # neq (correctly) reports "not equal" — a missing variable is never
        # equal to a real value.
        condition = {"op": "neq", "left": _var_ref("missing"), "right": _literal(1)}
        assert evaluate_condition(condition, _state()) is True


class TestEvaluateConditionUnaryAndLogicalOps:
    def test_is_truthy_true_for_a_present_nonfalsy_value(self) -> None:
        condition = {"op": "is_truthy", "operand": _literal("nonempty")}
        assert evaluate_condition(condition, _state()) is True

    def test_is_truthy_false_for_a_present_falsy_value(self) -> None:
        condition = {"op": "is_truthy", "operand": _literal(0)}
        assert evaluate_condition(condition, _state()) is False

    def test_is_truthy_false_for_a_missing_reference(self) -> None:
        condition = {"op": "is_truthy", "operand": _var_ref("missing")}
        assert evaluate_condition(condition, _state()) is False

    def test_not_negates_a_nested_condition(self) -> None:
        inner = {"op": "eq", "left": _literal(1), "right": _literal(1)}
        assert evaluate_condition({"op": "not", "operand": inner}, _state()) is False

    def test_and_requires_every_child_true(self) -> None:
        t = {"op": "eq", "left": _literal(1), "right": _literal(1)}
        f = {"op": "eq", "left": _literal(1), "right": _literal(2)}
        assert evaluate_condition({"op": "and", "conditions": [t, t]}, _state()) is True
        assert evaluate_condition({"op": "and", "conditions": [t, f]}, _state()) is False

    def test_or_requires_at_least_one_child_true(self) -> None:
        t = {"op": "eq", "left": _literal(1), "right": _literal(1)}
        f = {"op": "eq", "left": _literal(1), "right": _literal(2)}
        assert evaluate_condition({"op": "or", "conditions": [f, t]}, _state()) is True
        assert evaluate_condition({"op": "or", "conditions": [f, f]}, _state()) is False

    def test_deeply_nested_conditions_evaluate_correctly(self) -> None:
        # (1 == 1 AND NOT (2 == 3)) OR is_truthy(0)  ->  True
        eq_11 = {"op": "eq", "left": _literal(1), "right": _literal(1)}
        eq_23 = {"op": "eq", "left": _literal(2), "right": _literal(3)}
        condition = {
            "op": "or",
            "conditions": [
                {"op": "and", "conditions": [eq_11, {"op": "not", "operand": eq_23}]},
                {"op": "is_truthy", "operand": _literal(0)},
            ],
        }
        assert evaluate_condition(condition, _state()) is True

    def test_excessive_nesting_raises_instead_of_recursing_unbounded(self) -> None:
        # A condition AST deep enough to be a plausible corrupted/malicious
        # payload must fail fast (ValueError), never blow the Python
        # recursion stack or hang.
        condition: dict = {"op": "is_truthy", "operand": _literal(True)}
        for _ in range(25):
            condition = {"op": "not", "operand": condition}
        with pytest.raises(ValueError, match="nesting"):
            evaluate_condition(condition, _state())


class TestChooseRouteIfElse:
    def _node(self, condition: dict) -> FlowNode:
        return FlowNode(
            id="branch",
            type="if_else",
            config={"condition": condition},
            inputs=["in"],
            outputs=["true", "false"],
        )

    def test_true_condition_routes_to_true_port(self) -> None:
        node = self._node({"op": "eq", "left": _literal(1), "right": _literal(1)})
        assert choose_route(node, _state()) == "true"

    def test_false_condition_routes_to_false_port(self) -> None:
        node = self._node({"op": "eq", "left": _literal(1), "right": _literal(2)})
        assert choose_route(node, _state()) == "false"

    def test_malformed_condition_raises_a_non_retryable_node_execution_error(self) -> None:
        node = FlowNode(id="branch", type="if_else", config={}, inputs=["in"], outputs=["true", "false"])
        with pytest.raises(NodeExecutionError) as exc_info:
            choose_route(node, _state())
        assert exc_info.value.retryable is False


class TestChooseRouteSwitch:
    def _node(self, value: dict, cases: list[dict]) -> FlowNode:
        return FlowNode(
            id="switch1",
            type="switch",
            config={"value": value, "cases": cases},
            inputs=["in"],
            outputs=[*(case["route"] for case in cases), "default"],
        )

    def test_matching_case_routes_to_its_named_route(self) -> None:
        node = self._node(
            _var_ref("plan"),
            [
                {"route": "gold_case", "equals": "gold"},
                {"route": "silver_case", "equals": "silver"},
            ],
        )
        assert choose_route(node, _state(variables={"plan": "silver"})) == "silver_case"

    def test_no_matching_case_routes_to_default(self) -> None:
        node = self._node(_var_ref("plan"), [{"route": "gold_case", "equals": "gold"}])
        assert choose_route(node, _state(variables={"plan": "bronze"})) == "default"

    def test_first_matching_case_wins_when_multiple_could_match(self) -> None:
        # equals-comparisons are exact-match, so two cases can only both
        # "match" if the schema-level duplicate-equals guard were bypassed;
        # this still pins the (first-wins) iteration order as a safety net.
        node = self._node(
            _literal("x"),
            [
                {"route": "first", "equals": "x"},
                {"route": "second", "equals": "x"},
            ],
        )
        assert choose_route(node, _state()) == "first"

    def test_missing_reference_value_never_matches_any_case_and_falls_back_to_default(self) -> None:
        node = self._node(_var_ref("missing"), [{"route": "gold_case", "equals": "gold"}])
        assert choose_route(node, _state()) == "default"


class TestExecuteSetVariable:
    async def test_sets_a_top_level_variable_from_a_literal(self) -> None:
        node = FlowNode(
            id="n1", type="set_variable", config={"name": "flag", "value": _literal(True)}, inputs=["in"], outputs=["out"]
        )
        update = await execute_set_variable(node=node, state=_state(), ctx=None)
        assert update == {"variables": {"flag": True}}

    async def test_sets_a_nested_variable_creating_intermediate_objects(self) -> None:
        node = FlowNode(
            id="n1",
            type="set_variable",
            config={"name": "user.profile.tier", "value": _literal("gold")},
            inputs=["in"],
            outputs=["out"],
        )
        update = await execute_set_variable(node=node, state=_state(), ctx=None)
        assert update == {"variables": {"user": {"profile": {"tier": "gold"}}}}

    async def test_does_not_mutate_the_input_state_variables_in_place(self) -> None:
        # FlowState's `variables` reducer is right-biased last-write-wins
        # (state.py) — a node that mutates the INPUT dict in place instead
        # of returning a fresh one could corrupt a concurrent read of the
        # same superstep's prior state.
        original_variables = {"existing": 1}
        state = _state(variables=original_variables)
        node = FlowNode(
            id="n1", type="set_variable", config={"name": "new", "value": _literal(2)}, inputs=["in"], outputs=["out"]
        )
        update = await execute_set_variable(node=node, state=state, ctx=None)
        assert original_variables == {"existing": 1}
        assert update == {"variables": {"existing": 1, "new": 2}}

    async def test_overwrites_an_existing_sibling_key_without_disturbing_others(self) -> None:
        state = _state(variables={"user": {"tier": "bronze", "name": "Ada"}})
        node = FlowNode(
            id="n1",
            type="set_variable",
            config={"name": "user.tier", "value": _literal("gold")},
            inputs=["in"],
            outputs=["out"],
        )
        update = await execute_set_variable(node=node, state=state, ctx=None)
        assert update == {"variables": {"user": {"tier": "gold", "name": "Ada"}}}

    async def test_can_copy_one_variable_path_into_another_via_a_reference_value(self) -> None:
        state = _state(variables={"source": "copied-value"})
        node = FlowNode(
            id="n1",
            type="set_variable",
            config={"name": "target", "value": _var_ref("source")},
            inputs=["in"],
            outputs=["out"],
        )
        update = await execute_set_variable(node=node, state=state, ctx=None)
        assert update == {"variables": {"source": "copied-value", "target": "copied-value"}}

    async def test_setting_a_path_through_a_non_object_ancestor_raises(self) -> None:
        state = _state(variables={"user": "not-an-object"})
        node = FlowNode(
            id="n1",
            type="set_variable",
            config={"name": "user.tier", "value": _literal("gold")},
            inputs=["in"],
            outputs=["out"],
        )
        with pytest.raises(NodeExecutionError):
            await execute_set_variable(node=node, state=state, ctx=None)

    async def test_referencing_a_missing_value_raises_instead_of_writing_a_sentinel(self) -> None:
        node = FlowNode(
            id="n1",
            type="set_variable",
            config={"name": "flag", "value": _var_ref("does.not.exist")},
            inputs=["in"],
            outputs=["out"],
        )
        with pytest.raises(NodeExecutionError):
            await execute_set_variable(node=node, state=_state(), ctx=None)


class TestExecuteBranch:
    async def test_is_a_no_op_state_update_the_actual_routing_happens_in_add_conditional_edges(self) -> None:
        # if_else/switch nodes route via LangGraph's add_conditional_edges
        # (compiler.py), calling choose_route() directly — the node
        # executor itself (registered for both types, nodes/__init__.py)
        # contributes nothing to FlowState.
        node = FlowNode(id="n1", type="if_else", config={}, inputs=["in"], outputs=["true", "false"])
        assert await execute_branch(node=node, state=_state(), ctx=None) == {}
