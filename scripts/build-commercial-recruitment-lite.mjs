/**
 * Builds canvas.json + flow.ir.json for commercial-recruitment-lite.
 * Run from repo root: node scripts/build-commercial-recruitment-lite.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { compileCanvas } from "../packages/flow-schema/dist/canvas-compiler.js";
import { createDefaultNodeRegistry } from "../packages/node-definitions/dist/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(__dirname, "../examples/commercial-recruitment-lite");

const refStep = { kind: "reference", ref: { source: "variables", path: "step" } };
const refInput = { kind: "reference", ref: { source: "input" } };

let eid = 0;
const nodes = [];
const edges = [];

function add(node) {
  nodes.push(node);
  return node.id;
}

function link(source, sourceHandle, target, targetHandle) {
  edges.push({
    id: `e${++eid}`,
    source,
    sourceHandle,
    target,
    targetHandle,
  });
}

function setVar(id, name, value, x, y) {
  return add({ id, type: "set_variable", position: { x, y }, data: { name, value } });
}

function text(id, template, x, y) {
  return add({ id, type: "text_response", position: { x, y }, data: { template } });
}

function channel(id, messages, x, y) {
  return add({ id, type: "channel_response", position: { x, y }, data: { messages } });
}

function output(id, x, y) {
  return add({ id, type: "chat_output", position: { x, y }, data: {} });
}

function buttons(body, items) {
  return [
    {
      kind: "interactive",
      interactiveType: "button",
      body,
      action: { buttons: items },
    },
  ];
}

function chainSetTextOut(fromId, fromPort, setId, stepValue, textId, template, outId, y) {
  setVar(setId, "step", { kind: "literal", value: stepValue }, 600, y);
  text(textId, template, 800, y);
  output(outId, 1000, y);
  link(fromId, fromPort, setId, "in");
  link(setId, "out", textId, "text");
  link(textId, "text", outId, "response");
}

function chainSetChannelOut(fromId, fromPort, setId, stepValue, chId, messages, outId, y) {
  setVar(setId, "step", { kind: "literal", value: stepValue }, 600, y);
  channel(chId, messages, 800, y);
  output(outId, 1000, y);
  link(fromId, fromPort, setId, "in");
  link(setId, "out", chId, "text");
  link(chId, "text", outId, "response");
}

function chainEnd(fromId, fromPort, setId, textId, template, outId, y) {
  setVar(setId, "_endSession", { kind: "literal", value: true }, 600, y);
  text(textId, template, 800, y);
  output(outId, 1000, y);
  link(fromId, fromPort, setId, "in");
  link(setId, "out", textId, "text");
  link(textId, "text", outId, "response");
}

add({ id: "input", type: "chat_input", position: { x: 0, y: 0 }, data: {} });
add({
  id: "router",
  type: "switch",
  position: { x: 200, y: 0 },
  data: {
    value: refStep,
    cases: [
      { route: "menu", equals: "menu" },
      { route: "consent", equals: "consent" },
      { route: "company", equals: "company" },
      { route: "province", equals: "province" },
      { route: "area", equals: "area" },
      { route: "vacancy_list", equals: "vacancy_list" },
      { route: "vacancy_detail", equals: "vacancy_detail" },
      { route: "cv_upload", equals: "cv_upload" },
      { route: "collect_name", equals: "collect_name" },
      { route: "confirmation", equals: "confirmation" },
    ],
  },
});
link("input", "text", "router", "in");

// default → start menu
chainSetChannelOut(
  "router",
  "default",
  "set_menu",
  "menu",
  "say_menu",
  buttons("Hola. Soy el asistente de empleo (demo Genesis / paridad Talent-lite). ¿Qué deseas hacer?", [
    { id: "opt_jobs", title: "Buscar empleo" },
    { id: "opt_exit", title: "Salir" },
  ]),
  "out_menu",
  400,
);

// menu step
add({
  id: "menu_switch",
  type: "switch",
  position: { x: 400, y: 200 },
  data: {
    value: refInput,
    cases: [
      { route: "jobs", equals: "opt_jobs" },
      { route: "exit", equals: "opt_exit" },
    ],
  },
});
link("router", "menu", "menu_switch", "in");
chainSetChannelOut(
  "menu_switch",
  "jobs",
  "set_consent",
  "consent",
  "say_consent",
  buttons("Para continuar necesitamos tu consentimiento para tratar tus datos con fines de postulación.", [
    { id: "consent_yes", title: "Acepto" },
    { id: "consent_no", title: "No acepto" },
  ]),
  "out_consent",
  140,
);
chainEnd(
  "menu_switch",
  "exit",
  "end_menu_exit",
  "bye_menu_exit",
  "¡Hasta pronto!",
  "out_menu_exit",
  260,
);
chainSetChannelOut(
  "menu_switch",
  "default",
  "set_menu_again",
  "menu",
  "say_menu_again",
  buttons("No entendí. Elige una opción:", [
    { id: "opt_jobs", title: "Buscar empleo" },
    { id: "opt_exit", title: "Salir" },
  ]),
  "out_menu_again",
  320,
);

// consent
add({
  id: "consent_switch",
  type: "switch",
  position: { x: 400, y: -40 },
  data: {
    value: refInput,
    cases: [
      { route: "yes", equals: "consent_yes" },
      { route: "no", equals: "consent_no" },
    ],
  },
});
link("router", "consent", "consent_switch", "in");
chainSetTextOut(
  "consent_switch",
  "yes",
  "set_company",
  "company",
  "ask_company",
  "Gracias. ¿En qué empresa o grupo quieres trabajar? (escribe el nombre)",
  "out_ask_company",
  -80,
);
chainEnd(
  "consent_switch",
  "no",
  "end_consent_no",
  "bye_consent_no",
  "Entendido. No guardaremos tu postulación. ¡Hasta pronto!",
  "out_consent_no",
  0,
);
chainSetChannelOut(
  "consent_switch",
  "default",
  "set_consent_again",
  "consent",
  "say_consent_again",
  buttons("Responde con los botones de consentimiento:", [
    { id: "consent_yes", title: "Acepto" },
    { id: "consent_no", title: "No acepto" },
  ]),
  "out_consent_again",
  40,
);

// company → province
setVar("save_company", "company", refInput, 400, -200);
setVar("set_province", "step", { kind: "literal", value: "province" }, 600, -200);
text("ask_province", "Empresa: {{variables.company}}. ¿En qué provincia buscas?", 800, -200);
output("out_province", 1000, -200);
link("router", "company", "save_company", "in");
link("save_company", "out", "set_province", "in");
link("set_province", "out", "ask_province", "text");
link("ask_province", "text", "out_province", "response");

// province → area
setVar("save_province", "province", refInput, 400, -320);
setVar("set_area", "step", { kind: "literal", value: "area" }, 600, -320);
text(
  "ask_area",
  "Provincia: {{variables.province}}. ¿Qué área te interesa? (ej. ventas, IT)",
  800,
  -320,
);
output("out_area", 1000, -320);
link("router", "province", "save_province", "in");
link("save_province", "out", "set_area", "in");
link("set_area", "out", "ask_area", "text");
link("ask_area", "text", "out_area", "response");

// area → vacancy list
setVar("save_area", "area", refInput, 400, -440);
setVar("set_vac_list", "step", { kind: "literal", value: "vacancy_list" }, 600, -440);
channel(
  "say_vacs",
  buttons(
    "Vacantes demo para {{variables.area}} en {{variables.province}} ({{variables.company}}):",
    [
      { id: "vac_1", title: "Asesor comercial" },
      { id: "vac_2", title: "Soporte IT" },
      { id: "vac_3", title: "Operario log." },
    ],
  ),
  800,
  -440,
);
output("out_vacs", 1000, -440);
link("router", "area", "save_area", "in");
link("save_area", "out", "set_vac_list", "in");
link("set_vac_list", "out", "say_vacs", "text");
link("say_vacs", "text", "out_vacs", "response");

// vacancy_list
add({
  id: "vac_switch",
  type: "switch",
  position: { x: 400, y: -580 },
  data: {
    value: refInput,
    cases: [
      { route: "v1", equals: "vac_1" },
      { route: "v2", equals: "vac_2" },
      { route: "v3", equals: "vac_3" },
    ],
  },
});
link("router", "vacancy_list", "vac_switch", "in");

function vacPick(route, vacId, title, y) {
  setVar(`save_id_${route}`, "vacancyId", { kind: "literal", value: vacId }, 560, y);
  setVar(`save_title_${route}`, "vacancyTitle", { kind: "literal", value: title }, 720, y);
  setVar(`set_detail_${route}`, "step", { kind: "literal", value: "vacancy_detail" }, 880, y);
  channel(
    `say_detail_${route}`,
    buttons("Detalle: {{variables.vacancyTitle}} ({{variables.vacancyId}}). ¿Postular?", [
      { id: "apply_yes", title: "Postular" },
      { id: "apply_back", title: "Otra vacante" },
    ]),
    1040,
    y,
  );
  output(`out_detail_${route}`, 1240, y);
  link("vac_switch", route, `save_id_${route}`, "in");
  link(`save_id_${route}`, "out", `save_title_${route}`, "in");
  link(`save_title_${route}`, "out", `set_detail_${route}`, "in");
  link(`set_detail_${route}`, "out", `say_detail_${route}`, "text");
  link(`say_detail_${route}`, "text", `out_detail_${route}`, "response");
}

vacPick("v1", "vac_1", "Asesor comercial", -640);
vacPick("v2", "vac_2", "Soporte IT", -580);
vacPick("v3", "vac_3", "Operario logístico", -520);
chainSetChannelOut(
  "vac_switch",
  "default",
  "set_vac_again",
  "vacancy_list",
  "say_vac_again",
  buttons("Elige una vacante con los botones:", [
    { id: "vac_1", title: "Asesor comercial" },
    { id: "vac_2", title: "Soporte IT" },
    { id: "vac_3", title: "Operario log." },
  ]),
  "out_vac_again",
  -480,
);

// vacancy_detail
add({
  id: "detail_switch",
  type: "switch",
  position: { x: 400, y: -760 },
  data: {
    value: refInput,
    cases: [
      { route: "apply", equals: "apply_yes" },
      { route: "back", equals: "apply_back" },
    ],
  },
});
link("router", "vacancy_detail", "detail_switch", "in");
chainSetTextOut(
  "detail_switch",
  "apply",
  "set_cv",
  "cv_upload",
  "ask_cv",
  "Envía tu CV (PDF) por el chat o escribe el nombre del archivo.",
  "out_cv",
  -820,
);
chainSetChannelOut(
  "detail_switch",
  "back",
  "set_back_list",
  "vacancy_list",
  "say_back_list",
  buttons("Elige otra vacante:", [
    { id: "vac_1", title: "Asesor comercial" },
    { id: "vac_2", title: "Soporte IT" },
    { id: "vac_3", title: "Operario log." },
  ]),
  "out_back_list",
  -720,
);
text("detail_hint", "Usa Postular u Otra vacante.", 600, -680);
output("out_detail_hint", 800, -680);
link("detail_switch", "default", "detail_hint", "text");
link("detail_hint", "text", "out_detail_hint", "response");

// cv_upload
setVar("save_cv", "cvRef", refInput, 400, -920);
setVar("set_name", "step", { kind: "literal", value: "collect_name" }, 600, -920);
text("ask_name", "CV recibido (ref: {{variables.cvRef}}). ¿Cuál es tu nombre completo?", 800, -920);
output("out_name", 1000, -920);
link("router", "cv_upload", "save_cv", "in");
link("save_cv", "out", "set_name", "in");
link("set_name", "out", "ask_name", "text");
link("ask_name", "text", "out_name", "response");

// collect_name
setVar("save_name", "fullName", refInput, 400, -1040);
setVar("set_confirm", "step", { kind: "literal", value: "confirmation" }, 600, -1040);
channel(
  "say_confirm",
  buttons(
    "Confirma tu postulación:\n• Nombre: {{variables.fullName}}\n• Empresa: {{variables.company}}\n• Provincia: {{variables.province}}\n• Área: {{variables.area}}\n• Vacante: {{variables.vacancyTitle}}\n• CV: {{variables.cvRef}}",
    [
      { id: "confirm_yes", title: "Confirmar" },
      { id: "confirm_no", title: "Cancelar" },
    ],
  ),
  800,
  -1040,
);
output("out_confirm", 1000, -1040);
link("router", "collect_name", "save_name", "in");
link("save_name", "out", "set_confirm", "in");
link("set_confirm", "out", "say_confirm", "text");
link("say_confirm", "text", "out_confirm", "response");

// confirmation
add({
  id: "confirm_switch",
  type: "switch",
  position: { x: 400, y: -1160 },
  data: {
    value: refInput,
    cases: [
      { route: "ok", equals: "confirm_yes" },
      { route: "ko", equals: "confirm_no" },
    ],
  },
});
link("router", "confirmation", "confirm_switch", "in");
chainEnd(
  "confirm_switch",
  "ok",
  "end_ok",
  "say_done",
  "¡Listo {{variables.fullName}}! Postulación demo a {{variables.vacancyTitle}} registrada. En producción, un http_tool enviaría esto a tu API (p. ej. Talent Room).",
  "out_done",
  -1220,
);
chainEnd(
  "confirm_switch",
  "ko",
  "end_ko",
  "say_cancel",
  "Postulación cancelada. Escribe de nuevo para reiniciar.",
  "out_cancel",
  -1120,
);
text("confirm_hint", "Pulsa Confirmar o Cancelar.", 600, -1080);
output("out_confirm_hint", 800, -1080);
link("confirm_switch", "default", "confirm_hint", "text");
link("confirm_hint", "text", "out_confirm_hint", "response");

const canvas = {
  schemaVersion: "2026-02",
  canvasId: "commercial-recruitment-lite",
  nodes,
  edges,
};

const ir = compileCanvas(canvas, {
  registry: createDefaultNodeRegistry(),
  flowId: "commercial-recruitment-lite",
  version: "0.1.0",
});

fs.writeFileSync(path.join(outDir, "canvas.json"), `${JSON.stringify(canvas, null, 2)}\n`);
fs.writeFileSync(path.join(outDir, "flow.ir.json"), `${JSON.stringify(ir, null, 2)}\n`);
console.log(`OK nodes=${ir.nodes.length} edges=${ir.edges.length}`);
