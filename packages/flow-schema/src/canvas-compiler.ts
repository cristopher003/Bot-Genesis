import type { Canvas, FlowIr } from "./generated/types.js";

export interface NodePortDefinition {
  name: string;
  dataType?: string;
}

export interface CanvasNodeDefinition {
  type: string;
  inputs: NodePortDefinition[];
  outputs: NodePortDefinition[];
}

export interface CanvasNodeRegistry {
  get(type: string): CanvasNodeDefinition | undefined;
}

export interface CompileCanvasOptions {
  flowId: string;
  version: string;
  registry: CanvasNodeRegistry;
}

export class CanvasCompilerError extends Error {
  constructor(
    message: string,
    readonly code: "INVALID_CANVAS" | "UNKNOWN_NODE" | "DUPLICATE_NODE" | "INVALID_EDGE" | "AMBIGUOUS_TOPOLOGY" | "INVALID_FLOW_IR",
    readonly nodeId?: string,
    readonly edgeId?: string,
  ) {
    super(message);
    this.name = "CanvasCompilerError";
  }
}

function portExists(ports: NodePortDefinition[], port: string): NodePortDefinition | undefined {
  return ports.find((candidate) => candidate.name === port);
}

function namedRoutes(
  nodeId: string,
  raw: unknown,
  options: { field: string; allowDefault?: boolean },
): string[] {
  const { field, allowDefault = false } = options;
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new CanvasCompilerError(`Node "${nodeId}" has missing or empty ${field}`, "INVALID_CANVAS", nodeId);
  }
  const routes = raw.map((item) => (typeof item === "string" ? item : ""));
  if (routes.some((route) => !route) || new Set(routes).size !== routes.length) {
    throw new CanvasCompilerError(`Node "${nodeId}" has missing or duplicate ${field}`, "INVALID_CANVAS", nodeId);
  }
  if (!allowDefault && routes.includes("default")) {
    throw new CanvasCompilerError(`Node "${nodeId}" cannot declare a route named "default"`, "INVALID_CANVAS", nodeId);
  }
  return routes;
}

/**
 * Computes a node's ACTUAL output ports. `switch`/`fork` materialize
 * per-instance ports from config rather than the static registry shape.
 * Exported so Studio's dynamic-handle rendering never drifts from compile.
 */
export function computeNodeOutputs(
  node: Canvas["nodes"][number],
  definition: CanvasNodeDefinition,
): NodePortDefinition[] {
  if (node.type === "switch") {
    const cases = Array.isArray(node.data.cases) ? node.data.cases : [];
    const routes = cases.map((item) =>
      item && typeof item === "object" && typeof (item as { route?: unknown }).route === "string"
        ? (item as { route: string }).route
        : "",
    );
    if (routes.some((route) => !route) || new Set(routes).size !== routes.length) {
      throw new CanvasCompilerError(`Switch node "${node.id}" has missing or duplicate routes`, "INVALID_CANVAS", node.id);
    }
    if (routes.includes("default")) {
      throw new CanvasCompilerError(`Switch node "${node.id}" cannot declare a case route named "default"`, "INVALID_CANVAS", node.id);
    }
    return [...routes.map((name) => ({ name })), { name: "default" }];
  }
  if (node.type === "fork") {
    return namedRoutes(node.id, node.data.branches, { field: "branches" }).map((name) => ({ name }));
  }
  return definition.outputs;
}

/** Per-instance input ports for `merge` (from `expectedInputs`). */
export function computeNodeInputs(
  node: Canvas["nodes"][number],
  definition: CanvasNodeDefinition,
): NodePortDefinition[] {
  if (node.type === "merge") {
    return namedRoutes(node.id, node.data.expectedInputs, {
      field: "expectedInputs",
      allowDefault: true,
    }).map((name) => ({ name }));
  }
  return definition.inputs;
}

function assertAcyclic(nodeIds: string[], pairs: Array<[string, string]>): void {
  const adjacency = new Map(nodeIds.map((id) => [id, [] as string[]]));
  for (const [source, target] of pairs) adjacency.get(source)!.push(target);
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (id: string): void => {
    if (visiting.has(id)) {
      throw new CanvasCompilerError(`Flow contains a cycle through node "${id}"`, "AMBIGUOUS_TOPOLOGY", id);
    }
    if (visited.has(id)) return;
    visiting.add(id);
    for (const target of adjacency.get(id) ?? []) visit(target);
    visiting.delete(id);
    visited.add(id);
  };
  for (const id of nodeIds) visit(id);
}

