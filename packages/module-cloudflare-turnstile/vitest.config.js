// This file is part of the MageObsidian - CloudflareTurnstile project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
import { frameworkPath } from "../../tools/vitest/framework.js";

export default defineConfig({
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
            "MageObsidian_Storefront::js/recaptcha": fileURLToPath(
                new URL("../module-storefront/src/view/frontend/web/js/recaptcha.ts", import.meta.url),
            ),
            "MageObsidian_CloudflareTurnstile::js/turnstile": fileURLToPath(
                new URL("./src/view/frontend/web/js/turnstile.ts", import.meta.url),
            ),
        },
    },
});
