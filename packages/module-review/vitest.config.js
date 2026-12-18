// This file is part of the MageObsidian - Review project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
import { frameworkPath } from "../../tools/vitest/framework.js";

// Unit tests for the review form enhancer. The `Vendor_Module::path` specifier
// is resolved by the engine's Vite plugins at build time; here the shared
// validation engine is aliased to its real source in module-storefront.
export default defineConfig({
    resolve: {
        alias: {
            "mage-obsidian/runtime": frameworkPath("packages/js-package-utils/src/runtime"),
            "MageObsidian_Storefront::js/form-validation": fileURLToPath(
                new URL("../module-storefront/src/view/frontend/web/js/form-validation.ts", import.meta.url),
            ),
            "MageObsidian_Storefront::js/button-state": fileURLToPath(
                new URL("../module-storefront/src/view/frontend/web/js/button-state.ts", import.meta.url),
            ),
        },
    },
    test: {
        environment: "happy-dom",
        globals: true,
        include: ["src/view/frontend/web/**/*.test.{js,ts}"],
    },
});
