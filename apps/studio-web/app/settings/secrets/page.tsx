"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";

import { StudioShell } from "../../components/StudioShell";
import { controlPlane, type OrganizationSecretMeta } from "../../lib/control-plane-client";

const NAME_PATTERN = /^[A-Z_][A-Z0-9_]*$/;

export default function SecretsSettingsPage() {
  const [secrets, setSecrets] = useState<OrganizationSecretMeta[]>([]);
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const [value, setValue] = useState("");

  const reload = useCallback(async () => {
    setLoading(true);
    setError(undefined);
    try {
      setSecrets(await controlPlane.listSecrets());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudieron cargar los secretos");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!NAME_PATTERN.test(trimmedName)) {
      setError("El nombre debe ser un identificador de variable (ej. GEMINI_API_KEY).");
      return;
    }
    if (!value) {
      setError("El valor no puede estar vacío.");
      return;
    }
    setSaving(true);
    setError(undefined);
    try {
      await controlPlane.upsertSecret(trimmedName, value);
      setName("");
      setValue("");
      await reload();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo guardar el secreto");
    } finally {
      setSaving(false);
    }
  }

  async function onDelete(secretName: string) {
    setError(undefined);
    try {
      await controlPlane.deleteSecret(secretName);
      await reload();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo eliminar el secreto");
    }
  }

  return (
    <StudioShell crumbs={["Ajustes", "Secretos"]}>
      <main id="main-content" className="page">
        <div className="page-header">
          <div>
            <p className="eyebrow">Organización</p>
            <h1>Secretos</h1>
            <p className="muted">
              Guarda API keys para el playground. En los nodos solo usas el nombre de la variable
              (ej. GEMINI_API_KEY). Los valores nunca se muestran después de guardar ni viajan en el
              export.
            </p>
          </div>
        </div>

        <p className="sr-only" aria-live="polite">
          {loading ? "Cargando secretos" : ""}
        </p>
        {error ? (
          <p className="feedback error" role="alert">
            {error}
          </p>
        ) : null}

        <form className="card" onSubmit={onSubmit} aria-labelledby="secrets-form-title">
          <h2 id="secrets-form-title">Añadir o actualizar</h2>
          <label className="field" htmlFor="secret-name">
            Nombre de variable
            <input
              id="secret-name"
              name="name"
              value={name}
              onChange={(event) => setName(event.target.value.toUpperCase())}
              placeholder="GEMINI_API_KEY"
              autoComplete="off"
              required
              pattern="^[A-Z_][A-Z0-9_]*$"
            />
          </label>
          <label className="field" htmlFor="secret-value">
            Valor
            <input
              id="secret-value"
              name="value"
              type="password"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              autoComplete="new-password"
              required
            />
          </label>
          <div className="dialog-actions">
            <button className="button" type="submit" disabled={saving}>
              {saving ? "Guardando…" : "Guardar secreto"}
            </button>
          </div>
        </form>

        <section aria-labelledby="secrets-list-title" style={{ marginTop: "1.5rem" }}>
          <h2 id="secrets-list-title">Guardados</h2>
          {loading ? (
            <p className="muted">Cargando…</p>
          ) : secrets.length === 0 ? (
            <p className="muted">Aún no hay secretos. Añade uno para usarlo en el playground.</p>
          ) : (
            <ul className="list" aria-label="Secretos de la organización">
              {secrets.map((secret) => (
                <li key={secret.id} className="card" style={{ display: "flex", justifyContent: "space-between", gap: "1rem", alignItems: "center" }}>
                  <div>
                    <strong>{secret.name}</strong>
                    <p className="muted">Actualizado {new Date(secret.updatedAt).toLocaleString()}</p>
                  </div>
                  <button className="button ghost" type="button" onClick={() => void onDelete(secret.name)}>
                    Eliminar
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </StudioShell>
  );
}
