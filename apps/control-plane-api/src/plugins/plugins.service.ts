import { BadRequestException, Injectable } from "@nestjs/common";

import {
  definitionsFromPluginCatalog,
  type NodeDefinition,
  type PluginCatalogItem,
} from "@bot-genesis/node-definitions";

import { loadPluginCatalogFromEnv, PluginCatalogError } from "./plugin-catalog.js";

@Injectable()
export class PluginsService {
  listCatalog(environ: NodeJS.Dict<string> = process.env): PluginCatalogItem[] {
    try {
      return loadPluginCatalogFromEnv(environ);
    } catch (error) {
      if (error instanceof PluginCatalogError) {
        throw new BadRequestException({ message: error.message, field: "plugins" });
      }
      throw error;
    }
  }

  catalogDefinitions(environ: NodeJS.Dict<string> = process.env): NodeDefinition[] {
    return definitionsFromPluginCatalog(this.listCatalog(environ));
  }

  catalogTypeSet(environ: NodeJS.Dict<string> = process.env): Set<string> {
    return new Set(this.listCatalog(environ).map((item) => item.type));
  }
}
