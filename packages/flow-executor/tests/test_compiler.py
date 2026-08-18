"""tests/test_compiler.py — FlowIr -> StateGraph compilation (design.md §2,
specs/flow-execution "FlowIr Compilation to StateGraph").
"""

from __future__ import annotations

import pytest
from flow_executor.adapters import AdapterRegistry
from flow_executor.compiler import ExecutionContext, compile_flow
from flow_executor.errors import CompilationError
from flow_schema import FlowIr


def _node(node_id: str, node_type: str = "fake") -> dict:
    # inputs/outputs default to ["text"] (not []) because _edge() below always
    # wires port "text" — compile_flow validates that every edge's port name
    # is declared on the node, so a generic structural-only node must expose it.
    return {"id": node_id, "type": node_type, "config": {}, "inputs": ["text"], "outputs": ["text"]}


def _edge(source: str, target: str) -> dict:
    return {"from": {"node": source, "port": "text"}, "to": {"node": target, "port": "text"}}


def _flow_ir(nodes: list[dict], edges: list[dict]) -> FlowIr:
    return FlowIr(
        schemaVersion="2026-01",
        flowId="test-flow",
        version="0.1.0",
        nodes=nodes,
        edges=edges,
    )


def _ctx(**overrides: object) -> ExecutionContext:
    defaults: dict[str, object] = {
        "flow_id": "test-flow",
        "version": "0.1.0",
        "schema_version": "2026-01",
        "session_id": "sess-1",
        "adapters": AdapterRegistry(),
        "timeout_s": 30.0,
        "max_retries": 1,
    }
    defaults.update(overrides)
    return ExecutionContext(**defaults)  # type: ignore[arg-type]


class TestCompileFlowStructure:
    def test_linear_flow_compiles_with_expected_node_and_edge_counts(self) -> None:
        flow_ir = _flow_ir(
            nodes=[_node("n1"), _node("n2"), _node("n3")],
            edges=[_edge("n1", "n2"), _edge("n2", "n3")],
        )
        compiled = compile_flow(flow_ir, _ctx())
        graph = compiled.get_graph()

        real_nodes = set(graph.nodes) - {"__start__", "__end__"}
        assert real_nodes == {"n1", "n2", "n3"}

        real_edges = [
            (e.source, e.target)
            for e in graph.edges
            if e.source != "__start__" and e.target != "__end__"
        ]
        assert len(real_edges) == 2

    def test_entry_and_terminal_wiring(self) -> None:
        flow_ir = _flow_ir(nodes=[_node("n1"), _node("n2")], edges=[_edge("n1", "n2")])
        compiled = compile_flow(flow_ir, _ctx())
        edge_pairs = {(e.source, e.target) for e in compiled.get_graph().edges}
        assert ("__start__", "n1") in edge_pairs
        assert ("n2", "__end__") in edge_pairs


class TestCompileFlowGuards:
    def test_empty_flow_raises_compilation_error(self) -> None:
        flow_ir = _flow_ir(nodes=[], edges=[])
        with pytest.raises(CompilationError, match="no executable nodes"):
            compile_flow(flow_ir, _ctx())

    def test_duplicate_node_ids_raise_compilation_error(self) -> None:
        flow_ir = _flow_ir(nodes=[_node("n1"), _node("n1")], edges=[])
        with pytest.raises(CompilationError, match="duplicate"):
            compile_flow(flow_ir, _ctx())

    def test_edge_to_unknown_node_raises_compilation_error(self) -> None:
        flow_ir = _flow_ir(nodes=[_node("n1")], edges=[_edge("n1", "does-not-exist")])
        with pytest.raises(CompilationError, match="unknown node"):
            compile_flow(flow_ir, _ctx())

    def test_reserved_node_name_collision_raises_compilation_error(self) -> None:
        flow_ir = _flow_ir(nodes=[_node("__start__")], edges=[])
        with pytest.raises(CompilationError, match="reserved"):
            compile_flow(flow_ir, _ctx())

    def test_no_entry_node_raises_compilation_error(self) -> None:
        # n1 <-> n2: both nodes have an inbound edge, so there is no entry —
        # and, per graph theory, a finite graph where every node has an
        # inbound edge necessarily contains a cycle, so compile_flow's cycle
        # DFS (which runs before the entry-count check) reports this
        # topology as a cycle rather than as "no entry node". Either
        # message is an acceptable rejection of this topology; state-and-
        # branching only requires that it MUST fail deterministically.
        flow_ir = _flow_ir(
            nodes=[_node("n1"), _node("n2")],
            edges=[_edge("n1", "n2"), _edge("n2", "n1")],
        )
        with pytest.raises(CompilationError, match="no entry node|cycle"):
            compile_flow(flow_ir, _ctx())

    def test_multiple_entry_nodes_raises_compilation_error(self) -> None:
        # n1 and n2 are two disconnected, acyclic, valid single-node chains
        # — the only way to reach the ">1 entries" branch of the same
        # guard without also tripping the (unconditional, earlier-run)
        # cycle check.
        flow_ir = _flow_ir(nodes=[_node("n1"), _node("n2")], edges=[])
        with pytest.raises(CompilationError, match="entry node"):
            compile_flow(flow_ir, _ctx())