/** Converts the visual canvas into the canonical, executable FlowIR contract. */
export function compileCanvas(canvas: Canvas, options: CompileCanvasOptions): FlowIr {
  if (
    !["2026-01", "2026-02"].includes(canvas.schemaVersion) ||
    !canvas.canvasId ||
    !Array.isArray(canvas.nodes) ||
    !Array.isArray(canvas.edges) ||
    !options.flowId ||
    !/^\d+\.\d+\.\d+$/.test(options.version)
  ) {
    throw new CanvasCompilerError("Canvas does not match the canonical schema", "INVALID_CANVAS");
  }

  const nodes = [...canvas.nodes].sort((a, b) => a.id.localeCompare(b.id));
  const definitions = new Map<string, CanvasNodeDefinition>();
  const outputsByNode = new Map<string, NodePortDefinition[]>();
  const inputsByNode = new Map<string, NodePortDefinition[]>();
  const nodesById = new Map(nodes.map((node) => [node.id, node]));
  for (const node of nodes) {
    if (definitions.has(node.id)) {
      throw new CanvasCompilerError(`Duplicate canvas node "${node.id}"`, "DUPLICATE_NODE", node.id);
    }
    const definition = options.registry.get(node.type);
    if (!definition) {
      throw new CanvasCompilerError(`Unknown canvas node type "${node.type}"`, "UNKNOWN_NODE", node.id);
    }
    definitions.set(node.id, definition);
    outputsByNode.set(node.id, computeNodeOutputs(node, definition));
    inputsByNode.set(node.id, computeNodeInputs(node, definition));
  }

  const edgeIds = new Set<string>();
  const routeKeys = new Set<string>();
  const inboundPortKeys = new Set<string>();
  const incoming = new Map<string, number>();
  const edges = [...canvas.edges]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((edge) => {
      if (edgeIds.has(edge.id)) {
        throw new CanvasCompilerError(`Duplicate edge id "${edge.id}"`, "INVALID_EDGE", undefined, edge.id);
      }
      edgeIds.add(edge.id);
      const sourceDefinition = definitions.get(edge.source);
      const targetDefinition = definitions.get(edge.target);
      if (!sourceDefinition || !targetDefinition) {
        throw new CanvasCompilerError(`Edge "${edge.id}" references a missing node`, "INVALID_EDGE", undefined, edge.id);
      }
      if (!edge.sourceHandle || !edge.targetHandle) {
        throw new CanvasCompilerError(`Edge "${edge.id}" must declare both ports`, "INVALID_EDGE", undefined, edge.id);
      }
      const output = portExists(outputsByNode.get(edge.source) ?? [], edge.sourceHandle);
      const input = portExists(inputsByNode.get(edge.target) ?? [], edge.targetHandle);
      if (!output || !input || (output.dataType && input.dataType && output.dataType !== input.dataType)) {
        throw new CanvasCompilerError(`Edge "${edge.id}" connects incompatible ports`, "INVALID_EDGE", undefined, edge.id);
      }
      const routeKey = `${edge.source}\u0000${output.name}`;
      if (routeKeys.has(routeKey)) {
        throw new CanvasCompilerError(`Route "${output.name}" on node "${edge.source}" is connected more than once`, "AMBIGUOUS_TOPOLOGY", edge.source, edge.id);
      }
      routeKeys.add(routeKey);
      const inboundKey = `${edge.target}\u0000${input.name}`;
      if (inboundPortKeys.has(inboundKey)) {
        throw new CanvasCompilerError(
          `Input port "${input.name}" on node "${edge.target}" is connected more than once`,
          "AMBIGUOUS_TOPOLOGY",
          edge.target,
          edge.id,
        );
      }
      inboundPortKeys.add(inboundKey);
      incoming.set(edge.target, (incoming.get(edge.target) ?? 0) + 1);
      const targetNode = nodesById.get(edge.target);
      const joinOk = targetNode?.type === "merge" || targetNode?.type === "loop";
      if ((incoming.get(edge.target) ?? 0) > 1 && !joinOk) {
        throw new CanvasCompilerError(
          `Node "${edge.target}" has multiple incoming routes; only merge/loop support joins`,
          "AMBIGUOUS_TOPOLOGY",
          edge.target,
          edge.id,
        );
      }
      return {
        from: { node: edge.source, port: output.name },
        to: { node: edge.target, port: input.name },
      };
    });

  const entries = nodes.filter((node) => !incoming.has(node.id));
  if (entries.length !== 1) {
    throw new CanvasCompilerError(`Flow must have exactly one entry node; found ${entries.length}`, "AMBIGUOUS_TOPOLOGY");
  }
  for (const node of nodes) {
    const outputs = outputsByNode.get(node.id) ?? [];
    const connected = outputs.filter((output) => routeKeys.has(`${node.id}\u0000${output.name}`));
    if (node.type === "if_else" || node.type === "switch" || node.type === "fork" || node.type === "loop") {
      const missing = outputs.filter((output) => !connected.includes(output)).map((output) => output.name);
      if (missing.length) {
        throw new CanvasCompilerError(
          `${node.type} node "${node.id}" must connect every route; missing: ${missing.join(", ")}`,
          "AMBIGUOUS_TOPOLOGY",
          node.id,
        );
      }
    } else if (connected.length > 1) {
      throw new CanvasCompilerError(`Node "${node.id}" fans out; parallel fan-out is not supported`, "AMBIGUOUS_TOPOLOGY", node.id);
    }
    if (node.type === "merge") {
      const inputs = inputsByNode.get(node.id) ?? [];
      const missing = inputs.filter((input) => !inboundPortKeys.has(`${node.id}\u0000${input.name}`)).map((p) => p.name);
      if (missing.length) {
        throw new CanvasCompilerError(
          `Merge node "${node.id}" must connect every expected input; missing: ${missing.join(", ")}`,
          "AMBIGUOUS_TOPOLOGY",
          node.id,
        );
      }
    }
  }
  assertBoundedCycles(nodes, edges);
  assertForksReachMerge(nodes, edges);

  const flowIr: FlowIr = {
    schemaVersion: canvas.schemaVersion,
    flowId: options.flowId,
    version: options.version,
    nodes: nodes.map((node) => {
      return {
        id: node.id,
        type: node.type,
        config: { ...node.data },
        inputs: (inputsByNode.get(node.id) ?? []).map((port) => port.name),
        outputs: (outputsByNode.get(node.id) ?? []).map((port) => port.name),
      };
    }),
    edges,
  };
  return flowIr;
}

