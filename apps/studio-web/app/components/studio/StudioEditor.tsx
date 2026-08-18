"use client";

import {
  createDefaultNodeRegistry,
  type NodeRegistry,
} from "@bot-genesis/node-definitions";
import type { Canvas } from "@bot-genesis/flow-schema";
// Imported from the `canvas-compiler` subpath (not the package root) — the
// root barrel also re-exports validators.ts's Ajv setup, which uses
// `node:module`'s `createRequire` and is Node-only; pulling it into this
// "use client" component's browser bundle fails webpack's build ("Reading
// from node:module is not handled by plugins"). canvas-compiler.ts has zero
// runtime dependencies beyond generated type-only imports, so this subpath
// is safe for the browser — see package.json's `exports["./canvas-compiler"]`.
import {
  computeNodeInputs,
  computeNodeOutputs,
  type CanvasNodeDefinition,
  type NodePortDefinition,
} from "@bot-genesis/flow-schema/canvas-compiler";
import {
  addEdge,
  Background,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  type Connection,
  type Edge,
  type EdgeChange,
  type Node,
  type NodeChange,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { createContext, useContext, useEffect, useState } from "react";

import { NodePropertiesPanel } from "./NodePropertiesPanel";

const RegistryContext = createContext<NodeRegistry>(createDefaultNodeRegistry());

const PROVIDER_NODE_TYPES = new Set(["llm", "stt", "tts", "http_tool"]);
const CONTROL_NODE_TYPES = new Set([
  "set_variable",
  "if_else",
  "switch",
  "delay",
  "fork",
  "merge",
  "loop",
  "subflow",
]);

type FlowNodeData = { nodeType: string; config: Record<string, unknown> };

/**
 * `switch`'s output ports are per-instance (materialized from `data.cases`)
 * rather than the static registry shape — `computeNodeOutputs` is the single
 * source of truth shared with the compiler (see canvas-compiler.ts). Falls
 * back to the static ports while a switch's cases are mid-edit/invalid so
 * rendering never throws.
 */
function nodeOutputPorts(
  id: string,
  nodeType: string,
  config: Record<string, unknown>,
  definition: CanvasNodeDefinition,
): NodePortDefinition[] {
  try {
    return computeNodeOutputs({ id, type: nodeType, position: { x: 0, y: 0 }, data: config }, definition);
  } catch {
    return definition.outputs;
  }
}

function nodeInputPorts(
  id: string,
  nodeType: string,
  config: Record<string, unknown>,
  definition: CanvasNodeDefinition,
): NodePortDefinition[] {
  try {
    return computeNodeInputs({ id, type: nodeType, position: { x: 0, y: 0 }, data: config }, definition);
  } catch {
    return definition.inputs;
  }
}

/** Evenly spaces N handles along a vertical edge instead of stacking them. */
function handleOffset(index: number, total: number): { top: string } {
  return { top: `${((index + 1) * 100) / (total + 1)}%` };
}

function CanvasNode({ id, data }: NodeProps<Node<FlowNodeData>>) {
  const registry = useContext(RegistryContext);
  const definition = registry.get(data.nodeType);
  if (!definition) return null;
  const outputs = nodeOutputPorts(id, data.nodeType, data.config, definition);
  const inputs = nodeInputPorts(id, data.nodeType, data.config, definition);
  return (
    <div className="studio-node" role="group" aria-label={`Nodo ${definition.label}`}>
      {inputs.map((port, index) => (
        <Handle
          key={port.name}
          type="target"
          position={Position.Left}
          id={port.name}
          style={inputs.length > 1 ? handleOffset(index, inputs.length) : undefined}
        />
      ))}
      <strong>{definition.label}</strong>
      <small>{definition.type}</small>
      {(outputs.length > 1 || inputs.length > 1) && (
        <ul className="studio-node-ports" aria-hidden="true">
          {inputs.length > 1 &&
            inputs.map((port) => (
              <li key={`in-${port.name}`}>← {port.name}</li>
            ))}
          {outputs.map((port) => (
            <li key={`out-${port.name}`}>{port.name}</li>
          ))}
        </ul>
      )}
      {outputs.map((port, index) => (
        <Handle
          key={port.name}
          type="source"
          position={Position.Right}
          id={port.name}
          style={outputs.length > 1 ? handleOffset(index, outputs.length) : undefined}
        />
      ))}
    </div>
  );
}

const nodeTypes = { canvas: CanvasNode };

function sanitizeNodeData(data: Record<string, unknown>): Record<string, unknown> {
  const next: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    if (value === undefined || value === null) continue;
    if (typeof value === "string" && value.trim() === "") continue;
    next[key] = value;
  }
  return next;
}