class TestCyclicFlowRejectedAtCompileTime:
    def test_cyclic_edges_raise_compilation_error_before_any_execution(self) -> None:
        # n1 -> n2 -> n3 -> n2. n1 has no incoming edge, so it IS a valid
        # entry — but n2/n3 cycle downstream, which also gives n2 two
        # inbound edges (n1->n2 and n3->n2). compile_flow's edge-processing
        # loop flags that multiple-inbound-routes violation before its
        # separate cycle DFS even runs; either way, state-and-branching's
        # "reject cycles" requirement (spec.md, design.md) is enforced
        # deterministically at compile time — there is no runtime
        # GraphRecursionError fallback to reach, because the graph is
        # never built in the first place.
        flow_ir = _flow_ir(
            nodes=[_node("n1"), _node("n2"), _node("n3")],
            edges=[_edge("n1", "n2"), _edge("n2", "n3"), _edge("n3", "n2")],
        )
        with pytest.raises(CompilationError, match="multiple inbound routes|cycle"):
            compile_flow(flow_ir, _ctx())

    def test_self_loop_raises_a_cycle_compilation_error(self) -> None:
        # n1 -> n1: a direct self-loop cannot trip the multiple-inbound
        # check (n1 has exactly one inbound edge, from itself), so this
        # exercises the cycle DFS specifically.
        flow_ir = _flow_ir(nodes=[_node("n1")], edges=[_edge("n1", "n1")])
        with pytest.raises(CompilationError, match="cycle"):
            compile_flow(flow_ir, _ctx())


class TestCompileFlowFanOutRejection:
    def test_a_non_branch_node_with_two_outgoing_edges_from_one_port_fans_out(self) -> None:
        # n1.text -> n2.text AND n1.text -> n3.text: two DIFFERENT targets,
        # so the (source, port, target, port) duplicate-route key check
        # does not fire — this specifically exercises the separate
        # `len(edges) > 1` fan-out guard for ordinary (non if_else/switch)
        # node types.
        flow_ir = _flow_ir(
            nodes=[_node("n1"), _node("n2"), _node("n3")],
            edges=[_edge("n1", "n2"), _edge("n1", "n3")],
        )
        with pytest.raises(CompilationError, match="fans out"):
            compile_flow(flow_ir, _ctx())


def _branch_node(node_id: str, node_type: str, config: dict, outputs: list[str]) -> dict:
    return {"id": node_id, "type": node_type, "config": config, "inputs": ["in"], "outputs": outputs}


def _port_edge(source: str, source_port: str, target: str, target_port: str = "text") -> dict:
    # target_port defaults to "text" (not "in") because these edges' targets
    # are plain `_node(...)` fixtures, whose inputs/outputs default to
    # ["text"] (see _node's docstring above).
    return {"from": {"node": source, "port": source_port}, "to": {"node": target, "port": target_port}}


