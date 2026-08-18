import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import SecretsSettingsPage from "../app/settings/secrets/page";
import { controlPlane } from "../app/lib/control-plane-client";

vi.mock("../app/lib/control-plane-client", () => ({
  controlPlane: {
    listSecrets: vi.fn(),
    upsertSecret: vi.fn(),
    deleteSecret: vi.fn(),
    logout: vi.fn(),
    isAuthenticated: vi.fn(() => true),
  },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/settings/secrets",
  useRouter: () => ({ replace: vi.fn() }),
}));

describe("SecretsSettingsPage", () => {
  beforeEach(() => {
    vi.mocked(controlPlane.listSecrets).mockResolvedValue([
      { id: "s1", name: "GEMINI_API_KEY", updatedAt: "2026-01-01T00:00:00.000Z" },
    ]);
    vi.mocked(controlPlane.upsertSecret).mockResolvedValue({
      id: "s1",
      name: "GEMINI_API_KEY",
      updatedAt: "2026-01-02T00:00:00.000Z",
    });
    vi.mocked(controlPlane.deleteSecret).mockResolvedValue(undefined);
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("lists secret names without values and upserts write-only", async () => {
    render(<SecretsSettingsPage />);
    await waitFor(() => expect(screen.getByText("GEMINI_API_KEY")).toBeTruthy());
    expect(screen.queryByText(/sk-|vault|ciphertext/i)).toBeNull();

    fireEvent.change(screen.getByLabelText("Nombre de variable"), { target: { value: "OPENAI_API_KEY" } });
    fireEvent.change(screen.getByLabelText("Valor"), { target: { value: "sk-test-never-listed" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar secreto" }));

    await waitFor(() =>
      expect(controlPlane.upsertSecret).toHaveBeenCalledWith("OPENAI_API_KEY", "sk-test-never-listed"),
    );
  });
});
