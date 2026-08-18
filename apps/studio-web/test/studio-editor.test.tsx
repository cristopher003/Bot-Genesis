import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => cleanup());

vi.mock("@xyflow/react", () => ({
  addEdge: vi.fn(),
  Background: () => null,
  Controls: () => null,
  Handle: () => null,
  MarkerType: { ArrowClosed: "arrow" },
  Position: { Left: "left", Right: "right" },
  ReactFlow: ({
    nodes,
    onConnect,
    onNodesChange,
    onEdgesChange,
  }: {
    nodes?: Array<{ id: string }>;
    onConnect: (connection: unknown) => void;
    onNodesChange: (changes: unknown[]) => void;
    onEdgesChange: (changes: unknown[]) => void;
  }) => (
    <>
      <button onClick={() => onConnect({ source: "input", sourceHandle: "text", target: "stt", targetHandle: "audio" })}>
        Intentar conexión incompatible
      </button>
      <button
        onClick={() => {
          onNodesChange([{ type: "select", id: "stt", selected: true }]);
          onNodesChange([{ type: "remove", id: "stt" }]);
        }}
      >
        Borrar nodo
      </button>
      <button
        onClick={() => {
          onEdgesChange([{ type: "select", id: "e1", selected: true }]);
          onEdgesChange([{ type: "remove", id: "e1" }]);
        }}
      >
        Borrar conexión
      </button>
      {(nodes ?? []).map((node) => (
        <button
          key={node.id}
          onClick={() =>
            onNodesChange([
              ...(nodes ?? [])
                .filter((other) => other.id !== node.id)
                .map((other) => ({ type: "select" as const, id: other.id, selected: false })),
              { type: "select", id: node.id, selected: true },
            ])
          }
        >
          Seleccionar {node.id}
        </button>
      ))}
    </>
  ),
}));

import { StudioEditor } from "../app/components/studio/StudioEditor";

const baseCanvas = {
  schemaVersion: "2026-01" as const,
  canvasId: "editor-test",
  nodes: [
    { id: "input", type: "chat_input", position: { x: 0, y: 0 }, data: {} },
    { id: "stt", type: "stt", position: { x: 100, y: 0 }, data: {} },
  ],
  edges: [{ id: "e1", source: "input", target: "stt", sourceHandle: "text", targetHandle: "audio" }],
};

