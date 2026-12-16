> **Read-only mirror.** This package is developed in [mage-obsidian/storefront](https://github.com/mage-obsidian/storefront) and copied here automatically. Open issues and pull requests there.

# MageObsidian — Checkout

[![Latest Version](https://img.shields.io/packagist/v/mage-obsidian/module-checkout.svg?style=flat-square)](https://packagist.org/packages/mage-obsidian/module-checkout)
[![License](https://img.shields.io/packagist/l/mage-obsidian/module-checkout.svg?style=flat-square)](https://packagist.org/packages/mage-obsidian/module-checkout)

[![Star MageObsidian](https://img.shields.io/github/stars/mage-obsidian/module-modern-frontend?style=flat-square&label=Star%20the%20core%20repo&logo=github)](https://github.com/mage-obsidian/module-modern-frontend)

📚 [Documentation](https://mage-obsidian.jeanmarcos.dev/) · 🚀 [Live demo](https://mage-obsidian-demo.jeanmarcos.dev/) · 💬 [Discussions](https://github.com/mage-obsidian/module-modern-frontend/discussions)

Checkout domain compatibility for [MageObsidian](https://mage-obsidian.jeanmarcos.dev/). This module adapts Magento's cart frontend (mini-cart and the shopping bag page) to the modern Vite + Twig + Vue stack, building on the `mage-obsidian/module-storefront` foundation and paired with the `MageObsidian/default` theme:

- **Mini-cart** — `cart/MiniCart`: an off-canvas drawer (reusing the storefront's shared `Drawer`) fed by Magento's `cart` customer-data section, with quantity stepper and line removal.
- **Cart page** — re-declares `checkout_cart_index`, reusing core `Cart` / `Totals` / `Coupon` block classes as data sources behind Twig: server-rendered items, totals and coupon with a progressive-enhancement enhancer.
- **Block** — `CartTitle`: restores the `<h1>`/title that the suppressed core checkout layout would have provided.

It depends on the storefront foundation for cross-cutting cart primitives (`useCart`, the shared `Drawer`, the toast/badge islands). The one-page checkout itself is out of scope for this module.

## Upgrading: `withdraw_incompletable_methods`

Since 4.5 the setting `checkout/mage_obsidian/withdraw_incompletable_methods` defaults to `1`: payment methods that need their own UI and have no renderer are withdrawn from the checkout. Stores that already ran MageObsidian before 4.5 keep the previous behaviour (`0`) so no payment method disappears silently.

A store counts as pre-4.5 when, in `core_config_data`, a row written before 2026-12-15 15:00 (earliest instant 4.5.0 could exist in any DB timezone) either assigns a MageObsidian theme (or a theme inheriting from one) at `design/theme/theme_id`, or stores a setting under `mage_obsidian*`, `mage-obsidian*` or `checkout/mage_obsidian/`. `setup_module` is not used: the module declares no `setup_version`, so Magento never writes its row.

| Path | `PreserveLegacyWithdrawSetting` | `RestoreLegacyWithdrawSetting` | Result |
| --- | --- | --- | --- |
| 4.4 → 4.5.1 | writes `0` | no-op (value now explicit) | `0` |
| 4.5.0 → 4.5.1 (upgraded from 4.4) | already recorded, skipped | writes `0` | `0` |
| 4.5.0 → 4.5.1 (clean 4.5.0 install) | already recorded, skipped | no-op | `1` |
| clean 4.5.1 install | no-op | no-op | `1` |
| any path with the setting already saved, at any scope | no-op | no-op | value kept |

The setting has no admin field. To adopt the new default on an upgraded store run `bin/magento config:set checkout/mage_obsidian/withdraw_incompletable_methods 1`.
