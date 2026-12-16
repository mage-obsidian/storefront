// This file is part of the MageObsidian - Search project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
import { frameworkPath } from "../../tools/vitest/framework.js";

// The `Vendor_Module::path` import specifier is resolved by the engine's Vite
// plugins at runtime; here the storefront's event vocabulary and the runtime are
// pointed at their real sources (the navigator's contract with them is part of
// what these tests cover) while the event manager itself is a recording stub, so
// a dispatch can be asserted without the global singleton.
export default defineConfig({
    resolve: {
        alias: {
            "mage-obsidian/runtime": frameworkPath("packages/js-package-utils/src/runtime"),
            "MageObsidian_ModernFrontend::js/payload": frameworkPath(
                "packages/module-modern-frontend/src/view/frontend/web/js/payload.ts",
            ),
            "MageObsidian_Storefront::js/listing-events": fileURLToPath(
                new URL("../module-storefront/src/view/frontend/web/js/listing-events.ts", import.meta.url),
            ),
            "MageObsidian_Storefront::js/fragment-styles": fileURLToPath(
                new URL("../module-storefront/src/view/frontend/web/js/fragment-styles.ts", import.meta.url),
            ),
            "MageObsidian_Storefront::js/progress-events": fileURLToPath(
                new URL("../module-storefront/src/view/frontend/web/js/progress-events.ts", import.meta.url),
            ),
            "MageObsidian_ModernFrontend::js/events": fileURLToPath(
                new URL("./src/Test/Js/stubs/events.ts", import.meta.url),
            ),
            // Intra-module specifier (kept as Vendor_Module::path so the
            // resolver's inheritance applies at build time) pointed at the real
            // source here.
            "MageObsidian_Search::js/listing-navigator": fileURLToPath(
                new URL("./src/view/frontend/web/js/listing-navigator.ts", import.meta.url),
            ),
            "MageObsidian_Search::js/listing-transition": fileURLToPath(
                new URL("./src/view/frontend/web/js/listing-transition.ts", import.meta.url),
            ),
        },
    },
    test: {
        environment: "happy-dom",
        globals: true,
        include: ["src/view/frontend/web/**/*.test.{js,ts}"],
    },
});
