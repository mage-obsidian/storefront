// This file is part of the MageObsidian - InstantPurchase project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { defineConfig } from "vitest/config";
import vue from "@vitejs/plugin-vue";
import { fileURLToPath } from "node:url";
import { frameworkPath } from "../../tools/vitest/framework.js";

// Unit tests for the instant-purchase island. The customer-data bridge is stubbed
// (the composable is handed an explicit store anyway); the composable under test is
// the real file. There is no tokenizing gateway in this environment, so the live
// charge path (the place-order controller) is NOT exercised here.
export default defineConfig({
    plugins: [vue()],
    resolve: {
        alias: {
            "mage-obsidian/runtime": frameworkPath("packages/js-package-utils/src/runtime"),
            "MageObsidian_ModernFrontend::js/payload": frameworkPath(
                "packages/module-modern-frontend/src/view/frontend/web/js/payload.ts",
            ),
            "MageObsidian_ModernFrontend::js/customer-data": fileURLToPath(
                new URL("./src/Test/Js/stubs/customerData.ts", import.meta.url),
            ),
            "MageObsidian_ModernFrontend::js/customer-sections": fileURLToPath(
                new URL("./src/Test/Js/stubs/customerData.ts", import.meta.url),
            ),
            "MageObsidian_ModernFrontend::js/derived": frameworkPath(
                "packages/module-modern-frontend/src/view/frontend/web/js/derived.ts",
            ),
            "MageObsidian_ModernFrontend::js/section-reactivity": frameworkPath(
                "packages/module-modern-frontend/src/view/frontend/web/js/section-reactivity.ts",
            ),
            "MageObsidian_Storefront::js/buy-form": fileURLToPath(
                new URL("../module-storefront/src/view/frontend/web/js/buy-form.ts", import.meta.url),
            ),
            "MageObsidian_InstantPurchase::js/useInstantPurchase": fileURLToPath(
                new URL("./src/view/frontend/web/js/useInstantPurchase.ts", import.meta.url),
            ),
        },
    },
    test: {
        environment: "happy-dom",
        globals: true,
        include: ["src/view/frontend/web/**/*.test.{js,ts}"],
    },
});
