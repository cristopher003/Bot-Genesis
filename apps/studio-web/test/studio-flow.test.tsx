import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Canvas } from "@bot-genesis/flow-schema";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  login: vi.fn(),
  projects: vi.fn(),
  versions: vi.fn(),
  draft: vi.fn(),
  saveDraft: vi.fn(),
  runDraft: vi.fn(),
  publishDraft: vi.fn(),
  exportVersion: vi.fn(),
  importBundle: vi.fn(),
  pluginsCatalog: vi.fn(),
  listDraftWaitingSessions: vi.fn(),
  replace: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ botId: "bot-1", projectId: "project-1" }),
  useRouter: () => ({ replace: mocks.replace }),
  usePathname: () => "/projects",
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: { children: ReactNode; href: string }) => <a href={href} {...props}>{children}</a>,
}));

vi.mock("../app/lib/control-plane-client", () => {
  class ControlPlaneError extends Error {
    constructor(message: string, readonly status: number, readonly body?: unknown) {
      super(message);
    }
  }
  return {
    ControlPlaneError,
    controlPlane: {
      login: mocks.login,
      projects: mocks.projects,
      versions: mocks.versions,
      draft: mocks.draft,
      saveDraft: mocks.saveDraft,
      runDraft: mocks.runDraft,
      publishDraft: mocks.publishDraft,
      exportVersion: mocks.exportVersion,
      importBundle: mocks.importBundle,
      pluginsCatalog: mocks.pluginsCatalog,
      listDraftWaitingSessions: mocks.listDraftWaitingSessions,
      logout: vi.fn(),
    },
  };
});

vi.mock("../app/components/studio/StudioEditor", () => ({
  StudioEditor: ({ canvas, onChange }: { canvas: Canvas; onChange: (canvas: Canvas) => void }) => (
    <>
      <button onClick={() => onChange({ ...canvas, canvasId: `${canvas.canvasId}-edited` })}>Editar Canvas</button>
      <button
        onClick={() =>
          onChange({
            schemaVersion: "2026-02",
            canvasId: canvas.canvasId,
            nodes: [
              { id: "input", type: "chat_input", position: { x: 0, y: 0 }, data: {} },
              {
                id: "branch",
                type: "if_else",
                position: { x: 100, y: 0 },
                data: { condition: { op: "is_truthy", operand: { kind: "reference", ref: { source: "text" } } } },
              },
              { id: "output", type: "chat_output", position: { x: 200, y: 0 }, data: {} },
            ],
            edges: [
              { id: "e1", source: "input", sourceHandle: "text", target: "branch", targetHandle: "in" },
              { id: "e2", source: "branch", sourceHandle: "true", target: "output", targetHandle: "response" },
              // "false" route deliberately left unconnected — the compiler rejects this.
            ],
          })
        }
      >
        Producir canvas inválido
      </button>
    </>
  ),
}));

import { ControlPlaneError } from "../app/lib/control-plane-client";
import LoginPage from "../app/login/page";
import ProjectsPage from "../app/projects/page";
import BotStudioPage from "../app/projects/[projectId]/bots/[botId]/page";

const canvas: Canvas = {
  schemaVersion: "2026-01",
  canvasId: "canvas-1",
  nodes: [
    { id: "input", type: "chat_input", position: { x: 0, y: 0 }, data: {} },
    { id: "output", type: "chat_output", position: { x: 100, y: 0 }, data: {} },
  ],
  edges: [{ id: "edge", source: "input", sourceHandle: "text", target: "output", targetHandle: "response" }],
};

const version = {
  id: "version-1",
  version: "0.0.1",
  canvas,
  flowIr: {
    schemaVersion: "2026-01" as const,
    flowId: "bot-1",
    version: "0.0.1",
    nodes: [
      { id: "input", type: "chat_input" as const, config: {}, inputs: [], outputs: ["text"] },
      { id: "output", type: "chat_output" as const, config: {}, inputs: ["response"], outputs: [] },
    ],
    edges: [{ from: { node: "input", port: "text" }, to: { node: "output", port: "response" } }],
  },
};