export function StudioEditor({
  canvas,
  onChange,
  registry = createDefaultNodeRegistry(),
}: {
  canvas: Canvas;
  onChange: (canvas: Canvas) => void;
  registry?: NodeRegistry;
}) {
  const [selectedNodeIds, setSelectedNodeIds] = useState<Set<string>>(() => new Set());
  const [selectedEdgeIds, setSelectedEdgeIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    const nodeIds = new Set(canvas.nodes.map((node) => node.id));
    const edgeIds = new Set(canvas.edges.map((edge) => edge.id));
    setSelectedNodeIds((current) => new Set([...current].filter((id) => nodeIds.has(id))));
    setSelectedEdgeIds((current) => new Set([...current].filter((id) => edgeIds.has(id))));
  }, [canvas]);

  const nodes: Node<FlowNodeData>[] = canvas.nodes.map((node) => ({
    id: node.id,
    type: "canvas",
    position: node.position,
    data: { nodeType: node.type, config: node.data },
    selected: selectedNodeIds.has(node.id),
  }));
  const edges: Edge[] = canvas.edges.map((edge) => ({
    id: edge.id,
    source: edge.source,
    target: edge.target,
    sourceHandle: edge.sourceHandle,
    targetHandle: edge.targetHandle,
    markerEnd: { type: MarkerType.ArrowClosed },
    selected: selectedEdgeIds.has(edge.id),
  }));

  const selectionCount = selectedNodeIds.size;
  const selectedNode =
    selectionCount === 1
      ? (canvas.nodes.find((node) => selectedNodeIds.has(node.id)) ?? null)
      : null;

  function defaultDataFor(type: string): Record<string, unknown> {
    if (PROVIDER_NODE_TYPES.has(type)) return { schemaVersion: "2026-01" };
    switch (type) {
      case "text_response":
        return { template: "Hola" };
      case "await_external":
        return {
          reason: "human_review",
          message: "Un agente continuará contigo en breve.",
        };
      case "channel_response":
        return {
          messages: [
            {
              kind: "interactive",
              interactiveType: "button",
              body: "Elige una opción",
              action: {
                buttons: [
                  { id: "opt_1", title: "Opción 1" },
                  { id: "opt_2", title: "Opción 2" },
                ],
              },
            },
          ],
        };
      case "delay":
        return { durationMs: 1000 };
      case "fork":
        return { branches: ["a", "b"] };
      case "merge":
        return { expectedInputs: ["a", "b"], mode: "all" };
      case "loop":
        return {
          maxIterations: 3,
          condition: { op: "is_truthy", operand: { kind: "reference", ref: { source: "text" } } },
        };
      case "subflow":
        return {
          schemaVersion: "2026-01",
          maxDepth: 3,
          nodes: [
            { id: "in", type: "chat_input", config: {}, inputs: [], outputs: ["text"] },
            {
              id: "say",
              type: "text_response",
              config: { template: "subflow ok" },
              inputs: ["text"],
              outputs: ["text"],
            },
            { id: "out", type: "chat_output", config: {}, inputs: ["response"], outputs: [] },
          ],
          edges: [
            { from: { node: "in", port: "text" }, to: { node: "say", port: "text" } },
            { from: { node: "say", port: "text" }, to: { node: "out", port: "response" } },
          ],
        };
      case "set_variable":
        return { name: "variable", value: { kind: "literal", value: "" } };
      case "if_else":
        return { condition: { op: "is_truthy", operand: { kind: "reference", ref: { source: "text" } } } };
      case "switch":
        return {
          value: { kind: "reference", ref: { source: "text" } },
          cases: [{ route: "caso_a", equals: "" }],
        };
      default:
        return {};
    }
  }

  function addNode(type: string) {
    // Control nodes (set_variable/if_else/switch) are only valid under
    // schemaVersion 2026-02 (canvas.schema.json's 2026-01 branch explicitly
    // rejects them) — bump automatically instead of making the user hunt for
    // a version field, while leaving canvases without control nodes on
    // 2026-01 so 2026-01-only readers keep working (design.md's additive
    // versioning decision).
    const nextSchemaVersion = CONTROL_NODE_TYPES.has(type) ? "2026-02" : canvas.schemaVersion;
    onChange({
      ...canvas,
      schemaVersion: nextSchemaVersion,
      nodes: [
        ...canvas.nodes,
        {
          id: crypto.randomUUID(),
          type,
          position: { x: 80, y: 80 },
          data: defaultDataFor(type),
        },
      ],
    });
  }

  function updateNodeData(nodeId: string, data: Record<string, unknown>) {
    const sanitized = sanitizeNodeData(data);
    onChange({
      ...canvas,
      nodes: canvas.nodes.map((node) => (node.id === nodeId ? { ...node, data: sanitized } : node)),
    });
  }

  function connect(connection: Connection) {
    if (!connection.source || !connection.target || !connection.sourceHandle || !connection.targetHandle) return;
    const source = canvas.nodes.find((node) => node.id === connection.source);
    const target = canvas.nodes.find((node) => node.id === connection.target);
    const sourceDefinition = source && registry.get(source.type);
    const output =
      source &&
      sourceDefinition &&
      nodeOutputPorts(source.id, source.type, source.data as Record<string, unknown>, sourceDefinition).find(
        (port) => port.name === connection.sourceHandle,
      );
    const targetDefinition = target && registry.get(target.type);
    const input =
      target &&
      targetDefinition &&
      nodeInputPorts(target.id, target.type, target.data as Record<string, unknown>, targetDefinition).find(
        (port) => port.name === connection.targetHandle,
      );
    if (!output || !input || (output.dataType && input.dataType && output.dataType !== input.dataType)) return;
    const next = addEdge({ ...connection, id: crypto.randomUUID() }, edges).map(
      ({ id, source, target, sourceHandle, targetHandle }) => ({
        id,
        source,
        target,
        sourceHandle: sourceHandle ?? "",
        targetHandle: targetHandle ?? "",
      }),
    );
    onChange({ ...canvas, edges: next });
  }

  function onNodesChange(changes: NodeChange<Node<FlowNodeData>>[]) {
    const positions = new Map<string, { x: number; y: number }>();
    const removed = new Set<string>();
    let nextSelected: Set<string> | undefined;

    for (const change of changes) {
      if (change.type === "select") {
        nextSelected ??= new Set(selectedNodeIds);
        if (change.selected) nextSelected.add(change.id);
        else nextSelected.delete(change.id);
      } else if (change.type === "remove") {
        removed.add(change.id);
      } else if (change.type === "position" && change.position) {
        positions.set(change.id, change.position);
      }
    }

    if (nextSelected) setSelectedNodeIds(nextSelected);

    if (!positions.size && !removed.size) return;

    if (removed.size) {
      setSelectedNodeIds((current) => new Set([...current].filter((id) => !removed.has(id))));
      setSelectedEdgeIds((current) =>
        new Set(
          [...current].filter((id) => {
            const edge = canvas.edges.find((item) => item.id === id);
            return edge && !removed.has(edge.source) && !removed.has(edge.target);
          }),
        ),
      );
    }

    onChange({
      ...canvas,
      nodes: canvas.nodes
        .filter((node) => !removed.has(node.id))
        .map((node) => (positions.has(node.id) ? { ...node, position: positions.get(node.id)! } : node)),
      edges: removed.size
        ? canvas.edges.filter((edge) => !removed.has(edge.source) && !removed.has(edge.target))
        : canvas.edges,
    });
  }

  function onEdgesChange(changes: EdgeChange<Edge>[]) {
    const removed = new Set<string>();
    let nextSelected: Set<string> | undefined;

    for (const change of changes) {
      if (change.type === "select") {
        nextSelected ??= new Set(selectedEdgeIds);
        if (change.selected) nextSelected.add(change.id);
        else nextSelected.delete(change.id);
      } else if (change.type === "remove") {
        removed.add(change.id);
      }
    }

    if (nextSelected) setSelectedEdgeIds(nextSelected);
    if (!removed.size) return;

    setSelectedEdgeIds((current) => new Set([...current].filter((id) => !removed.has(id))));
    onChange({ ...canvas, edges: canvas.edges.filter((edge) => !removed.has(edge.id)) });
  }

  return (
    <RegistryContext.Provider value={registry}>
      <aside className="editor-panel" aria-label="Paleta de nodos">
        <h2>Bloques</h2>
        <p className="muted">Añade capacidades a tu flujo.</p>
        <div className="palette">
          {(["input", "tool", "llm", "logic", "output", "stt", "tts", "plugin"] as const).map((category) => {
            const nodes = registry.list().filter((node) => node.category === category);
            if (nodes.length === 0) return null;
            const title =
              category === "tool"
                ? "Herramientas / conocimiento"
                : category === "llm"
                  ? "IA"
                  : category === "logic"
                    ? "Lógica"
                    : category === "input"
                      ? "Entrada"
                      : category === "output"
                        ? "Salida"
                        : category === "plugin"
                          ? "Plugins"
                          : category.toUpperCase();
            return (
              <div key={category} style={{ marginBottom: "0.75rem" }}>
                <p className="eyebrow" style={{ margin: "0.5rem 0 0.35rem" }}>
                  {title}
                </p>
                {nodes.map((node) => (
                  <button
                    key={node.type}
                    onClick={() => addNode(node.type)}
                    aria-label={`Añadir nodo ${node.label}`}
                  >
                    Añadir {node.label}
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      </aside>
      <section className="editor-panel flow-canvas" aria-label="Lienzo del flujo">
        <div className="node-toolbar">
          <strong>Flujo</strong>
          <span className="muted">
            {canvas.nodes.length} nodos · arrastra bloques o pulsa Añadir · Supr para borrar
          </span>
        </div>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          onConnect={connect}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          deleteKeyCode={["Backspace", "Delete"]}
          elementsSelectable
          selectNodesOnDrag={false}
          fitView
        >
          <Background />
          <Controls />
        </ReactFlow>
        <p className="sr-only" aria-live="polite">
          Selecciona un nodo o conexión hasta que se resalte y pulsa Suprimir o Retroceso para borrarlo.
        </p>
      </section>
      <NodePropertiesPanel
        registry={registry}
        node={
          selectedNode
            ? { id: selectedNode.id, type: selectedNode.type, data: selectedNode.data as Record<string, unknown> }
            : null
        }
        selectionCount={selectionCount}
        onChangeData={updateNodeData}
      />
    </RegistryContext.Provider>
  );
}
