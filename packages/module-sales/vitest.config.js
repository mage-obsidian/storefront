// This file is part of the MageObsidian - Sales project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { defineConfig } from "vitest/config";
import vue from "@vitejs/plugin-vue";
import { fileURLToPath } from "node:url";
import { frameworkPath } from "../../tools/vitest/framework.js";

// Unit tests for the guest orders & returns island. happy-dom drives the SFC's
// reactive toggle; @vitejs/plugin-vue compiles it. The `Vendor_Module::path`
// specifiers the engine resolves at build time are aliased here to the real
// sources they name.
export default defineConfig({
    plugins: [vue()],
    resolve: {
        alias: {
            "mage-obsidian/runtime": frameworkPath("packages/js-package-utils/src/runtime"),
            "MageObsidian_ModernFrontend::js/payload": frameworkPath(
                "packages/module-modern-frontend/src/view/frontend/web/js/payload.ts",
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
            "MageObsidian_ModernFrontend::js/events": fileURLToPath(
                new URL("../module-storefront/src/Test/Js/stubs/events.ts", import.meta.url),
            ),
            "MageObsidian_Storefront::form/Field": fileURLToPath(
                new URL("../module-storefront/src/view/frontend/web/components/form/Field.vue", import.meta.url),
            ),
            "MageObsidian_Storefront::js/form-key-provider": fileURLToPath(
                new URL("./src/Test/Js/stubs/form-key-provider.ts", import.meta.url),
            ),
        },
    },
    test: {
        environment: "happy-dom",
        globals: true,
        include: ["src/view/frontend/web/**/*.test.{js,ts}"],
    },
});