/**
 * Cycles are allowed only through `loop` nodes: the graph with every edge
 * targeting a loop removed MUST be a DAG. Any remaining cycle cannot involve
 * a loop continue-edge and is therefore illegal.
 */
function assertBoundedCycles(
  nodes: Canvas["nodes"],
  edges: Array<{ from: { node: string }; to: { node: string } }>,
): void {
  const loopIds = new Set(nodes.filter((node) => node.type === "loop").map((node) => node.id));
  const reduced = edges
    .filter((edge) => !loopIds.has(edge.to.node))
    .map((edge) => [edge.from.node, edge.to.node] as [string, string]);
  assertAcyclic(
    nodes.map((node) => node.id),
    reduced,
  );
}

function assertForksReachMerge(
  nodes: Canvas["nodes"],
  edges: Array<{ from: { node: string }; to: { node: string } }>,
): void {
  const typeById = new Map(nodes.map((node) => [node.id, node.type]));
  const adjacency = new Map(nodes.map((node) => [node.id, [] as string[]]));
  for (const edge of edges) adjacency.get(edge.from.node)!.push(edge.to.node);

  for (const fork of nodes.filter((node) => node.type === "fork")) {
    for (const start of adjacency.get(fork.id) ?? []) {
      const stack = [start];
      const seen = new Set<string>();
      let reachedMerge = false;
      while (stack.length) {
        const current = stack.pop()!;
        if (seen.has(current)) continue;
        seen.add(current);
        if (typeById.get(current) === "merge") {
          reachedMerge = true;
          break;
        }
        if (typeById.get(current) === "fork") {
          throw new CanvasCompilerError(
            `Fork "${fork.id}" path reaches nested fork "${current}" before a merge`,
            "AMBIGUOUS_TOPOLOGY",
            fork.id,
          );
        }
        stack.push(...(adjacency.get(current) ?? []));
      }
      if (!reachedMerge) {
        throw new CanvasCompilerError(
          `Fork "${fork.id}" branch starting at "${start}" never reaches a merge`,
          "AMBIGUOUS_TOPOLOGY",
          fork.id,
        );
      }
    }
  }
}

export interface CanvasDiagnostic {
  code: CanvasCompilerError["code"];
  message: string;
  nodeId?: string;
  edgeId?: string;
}

/**
 * Non-throwing wrapper around compileCanvas for editor-time "diagnostics
 * before save" UX (design.md's "Studio ... bloquea persistencia inválida
 * sin autocorrección"): callers that need to keep the canvas editable while
 * surfacing a validation error (rather than raising) use this instead of a
 * try/catch around compileCanvas. Reuses the exact same compiler — no
 * parallel validation logic to drift out of sync.
 */
export function getCanvasDiagnostics(canvas: Canvas, options: CompileCanvasOptions): CanvasDiagnostic[] {
  try {
    compileCanvas(canvas, options);
    return [];
  } catch (error) {
    if (error instanceof CanvasCompilerError) {
      return [{ code: error.code, message: error.message, nodeId: error.nodeId, edgeId: error.edgeId }];
    }
    throw error;
  }
}