describe("StudioEditor", () => {
  it("rejects an invalid port connection without changing the editable canvas", () => {
    const onChange = vi.fn();
    render(<StudioEditor canvas={baseCanvas} onChange={onChange} />);

    fireEvent.click(screen.getByRole("button", { name: "Intentar conexión incompatible" }));

    expect(onChange).not.toHaveBeenCalled();
  });

  it("removes a selected node and its incident edges", () => {
    const onChange = vi.fn();
    render(<StudioEditor canvas={baseCanvas} onChange={onChange} />);

    fireEvent.click(screen.getByRole("button", { name: "Borrar nodo" }));

    expect(onChange).toHaveBeenCalledWith({
      ...baseCanvas,
      nodes: [baseCanvas.nodes[0]],
      edges: [],
    });
  });

  it("removes a selected edge", () => {
    const onChange = vi.fn();
    render(<StudioEditor canvas={baseCanvas} onChange={onChange} />);

    fireEvent.click(screen.getByRole("button", { name: "Borrar conexión" }));

    expect(onChange).toHaveBeenCalledWith({
      ...baseCanvas,
      edges: [],
    });
  });

  it("seeds schemaVersion when adding a provider node", () => {
    const onChange = vi.fn();
    const uuid = vi.spyOn(crypto, "randomUUID").mockReturnValue("new-llm");
    render(<StudioEditor canvas={{ ...baseCanvas, nodes: [], edges: [] }} onChange={onChange} />);

    fireEvent.click(screen.getByRole("button", { name: "Añadir nodo LLM" }));

    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        nodes: [
          expect.objectContaining({
            id: "new-llm",
            type: "llm",
            data: { schemaVersion: "2026-01" },
          }),
        ],
      }),
    );
    uuid.mockRestore();
  });

  it("persists LLM required fields into node.data via the properties panel", () => {
    const onChange = vi.fn();
    const canvas = {
      schemaVersion: "2026-01" as const,
      canvasId: "editor-llm",
      nodes: [{ id: "llm-1", type: "llm", position: { x: 0, y: 0 }, data: { schemaVersion: "2026-01" } }],
      edges: [],
    };
    const { rerender } = render(<StudioEditor canvas={canvas} onChange={onChange} />);

    fireEvent.click(screen.getByRole("button", { name: "Seleccionar llm-1" }));
    expect(screen.getByRole("complementary", { name: "Propiedades del nodo" })).toBeTruthy();
    expect(screen.getByLabelText("Configuración LLM")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Proveedor"), { target: { value: "openai" } });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        nodes: [expect.objectContaining({ id: "llm-1", data: { schemaVersion: "2026-01", provider: "openai" } })],
      }),
    );

    const afterProvider = {
      ...canvas,
      nodes: [{ ...canvas.nodes[0], data: { schemaVersion: "2026-01", provider: "openai" } }],
    };
    rerender(<StudioEditor canvas={afterProvider} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Seleccionar llm-1" }));
    fireEvent.change(screen.getByLabelText("Modelo"), { target: { value: "gpt-4.1" } });

    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        nodes: [
          expect.objectContaining({
            id: "llm-1",
            data: { schemaVersion: "2026-01", provider: "openai", model: "gpt-4.1" },
          }),
        ],
      }),
    );
  });

  it("shows no provider form for chat_input / chat_output", () => {
    const onChange = vi.fn();
    const canvas = {
      schemaVersion: "2026-01" as const,
      canvasId: "editor-chat",
      nodes: [{ id: "input", type: "chat_input", position: { x: 0, y: 0 }, data: {} }],
      edges: [],
    };
    render(<StudioEditor canvas={canvas} onChange={onChange} />);

    fireEvent.click(screen.getByRole("button", { name: "Seleccionar input" }));

    expect(screen.getByTestId("chat-io-no-provider-form")).toBeTruthy();
    expect(screen.queryByLabelText("Configuración LLM")).toBeNull();
    expect(screen.queryByLabelText("Proveedor")).toBeNull();
  });

  it("persists STT, TTS and http_tool required fields into node.data", () => {
    const onChange = vi.fn();
    const canvas = {
      schemaVersion: "2026-01" as const,
      canvasId: "editor-providers",
      nodes: [
        { id: "stt-1", type: "stt", position: { x: 0, y: 0 }, data: { schemaVersion: "2026-01" } },
        { id: "tts-1", type: "tts", position: { x: 40, y: 0 }, data: { schemaVersion: "2026-01" } },
        { id: "http-1", type: "http_tool", position: { x: 80, y: 0 }, data: { schemaVersion: "2026-01" } },
      ],
      edges: [],
    };
    const { rerender } = render(<StudioEditor canvas={canvas} onChange={onChange} />);

    fireEvent.click(screen.getByRole("button", { name: "Seleccionar stt-1" }));
    expect(screen.getByLabelText("Configuración STT")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Proveedor"), { target: { value: "deepgram" } });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        nodes: expect.arrayContaining([
          expect.objectContaining({ id: "stt-1", data: { schemaVersion: "2026-01", provider: "deepgram" } }),
        ]),
      }),
    );

    let nextCanvas = {
      ...canvas,
      nodes: canvas.nodes.map((node) =>
        node.id === "stt-1" ? { ...node, data: { schemaVersion: "2026-01", provider: "deepgram" } } : node,
      ),
    };
    rerender(<StudioEditor canvas={nextCanvas} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Seleccionar tts-1" }));
    expect(screen.getByLabelText("Configuración TTS")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Proveedor"), { target: { value: "openai" } });
    nextCanvas = {
      ...nextCanvas,
      nodes: nextCanvas.nodes.map((node) =>
        node.id === "tts-1" ? { ...node, data: { schemaVersion: "2026-01", provider: "openai" } } : node,
      ),
    };
    rerender(<StudioEditor canvas={nextCanvas} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Seleccionar tts-1" }));
    fireEvent.change(screen.getByLabelText("Modelo"), { target: { value: "tts-1" } });
    nextCanvas = {
      ...nextCanvas,
      nodes: nextCanvas.nodes.map((node) =>
        node.id === "tts-1"
          ? { ...node, data: { schemaVersion: "2026-01", provider: "openai", model: "tts-1" } }
          : node,
      ),
    };
    rerender(<StudioEditor canvas={nextCanvas} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Seleccionar tts-1" }));
    fireEvent.change(screen.getByLabelText("Voz"), { target: { value: "alloy" } });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        nodes: expect.arrayContaining([
          expect.objectContaining({
            id: "tts-1",
            data: { schemaVersion: "2026-01", provider: "openai", model: "tts-1", voice: "alloy" },
          }),
        ]),
      }),
    );

    nextCanvas = {
      ...nextCanvas,
      nodes: nextCanvas.nodes.map((node) =>
        node.id === "tts-1"
          ? { ...node, data: { schemaVersion: "2026-01", provider: "openai", model: "tts-1", voice: "alloy" } }
          : node,
      ),
    };
    rerender(<StudioEditor canvas={nextCanvas} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Seleccionar http-1" }));
    expect(screen.getByLabelText("Configuración HTTP Tool")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Método"), { target: { value: "GET" } });
    nextCanvas = {
      ...nextCanvas,
      nodes: nextCanvas.nodes.map((node) =>
        node.id === "http-1" ? { ...node, data: { schemaVersion: "2026-01", method: "GET" } } : node,
      ),
    };
    rerender(<StudioEditor canvas={nextCanvas} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Seleccionar http-1" }));
    fireEvent.change(screen.getByLabelText("URL"), { target: { value: "https://api.ejemplo.com/ping" } });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        nodes: expect.arrayContaining([
          expect.objectContaining({
            id: "http-1",
            data: { schemaVersion: "2026-01", method: "GET", url: "https://api.ejemplo.com/ping" },
          }),
        ]),
      }),
    );
  });

  it("applies OpenRouter and Ollama LLM presets into node.data", () => {
    const onChange = vi.fn();
    const canvas = {
      schemaVersion: "2026-01" as const,
      canvasId: "editor-presets",
      nodes: [{ id: "llm-1", type: "llm", position: { x: 0, y: 0 }, data: { schemaVersion: "2026-01" } }],
      edges: [],
    };
    const { rerender } = render(<StudioEditor canvas={canvas} onChange={onChange} />);

    fireEvent.click(screen.getByRole("button", { name: "Seleccionar llm-1" }));
    fireEvent.change(screen.getByLabelText("Preset LLM"), { target: { value: "openrouter" } });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        nodes: [
          expect.objectContaining({
            id: "llm-1",
            data: expect.objectContaining({
              provider: "openrouter",
              baseUrl: "https://openrouter.ai/api/v1",
              apiKeyEnvVar: "OPENROUTER_API_KEY",
              model: "openai/gpt-4.1-mini",
            }),
          }),
        ],
      }),
    );

    const afterOpenRouter = {
      ...canvas,
      nodes: [
        {
          id: "llm-1",
          type: "llm",
          position: { x: 0, y: 0 },
          data: {
            schemaVersion: "2026-01",
            provider: "openrouter",
            baseUrl: "https://openrouter.ai/api/v1",
            apiKeyEnvVar: "OPENROUTER_API_KEY",
            model: "openai/gpt-4.1-mini",
          },
        },
      ],
    };
    rerender(<StudioEditor canvas={afterOpenRouter} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Seleccionar llm-1" }));
    fireEvent.change(screen.getByLabelText("Preset LLM"), { target: { value: "ollama" } });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        nodes: [
          expect.objectContaining({
            id: "llm-1",
            data: expect.objectContaining({
              provider: "ollama",
              baseUrl: "http://host.docker.internal:11434/v1",
              apiKeyEnvVar: "OLLAMA_API_KEY",
            }),
          }),
        ],
      }),
    );
  });

  it("exposes only environment variable names for credentials, never a secret value field", () => {
    const onChange = vi.fn();
    const canvas = {
      schemaVersion: "2026-01" as const,
      canvasId: "editor-env",
      nodes: [
        { id: "llm-1", type: "llm", position: { x: 0, y: 0 }, data: { schemaVersion: "2026-01" } },
        { id: "http-1", type: "http_tool", position: { x: 40, y: 0 }, data: { schemaVersion: "2026-01" } },
      ],
      edges: [],
    };
    const { rerender } = render(<StudioEditor canvas={canvas} onChange={onChange} />);

    fireEvent.click(screen.getByRole("button", { name: "Seleccionar llm-1" }));
    expect(screen.getByLabelText("Variable de API key")).toBeTruthy();
    expect(screen.getByText(/Solo el nombre de la variable de entorno/i)).toBeTruthy();
    expect(screen.queryByLabelText(/^API key$/i)).toBeNull();
    expect(screen.queryByLabelText(/secret/i)).toBeNull();
    expect(screen.queryByLabelText(/password/i)).toBeNull();

    fireEvent.change(screen.getByLabelText("Variable de API key"), { target: { value: "OPENAI_API_KEY" } });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        nodes: expect.arrayContaining([
          expect.objectContaining({
            id: "llm-1",
            data: { schemaVersion: "2026-01", apiKeyEnvVar: "OPENAI_API_KEY" },
          }),
        ]),
      }),
    );

    const afterLlm = {
      ...canvas,
      nodes: canvas.nodes.map((node) =>
        node.id === "llm-1" ? { ...node, data: { schemaVersion: "2026-01", apiKeyEnvVar: "OPENAI_API_KEY" } } : node,
      ),
    };
    rerender(<StudioEditor canvas={afterLlm} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Seleccionar http-1" }));
    expect(screen.getByLabelText("Variable de autenticación")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Variable de autenticación"), { target: { value: "HTTP_BEARER_TOKEN" } });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        nodes: expect.arrayContaining([
          expect.objectContaining({
            id: "http-1",
            data: { schemaVersion: "2026-01", authEnvVar: "HTTP_BEARER_TOKEN" },
          }),
        ]),
      }),
    );
  });

  it("bumps canvas schemaVersion to 2026-02 when adding a control node, but not for provider nodes", () => {
    const onChange = vi.fn();
    const uuid = vi.spyOn(crypto, "randomUUID").mockReturnValue("new-if-else");
    render(<StudioEditor canvas={{ ...baseCanvas, nodes: [], edges: [] }} onChange={onChange} />);

    fireEvent.click(screen.getByRole("button", { name: "Añadir nodo If / Else" }));

    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        schemaVersion: "2026-02",
        nodes: [expect.objectContaining({ id: "new-if-else", type: "if_else" })],
      }),
    );
    uuid.mockRestore();
  });

  it("seeds a default template for text_response", () => {
    const onChange = vi.fn();
    render(<StudioEditor canvas={{ ...baseCanvas, nodes: [], edges: [] }} onChange={onChange} />);

    fireEvent.click(screen.getByRole("button", { name: "Añadir nodo Text Response" }));
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        nodes: [expect.objectContaining({ type: "text_response", data: { template: "Hola" } })],
      }),
    );
  });

  it("edits a Text Response template via the properties panel", () => {
    const onChange = vi.fn();
    const canvas = {
      schemaVersion: "2026-01" as const,
      canvasId: "editor-text-response",
      nodes: [
        {
          id: "say-1",
          type: "text_response",
          position: { x: 0, y: 0 },
          data: { template: "Hola" },
        },
      ],
      edges: [],
    };
    render(<StudioEditor canvas={canvas} onChange={onChange} />);

    fireEvent.click(screen.getByRole("button", { name: "Seleccionar say-1" }));
    expect(screen.getByLabelText("Configuración Text Response")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Plantilla"), {
      target: { value: "Menú: escribe 1 o 2" },
    });
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        nodes: [
          expect.objectContaining({
            id: "say-1",
            data: { template: "Menú: escribe 1 o 2" },
          }),
        ],
      }),
    );
  });

  it("seeds a valid default condition/value/cases shape for set_variable/if_else/switch", () => {
    const onChange = vi.fn();
    render(<StudioEditor canvas={{ ...baseCanvas, nodes: [], edges: [] }} onChange={onChange} />);

    fireEvent.click(screen.getByRole("button", { name: "Añadir nodo Set Variable" }));
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        nodes: [
          expect.objectContaining({
            type: "set_variable",
            data: { name: "variable", value: { kind: "literal", value: "" } },
          }),
        ],
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Añadir nodo Switch" }));
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        nodes: expect.arrayContaining([
          expect.objectContaining({
            type: "switch",
            data: {
              value: { kind: "reference", ref: { source: "text" } },
              cases: [{ route: "caso_a", equals: "" }],
            },
          }),
        ]),
      }),
    );
  });

  it("edits a Set Variable node's name and literal value via the properties panel", () => {
    const onChange = vi.fn();
    const canvas = {
      schemaVersion: "2026-02" as const,
      canvasId: "editor-set-variable",
      nodes: [
        {
          id: "sv-1",
          type: "set_variable",
          position: { x: 0, y: 0 },
          data: { name: "variable", value: { kind: "literal", value: "" } },
        },
      ],
      edges: [],
    };
    render(<StudioEditor canvas={canvas} onChange={onChange} />);

    fireEvent.click(screen.getByRole("button", { name: "Seleccionar sv-1" }));
    expect(screen.getByLabelText("Configuración Set Variable")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Nombre de la variable"), { target: { value: "cliente.nombre" } });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        nodes: [
          expect.objectContaining({
            id: "sv-1",
            data: { name: "cliente.nombre", value: { kind: "literal", value: "" } },
          }),
        ],
      }),
    );
  });

  it("edits an If/Else node's structured comparison condition via the properties panel", () => {
    const onChange = vi.fn();
    const canvas = {
      schemaVersion: "2026-02" as const,
      canvasId: "editor-if-else",
      nodes: [
        {
          id: "ie-1",
          type: "if_else",
          position: { x: 0, y: 0 },
          data: { condition: { op: "is_truthy", operand: { kind: "reference", ref: { source: "text" } } } },
        },
      ],
      edges: [],
    };
    render(<StudioEditor canvas={canvas} onChange={onChange} />);

    fireEvent.click(screen.getByRole("button", { name: "Seleccionar ie-1" }));
    expect(screen.getByLabelText("Configuración If / Else")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Operador"), { target: { value: "eq" } });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        nodes: [
          expect.objectContaining({
            id: "ie-1",
            data: {
              condition: {
                op: "eq",
                left: { kind: "reference", ref: { source: "text" } },
                right: { kind: "literal", value: "" },
              },
            },
          }),
        ],
      }),
    );
  });

  it("adds and removes switch cases via the properties panel", () => {
    const onChange = vi.fn();
    const canvas = {
      schemaVersion: "2026-02" as const,
      canvasId: "editor-switch",
      nodes: [
        {
          id: "sw-1",
          type: "switch",
          position: { x: 0, y: 0 },
          data: {
            value: { kind: "reference", ref: { source: "text" } },
            cases: [{ route: "caso_a", equals: "" }],
          },
        },
      ],
      edges: [],
    };
    const { rerender } = render(<StudioEditor canvas={canvas} onChange={onChange} />);

    fireEvent.click(screen.getByRole("button", { name: "Seleccionar sw-1" }));
    expect(screen.getByLabelText("Configuración Switch")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Añadir caso" }));
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        nodes: [
          expect.objectContaining({
            id: "sw-1",
            data: expect.objectContaining({
              cases: [
                { route: "caso_a", equals: "" },
                { route: "", equals: "" },
              ],
            }),
          }),
        ],
      }),
    );

    const afterAdd = {
      ...canvas,
      nodes: [
        {
          ...canvas.nodes[0],
          data: {
            ...canvas.nodes[0].data,
            cases: [
              { route: "caso_a", equals: "" },
              { route: "", equals: "" },
            ],
          },
        },
      ],
    };
    rerender(<StudioEditor canvas={afterAdd} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Seleccionar sw-1" }));
    fireEvent.click(screen.getByRole("button", { name: "Eliminar caso 1" }));
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        nodes: [
          expect.objectContaining({
            id: "sw-1",
            data: expect.objectContaining({ cases: [{ route: "", equals: "" }] }),
          }),
        ],
      }),
    );
  });
});
