/**
 * @bot-genesis/export-import — canonical portable bot-version bundle codec.
 *
 * Logical bundle = exactly four JSON documents:
 *   canvas.json | flow.ir.json | manifest.json | variables.schema.json
 *
 * ZIP is only a transport envelope for HTTP export/import. Secrets never
 * travel in exports (ADR-0009): requiredEnv / variables declare names only.
 */

export type { Canvas, FlowIr, Manifest, VariablesManifest } from "@bot-genesis/flow-schema";
export { SCHEMA_VERSION } from "@bot-genesis/flow-schema";

export {
  BUNDLE_FILENAMES,
  MAX_BUNDLE_BYTES,
  MAX_ENTRY_BYTES,
  OPTIONAL_DIRECTORY_SIDECARS,
  BundleValidationError,
  buildBundleDocuments,
  canonicalCanvasJson,
  documentsToFileMap,
  flowIrEquivalent,
  normalizeFlowIrForCompare,
  parseBundleDirectory,
  parseBundleZip,
  serializeBundleZip,
  validateBundleDocuments,
  writeBundleDirectory,
} from "./bundle.js";
export type { BundleDiagnostic, BundleDocuments, BundleFilename } from "./bundle.js";

export { deriveManifestAndVariables } from "./derive-manifest.js";
export type { DeriveManifestOptions, DerivedBundleMeta } from "./derive-manifest.js";

export {
  DEFAULT_DEPLOY_PACK_PORT,
  buildDeployPackFiles,
  serializeDeployPackZip,
  writeDeployPackDirectory,
} from "./generate-deploy-pack.js";
export type { DeployPackOptions } from "./generate-deploy-pack.js";
