# Tasks: delay-merge-nodes

## 1. Schema + registry

- [x] 1.1 `$defs` delay/fork/merge + allOf en canvas + flow.ir (2026-02)
- [x] 1.2 codegen (+ fix imports multilínea pydantic)
- [x] 1.3 Registrar nodos en `node-definitions` + tests conteo
- [x] 1.4 Fixtures válidos/inválidos

## 2. Compilers

- [x] 2.1 `canvas-compiler.ts`: excepciones fork/merge + materializar puertos
- [x] 2.2 `compiler.py`: fan-out fork + `add_edge([…], merge)` barrier
- [x] 2.3 Validar cierre fork→merge

## 3. Runtime nodes

- [x] 3.1 `execute_delay` + tests timing
- [x] 3.2 `execute_fork` / `execute_merge` identity + test integración barrier

## 4. Studio

- [x] 4.1 defaultData + CONTROL_NODE_TYPES bump 2026-02
- [x] 4.2 Forms + handles dinámicos fork/merge
- [ ] 4.3 Tests seed/form *(cubierto parcialmente por registry; seeds en defaultData)*

## 5. Docs + verify

- [x] 5.1 manual + roadmap (#2)
- [x] 5.2 Fixture `valid-fork-merge.canvas.json` + test compiler
- [x] 5.3 verify-report
