> **Read-only mirror.** This package is developed in [mage-obsidian/storefront](https://github.com/mage-obsidian/storefront) and copied here automatically. Open issues and pull requests there.

# MageObsidian — InventoryCatalog

Optional Multi-Source Inventory adapter for [MageObsidian](https://mage-obsidian.jeanmarcos.dev/).

`mage-obsidian/module-catalog` never depends on Multi-Source Inventory. It exposes the neutral `MageObsidian\Catalog\Api\ProductStockMessageProviderInterface` and ships a provider over the legacy stock item. Install this package only on stores that run Multi-Source Inventory:

- **Activation** — the module declares `Magento_InventorySalesApi` in its sequence, and a guard falls back to the legacy provider whenever that module is disabled.
- **Per-variant thresholds** — the salable quantity of every variant of a configurable product is resolved once while the page renders, against the stock of the website's sales channel, so choosing a variant never fetches anything.
- **Cache** — the stock message carries the product and stock cache tags of the page that shows it.
- **Stock visualizer** — `mage-obsidian/module-inventory-stock-visualizer` keeps its own view model, block and island for the per-source warehouse stock; this adapter only governs the inline availability message.
