import { Controller, Get } from "@nestjs/common";
import type { PluginCatalogItem } from "@bot-genesis/node-definitions";

import { PluginsService } from "./plugins.service.js";

@Controller("plugins")
export class PluginsController {
  constructor(private readonly plugins: PluginsService) {}

  @Get("catalog")
  catalog(): { items: PluginCatalogItem[] } {
    return { items: this.plugins.listCatalog() };
  }
}
