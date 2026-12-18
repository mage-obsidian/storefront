// This file is part of the MageObsidian - Catalog project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { defineConfig } from "vitest/config";
import vue from "@vitejs/plugin-vue";
import { fileURLToPath } from "node:url";
import { frameworkPath } from "../../tools/vitest/framework.js";

// Component unit tests for the catalog islands. The `Vendor_Module::path` import
// specifier is resolved by the engine's Vite plugins at runtime; for tests we
// alias the storefront's useCart composable (the configurable island's only
// cross-module dependency) to a controllable stub so we assert the island's own
// behaviour — building super_attribute and delegating to the cart — without the
// live Magento session quote. The cart POST itself is covered in module-storefront.
export default defineConfig({
    plugins: [vue()],
    resolve: {
        alias: {
            "mage-obsidian/runtime": frameworkPath("packages/js-package-utils/src/runtime"),
            "MageObsidian_ModernFrontend::js/payload": frameworkPath(
                "packages/module-modern-frontend/src/view/frontend/web/js/payload.ts",
            ),
            "MageObsidian_Storefront::js/currency": fileURLToPath(
                new URL("../module-storefront/src/view/frontend/web/js/currency.ts", import.meta.url),
            ),
            "MageObsidian_Storefront::js/prerender": fileURLToPath(
                new URL("../module-storefront/src/view/frontend/web/js/prerender.ts", import.meta.url),
            ),
            "MageObsidian_Storefront::js/form-key-provider": fileURLToPath(
                new URL("../module-storefront/src/view/frontend/web/js/form-key-provider.ts", import.meta.url),
            ),
            "MageObsidian_Storefront::js/button-state": fileURLToPath(
                new URL("../module-storefront/src/view/frontend/web/js/button-state.ts", import.meta.url),
            ),
            "MageObsidian_Storefront::js/notifications": fileURLToPath(
                new URL("../module-storefront/src/view/frontend/web/js/notifications.ts", import.meta.url),
            ),
            "MageObsidian_Storefront::js/listing-events": fileURLToPath(
                new URL("../module-storefront/src/view/frontend/web/js/listing-events.ts", import.meta.url),
            ),
            "MageObsidian_Storefront::js/scroll-lock": fileURLToPath(
                new URL("../module-storefront/src/view/frontend/web/js/scroll-lock.ts", import.meta.url),
            ),
            "MageObsidian_Catalog::js/filter-drawer": fileURLToPath(
                new URL("./src/view/frontend/web/js/filter-drawer.ts", import.meta.url),
            ),
            "MageObsidian_Catalog::js/catalog-events": fileURLToPath(
                new URL("./src/view/frontend/web/js/catalog-events.ts", import.meta.url),
            ),
            "MageObsidian_Storefront::js/useCart": fileURLToPath(
                new URL("./src/Test/Js/stubs/useCart.js", import.meta.url),
            ),
            "MageObsidian_ModernFrontend::js/events": fileURLToPath(
                new URL("./src/Test/Js/stubs/events.js", import.meta.url),
            ),
            // Intra-module specifier (kept as Vendor_Module::path so the resolver's
            // inheritance applies at build time) pointed at the real source here.
            "MageObsidian_Catalog::js/recently": fileURLToPath(
                new URL("./src/view/frontend/web/js/recently.ts", import.meta.url),
            ),
            "MageObsidian_ModernFrontend::js/customer-data": fileURLToPath(
                new URL("../module-storefront/src/Test/Js/stubs/customerData.ts", import.meta.url),
            ),
            "MageObsidian_ModernFrontend::js/customer-sections": fileURLToPath(
                new URL("../module-storefront/src/Test/Js/stubs/customerData.ts", import.meta.url),
            ),
            "MageObsidian_ModernFrontend::js/derived": frameworkPath(
                "packages/module-modern-frontend/src/view/frontend/web/js/derived.ts",
            ),
            "MageObsidian_ModernFrontend::js/section-reactivity": frameworkPath(
                "packages/module-modern-frontend/src/view/frontend/web/js/section-reactivity.ts",
            ),
            "MageObsidian_Catalog::js/product-options": fileURLToPath(
                new URL("./src/view/frontend/web/js/product-options.ts", import.meta.url),
            ),
        },
    },
    test: {
        environment: "happy-dom",
        environmentOptions: {
            happyDOM: {
                settings: { disableIframePageLoading: true },
            },
        },
        globals: true,
        include: ["src/view/frontend/web/**/*.test.{js,ts}"],
    },
});