class TestCompileFlowIfElseRouting:
    def _flow(self, *, connect_false: bool = True) -> FlowIr:
        nodes = [
            _branch_node(
                "branch",
                "if_else",
                {"condition": {"op": "is_truthy", "operand": {"kind": "literal", "value": True}}},
                ["true", "false"],
            ),
            _node("on_true"),
            _node("on_false"),
        ]
        edges = [_port_edge("branch", "true", "on_true")]
        if connect_false:
            edges.append(_port_edge("branch", "false", "on_false"))
        else:
            nodes = [n for n in nodes if n["id"] != "on_false"]
        return _flow_ir(nodes=nodes, edges=edges)

    def test_compiles_with_conditional_edges_for_both_routes(self) -> None:
        compiled = compile_flow(self._flow(), _ctx())
        graph = compiled.get_graph()
        edge_pairs = {(e.source, e.target) for e in graph.edges}
        assert ("branch", "on_true") in edge_pairs
        assert ("branch", "on_false") in edge_pairs

    def test_missing_a_connected_route_raises_compilation_error(self) -> None:
        with pytest.raises(CompilationError, match="incomplete routes"):
            compile_flow(self._flow(connect_false=False), _ctx())

    def test_wrong_output_port_set_raises_compilation_error(self) -> None:
        # if_else's `outputs` must be exactly ["true", "false"] — a FlowIr
        # producer that got this wrong must be rejected at compile time,
        # not silently misroute at runtime.
        flow_ir = _flow_ir(
            nodes=[
                _branch_node(
                    "branch",
                    "if_else",
                    {"condition": {"op": "is_truthy", "operand": {"kind": "literal", "value": True}}},
                    ["yes", "no"],
                ),
                _node("on_yes"),
                _node("on_no"),
            ],
            edges=[_port_edge("branch", "yes", "on_yes"), _port_edge("branch", "no", "on_no")],
        )
        with pytest.raises(CompilationError, match="outputs must be exactly"):
            compile_flow(flow_ir, _ctx())


class TestCompileFlowSwitchRouting:
    def _switch_flow(self, cases: list[dict], outputs: list[str], *, connect_default: bool = True) -> FlowIr:
        nodes = [
            _branch_node("sw", "switch", {"value": {"kind": "literal", "value": "gold"}, "cases": cases}, outputs),
        ]
        edges = []
        for case in cases:
            target = f"on_{case['route']}"
            nodes.append(_node(target))
            edges.append(_port_edge("sw", case["route"], target))
        if connect_default:
            nodes.append(_node("on_default"))
            edges.append(_port_edge("sw", "default", "on_default"))
        return _flow_ir(nodes=nodes, edges=edges)

    def test_compiles_with_one_conditional_edge_per_case_plus_default(self) -> None:
        cases = [{"route": "gold", "equals": "gold"}, {"route": "silver", "equals": "silver"}]
        compiled = compile_flow(self._switch_flow(cases, ["gold", "silver", "default"]), _ctx())
        edge_pairs = {(e.source, e.target) for e in compiled.get_graph().edges}
        assert ("sw", "on_gold") in edge_pairs
        assert ("sw", "on_silver") in edge_pairs
        assert ("sw", "on_default") in edge_pairs

    def test_missing_the_default_route_raises_compilation_error(self) -> None:
        cases = [{"route": "gold", "equals": "gold"}]
        with pytest.raises(CompilationError, match="incomplete routes"):
            compile_flow(self._switch_flow(cases, ["gold", "default"], connect_default=False), _ctx())

    def test_duplicate_case_routes_raise_compilation_error(self) -> None:
        cases = [{"route": "gold", "equals": "a"}, {"route": "gold", "equals": "b"}]
        flow_ir = _flow_ir(
            nodes=[_branch_node("sw", "switch", {"value": {"kind": "literal", "value": "a"}, "cases": cases}, ["gold", "default"])],
            edges=[],
        )
        with pytest.raises(CompilationError, match="duplicate case routes"):
            compile_flow(flow_ir, _ctx())

    def test_case_route_named_default_raises_compilation_error(self) -> None:
        cases = [{"route": "default", "equals": "a"}]
        flow_ir = _flow_ir(
            nodes=[_branch_node("sw", "switch", {"value": {"kind": "literal", "value": "a"}, "cases": cases}, ["default"])],
            edges=[],
        )
        with pytest.raises(CompilationError, match="cannot declare a case route named 'default'"):
            compile_flow(flow_ir, _ctx())