const draft = {
  id: "draft-1",
  botId: "bot-1",
  schemaVersion: "2026-01",
  canvas,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

function setup({
  versions = [version],
  storedDraft = null as typeof draft | null,
}: { versions?: Array<typeof version>; storedDraft?: typeof draft | null } = {}) {
  mocks.versions.mockResolvedValue({ items: versions });
  mocks.draft.mockResolvedValue(storedDraft);
  mocks.pluginsCatalog.mockResolvedValue({ items: [] });
  mocks.listDraftWaitingSessions.mockResolvedValue({ items: [] });
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Studio UI flow (draft-first playground)", () => {
  it("logs in and navigates to a project", async () => {
    mocks.login.mockResolvedValue({ accessToken: "token" });
    const { unmount: unmountLogin } = render(<LoginPage />);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "user@example.com" } });
    fireEvent.change(screen.getByLabelText("Contraseña"), { target: { value: "password" } });
    fireEvent.submit(screen.getByRole("button", { name: "Iniciar sesión" }).closest("form")!);
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/projects"));
    unmountLogin();

    mocks.projects.mockResolvedValue({ items: [{ id: "project-1", name: "Proyecto Uno" }] });
    const { unmount: unmountProjects } = render(<ProjectsPage />);
    expect((await screen.findByRole("link", { name: "Proyecto Uno" })).getAttribute("href")).toBe("/projects/project-1");
    unmountProjects();
  });

  it("loads with no stored draft, falls back to the latest version's canvas, and shows the draft view by default", async () => {
    setup({ versions: [version], storedDraft: null });
    render(<BotStudioPage />);

    await screen.findByRole("button", { name: "0.0.1" });
    expect(screen.getByRole("button", { name: "Borrador" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("Borrador nuevo")).toBeTruthy();
  });

  it("loads an existing stored draft and shows it as synchronized", async () => {
    setup({ versions: [version], storedDraft: draft });
    render(<BotStudioPage />);

    await screen.findByRole("button", { name: "0.0.1" });
    expect(screen.getByText("Borrador sincronizado")).toBeTruthy();
  });

  it("autosaves the draft 900ms after an edit, then runs it against the draft/run endpoint", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    setup({ versions: [version], storedDraft: draft });
    mocks.saveDraft.mockResolvedValue({ ...draft, canvas: { ...canvas, canvasId: "canvas-1-edited" } });
    mocks.runDraft.mockResolvedValue({ schemaVersion: "2026-01", sessionId: "s1", status: "success", output: { text: "respuesta" } });

    render(<BotStudioPage />);
    await screen.findByRole("button", { name: "0.0.1" });

    fireEvent.click(screen.getByRole("button", { name: "Editar Canvas" }));
    expect(screen.getByText("Guardando borrador…")).toBeTruthy();

    await vi.advanceTimersByTimeAsync(900);
    await waitFor(() => expect(mocks.saveDraft).toHaveBeenCalledWith("bot-1", expect.objectContaining({ canvasId: "canvas-1-edited" })));
    vi.useRealTimers();

    await waitFor(() => expect(screen.getByText("Borrador sincronizado")).toBeTruthy());

    fireEvent.change(screen.getByLabelText("Mensaje de prueba"), { target: { value: "hola" } });
    fireEvent.click(screen.getByRole("button", { name: "Ejecutar borrador" }));

    await waitFor(() =>
      expect(mocks.runDraft).toHaveBeenCalledWith("bot-1", "hola", expect.objectContaining({ sessionId: expect.any(String) })),
    );
    expect((await screen.findByText("respuesta")).textContent).toContain("respuesta");
  });

  it("runs the draft with attachment metadata when only a file is selected", async () => {
    setup({ versions: [version], storedDraft: draft });
    mocks.runDraft.mockResolvedValue({
      schemaVersion: "2026-01",
      sessionId: "s1",
      status: "success",
      output: { text: "recibido" },
    });

    render(<BotStudioPage />);
    await screen.findByRole("button", { name: "0.0.1" });

    const file = new File(["%PDF"], "cv.pdf", { type: "application/pdf" });
    fireEvent.change(screen.getByLabelText(/Adjuntos \(metadata\)/), { target: { files: [file] } });
    expect(screen.getByText(/cv\.pdf/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Ejecutar borrador" }));

    await waitFor(() =>
      expect(mocks.runDraft).toHaveBeenCalledWith(
        "bot-1",
        "cv.pdf",
        expect.objectContaining({
          sessionId: expect.any(String),
          attachments: [
            expect.objectContaining({
              mimeType: "application/pdf",
              filename: "cv.pdf",
              sizeBytes: 4,
              source: "inline",
            }),
          ],
        }),
      ),
    );
    expect((await screen.findByText("recibido")).textContent).toContain("recibido");
  });

  it("blocks saving a canvas with an unconnected if_else route and never calls the save API", async () => {
    setup({ versions: [version], storedDraft: draft });

    render(<BotStudioPage />);
    await screen.findByRole("button", { name: "0.0.1" });

    fireEvent.click(screen.getByRole("button", { name: "Producir canvas inválido" }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar borrador" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("No se puede guardar");
    expect(alert.textContent).toContain("branch");
    expect(mocks.saveDraft).not.toHaveBeenCalled();
  });

  it("publishes the draft as a new immutable BotVersion and selects it", async () => {
    setup({ versions: [], storedDraft: draft });
    mocks.publishDraft.mockResolvedValue({ ...version, id: "version-2", version: "0.0.1" });

    render(<BotStudioPage />);
    await screen.findByRole("button", { name: "Borrador" });

    fireEvent.click(screen.getByRole("button", { name: "Publicar nueva versión" }));

    await waitFor(() => expect(mocks.publishDraft).toHaveBeenCalledWith("bot-1"));
    expect((await screen.findByRole("alert")).textContent).toContain("Publicado como 0.0.1");
    expect(screen.getByRole("button", { name: "0.0.1" })).toBeTruthy();
  });

  it("reports a publish error and keeps the draft view editable", async () => {
    setup({ versions: [], storedDraft: draft });
    mocks.publishDraft.mockRejectedValue(new Error("red caída"));

    render(<BotStudioPage />);
    await screen.findByRole("button", { name: "Borrador" });

    fireEvent.click(screen.getByRole("button", { name: "Publicar nueva versión" }));

    expect((await screen.findByRole("alert")).textContent).toContain("red caída");
    expect((screen.getByRole("button", { name: /Publicar/ }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("switches to a published version, blocks direct edits, and offers copying it back into the draft", async () => {
    setup({ versions: [version], storedDraft: draft });
    render(<BotStudioPage />);
    await screen.findByRole("button", { name: "0.0.1" });

    fireEvent.click(screen.getByRole("button", { name: "0.0.1" }));
    expect(screen.getByText(/Versión publicada 0\.0\.1/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Editar Canvas" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Copia esta versión al borrador");

    fireEvent.click(screen.getByRole("button", { name: "Copiar versión al borrador" }));
    expect(screen.getByRole("button", { name: "Borrador" }).getAttribute("aria-pressed")).toBe("true");
    expect((await screen.findByRole("alert")).textContent).toContain("copiada al borrador");
  });

  it("renders status, output.text, nodeTraces, variables and route, with raw JSON/traceId collapsed in details", async () => {
    setup({ versions: [version], storedDraft: draft });
    mocks.runDraft.mockResolvedValue({
      schemaVersion: "2026-01",
      sessionId: "s1",
      status: "success",
      output: { text: "hola desde el flujo" },
      traceId: "463d8ff6055c7476616edad29fb4df28",
      nodeTraces: [{ nodeId: "input", output: "hola" }],
      variables: { userName: "Ana" },
      route: "path-a",
    });

    render(<BotStudioPage />);
    await screen.findByRole("button", { name: "0.0.1" });

    fireEvent.change(screen.getByLabelText("Mensaje de prueba"), { target: { value: "hola" } });
    fireEvent.click(screen.getByRole("button", { name: "Ejecutar borrador" }));

    await waitFor(() => expect(mocks.runDraft).toHaveBeenCalled());

    expect((await screen.findByText(/Estado: success/)).textContent).toContain("success");
    expect(screen.getByText("hola desde el flujo")).toBeTruthy();
    const trace = screen.getByLabelText("Recorrido de nodos");
    expect(trace.textContent).toContain("input");
    expect(screen.getByText(/^Variables:/).parentElement?.textContent).toContain("Ana");
    expect(screen.getByText(/^Ruta:/).parentElement?.textContent).toContain("path-a");

    const details = screen.getByText(/Detalles técnicos/).closest("details") as HTMLDetailsElement;
    expect(details).toBeTruthy();
    expect(details.open).toBe(false);
    expect(details.textContent).toContain("463d8ff6055c7476616edad29fb4df28");
    expect(details.textContent).toContain("nodeTraces");
  });

  it("shows the error message when the draft run fails without a successful output", async () => {
    setup({ versions: [version], storedDraft: draft });
    mocks.runDraft.mockResolvedValue({
      schemaVersion: "2026-01",
      sessionId: "s1",
      status: "error",
      error: "El proveedor LLM no respondió",
    });

    render(<BotStudioPage />);
    await screen.findByRole("button", { name: "0.0.1" });

    fireEvent.change(screen.getByLabelText("Mensaje de prueba"), { target: { value: "hola" } });
    fireEvent.click(screen.getByRole("button", { name: "Ejecutar borrador" }));

    await waitFor(() => expect(mocks.runDraft).toHaveBeenCalled());
    expect((await screen.findByText(/Estado: error/)).textContent).toContain("error");
    expect(screen.getByText("El proveedor LLM no respondió")).toBeTruthy();
  });

  it("reports a run error via the alert region and re-enables the run button", async () => {
    setup({ versions: [version], storedDraft: draft });
    mocks.runDraft.mockRejectedValue(new Error("runtime caído"));

    render(<BotStudioPage />);
    await screen.findByRole("button", { name: "0.0.1" });

    fireEvent.change(screen.getByLabelText("Mensaje de prueba"), { target: { value: "hola" } });
    fireEvent.click(screen.getByRole("button", { name: "Ejecutar borrador" }));

    expect((await screen.findByRole("alert")).textContent).toContain("runtime caído");
    expect((screen.getByRole("button", { name: "Ejecutar borrador" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("exports the selected persisted version as a downloadable bundle", async () => {
    setup({ versions: [version], storedDraft: draft });
    mocks.exportVersion.mockResolvedValue(new Blob(["PK"], { type: "application/zip" }));
    const click = vi.fn();
    const createObjectURL = vi.fn(() => "blob:bundle");
    const revokeObjectURL = vi.fn();
    vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });
    const originalCreate = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
      const el = originalCreate(tag);
      if (tag === "a") el.click = click;
      return el;
    });

    render(<BotStudioPage />);
    await screen.findByRole("button", { name: "0.0.1" });
    fireEvent.click(screen.getByRole("button", { name: "Exportar versión" }));

    await waitFor(() => expect(mocks.exportVersion).toHaveBeenCalledWith("bot-1", "0.0.1"));
    expect(click).toHaveBeenCalled();
    expect((await screen.findByRole("alert")).textContent).toContain("Exportado 0.0.1");
  });

  it("imports a valid bundle and selects the new server version", async () => {
    const imported = { ...version, id: "version-3", version: "0.0.3" };
    setup({ versions: [version], storedDraft: draft });
    mocks.importBundle.mockResolvedValue(imported);
    render(<BotStudioPage />);
    await screen.findByRole("button", { name: "0.0.1" });

    const file = new File(["PK"], "bundle.zip", { type: "application/zip" });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => expect(mocks.importBundle).toHaveBeenCalledTimes(1));
    expect((await screen.findByRole("alert")).textContent).toContain("Importado como 0.0.3");
    expect(screen.getByRole("button", { name: "0.0.3" })).toBeTruthy();
  });

  it("shows HITL resume panel on waiting and resumes with sessionId + variables", async () => {
    setup({ versions: [version], storedDraft: draft });
    mocks.runDraft
      .mockResolvedValueOnce({
        schemaVersion: "2026-01",
        sessionId: "sess-wait",
        status: "waiting",
        output: { text: "Un agente continuará contigo." },
        awaitExternal: { token: "tok-1", reason: "human_review", nodeId: "await1" },
      })
      .mockResolvedValueOnce({
        schemaVersion: "2026-01",
        sessionId: "sess-wait",
        status: "success",
        output: { text: "reanudado" },
      });

    render(<BotStudioPage />);
    await screen.findByRole("button", { name: "0.0.1" });

    fireEvent.change(screen.getByLabelText("Mensaje de prueba"), { target: { value: "necesito ayuda" } });
    fireEvent.click(screen.getByRole("button", { name: "Ejecutar borrador" }));

    await screen.findByTestId("hitl-resume-panel");
    expect(screen.getByText(/Estado: waiting/)).toBeTruthy();
    expect(screen.getByText((_, element) => element?.textContent === "Await: human_review · token tok-1")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Reanudar espera externa" }));

    await waitFor(() => expect(mocks.runDraft).toHaveBeenCalledTimes(2));
    expect(mocks.runDraft).toHaveBeenLastCalledWith(
      "bot-1",
      "continuar",
      expect.objectContaining({
        sessionId: expect.any(String),
        variables: expect.objectContaining({ _awaitExternal: false }),
      }),
    );
    expect(await screen.findByText(/Estado: success/)).toBeTruthy();
    expect(screen.getByText("reanudado")).toBeTruthy();
  });

  it("selects a waiting session from the HITL queue and resumes that sessionId", async () => {
    setup({ versions: [version], storedDraft: draft });
    mocks.listDraftWaitingSessions.mockResolvedValue({
      items: [
        {
          sessionId: "sess-queued-aaa",
          reason: "human_review",
          token: "tok-q",
          updatedAt: 1_700_000_000,
        },
      ],
    });
    mocks.runDraft.mockResolvedValue({
      schemaVersion: "2026-01",
      sessionId: "sess-queued-aaa",
      status: "success",
      output: { text: "ok cola" },
    });

    render(<BotStudioPage />);
    await screen.findByTestId("hitl-waiting-queue");
    fireEvent.click(await screen.findByRole("button", { name: /Seleccionar sesión waiting sess-queued-aaa/ }));
    await screen.findByTestId("hitl-resume-panel");
    fireEvent.click(screen.getByRole("button", { name: "Reanudar espera externa" }));

    await waitFor(() => expect(mocks.runDraft).toHaveBeenCalled());
    expect(mocks.runDraft).toHaveBeenLastCalledWith(
      "bot-1",
      "continuar",
      expect.objectContaining({
        sessionId: "sess-queued-aaa",
        variables: expect.objectContaining({ _awaitExternal: false }),
      }),
    );
    expect(await screen.findByText("ok cola")).toBeTruthy();
  });

  it("keeps the previous selection when import returns diagnostics", async () => {
    setup({ versions: [version], storedDraft: draft });
    mocks.importBundle.mockRejectedValue(
      new ControlPlaneError("Invalid bundle", 400, {
        message: "Secret or credential value is not allowed",
        field: "flowIr.nodes[0].config.apiKey",
        details: [{ message: "Secret or credential value is not allowed", field: "flowIr.nodes[0].config.apiKey" }],
      }),
    );
    render(<BotStudioPage />);
    await screen.findByRole("button", { name: "0.0.1" });

    const file = new File(["bad"], "bad.zip", { type: "application/zip" });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => expect(mocks.importBundle).toHaveBeenCalledTimes(1));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Secret or credential value is not allowed");
    expect(alert.textContent).toContain("flowIr.nodes[0].config.apiKey");
    expect(screen.queryByRole("button", { name: /0\.0\.[2-9]/ })).toBeNull();
  });
});
