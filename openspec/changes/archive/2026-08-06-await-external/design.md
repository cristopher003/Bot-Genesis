# Design: await-external

## Approach

Sin mid-graph pause. El grafo termina el turno; la espera es **entre turnos**
(igual que multi-turno), con un contrato de plataforma explícito.

```
Turn N:  … → await_external → chat_output → END
         variables: _awaitExternal=true, _awaitToken, _awaitReason
         SessionStore.save
         RunResult.status = "waiting", awaitExternal={token,reason,nodeId?}

Turn N+1 (resume):
  POST /run { sessionId, input.text, variables: {
    "_awaitExternal": false,
    "externalResult": "…"
  }}
  merge(stored, request) → flow switch/if_else sobre flags/step
```

## Architecture decisions

| Decisión | Elección | Razón |
|----------|----------|-------|
| Pause model | Fin de turno + sesión | Evita LangGraph interrupt; alineado a multi-turn |
| Wire status | `waiting` derivado en runtime | Executor sigue `success`; semántica HTTP clara |
| Resume | Mismo `/run` | Un endpoint; sessionId + variables |
| Variables request | JSON (no solo string) | `_awaitExternal: false` tipado; payloads ricos |
| Message | `config.message` opcional | Handoff visible al usuario sin nodo extra |
| Token | UUID por invocación | Correlación ops/CRM |

## Reserved variables

| Key | Tipo | Rol |
|-----|------|-----|
| `_awaitExternal` | boolean | `true` → waiting; resume con `false` |
| `_awaitReason` | string | Motivo (`config.reason`, plantillable) |
| `_awaitToken` | string | Id de espera |
| `_awaitNodeId` | string | Id del nodo |

## Config

```ts
type AwaitExternalConfig = {
  reason: string;      // minLength 1; plantillas {{…}}
  message?: string;    // opcional → current_text
};
```

Ports: `in` → `out` (categoría logic).

## Non-goals

Consola HITL, Redis, `/resume` alias, OCR.
