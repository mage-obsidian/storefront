// This file is part of the MageObsidian - GoogleAnalytics project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { defineConfig } from "vitest/config";
import vue from "@vitejs/plugin-vue";
import { fileURLToPath } from "node:url";
import { frameworkPath } from "../../tools/vitest/framework.js";

export default defineConfig({
    plugins: [vue()],
    test: {
        environment: "happy-dom",
        environmentOptions: {
            happyDOM: {
                settings: {
                    disableJavaScriptFileLoading: true,
                    handleDisabledFileLoadingAsSuccess: true,
                },
            },
        },
        include: ["src/view/frontend/web/**/*.test.{js,ts}"],
    },
    resolve: {
        alias: {
            "mage-obsidian/runtime": frameworkPath("packages/js-package-utils/src/runtime"),
            "MageObsidian_ModernFrontend::js/payload": frameworkPath(
                "packages/module-modern-frontend/src/view/frontend/web/js/payload.ts",
            ),
            "MageObsidian_ModernFrontend::js/events": fileURLToPath(
                new URL("../module-storefront/src/Test/Js/stubs/events.ts", import.meta.url),
            ),
            "MageObsidian_Storefront::js/analytics-events": fileURLToPath(
                new URL("../module-storefront/src/view/frontend/web/js/analytics-events.ts", import.meta.url),
            ),
            "MageObsidian_Storefront::js/analytics": fileURLToPath(
                new URL("../module-storefront/src/view/frontend/web/js/analytics.ts", import.meta.url),
            ),
            "MageObsidian_Storefront::js/google-conversion": fileURLToPath(
                new URL("../module-storefront/src/view/frontend/web/js/google-conversion.ts", import.meta.url),
            ),
            "MageObsidian_Storefront::js/consent": fileURLToPath(
                new URL("../module-storefront/src/view/frontend/web/js/consent.ts", import.meta.url),
            ),
            "MageObsidian_Storefront::js/deferred-scripts": fileURLToPath(
                new URL("../module-storefront/src/view/frontend/web/js/deferred-scripts.ts", import.meta.url),
            ),
            "MageObsidian_GoogleAnalytics::js/google-analytics": fileURLToPath(
                new URL("./src/view/frontend/web/js/google-analytics.ts", import.meta.url),
            ),
        },
    },
});
