// This file is part of the MageObsidian - Customer project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { defineConfig } from "vitest/config";
import vue from "@vitejs/plugin-vue";
import { fileURLToPath } from "node:url";
import { frameworkPath } from "../../tools/vitest/framework.js";

// Unit tests for the customer auth enhancers and the header account island. The
// `Vendor_Module::path` import specifiers are resolved by the engine's Vite
// plugins at build time; here they are aliased — cross-module foundations
// (customer-data, form-key-provider) point at controllable local stubs so each
// repo tests itself in isolation, and the intra-module specifiers resolve to the
// real local sources.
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
            "MageObsidian_Storefront::js/form-key-provider": fileURLToPath(
                new URL("./src/Test/Js/stubs/form-key-provider.ts", import.meta.url),
            ),
            "MageObsidian_Storefront::js/button-state": fileURLToPath(
                new URL("../module-storefront/src/view/frontend/web/js/button-state.ts", import.meta.url),
            ),
            "MageObsidian_Storefront::js/form-validation": fileURLToPath(
                new URL("../module-storefront/src/view/frontend/web/js/form-validation.ts", import.meta.url),
            ),
            "MageObsidian_Storefront::js/recaptcha": fileURLToPath(
                new URL("./src/Test/Js/stubs/recaptcha.ts", import.meta.url),
            ),
            "MageObsidian_Storefront::js/captcha-refresh": fileURLToPath(
                new URL("../module-storefront/src/view/frontend/web/js/captcha-refresh.ts", import.meta.url),
            ),
            "MageObsidian_Customer::js/profile-fields": fileURLToPath(
                new URL("./src/view/frontend/web/js/profile-fields.ts", import.meta.url),
            ),
            "MageObsidian_Customer::js/password-policy": fileURLToPath(
                new URL("./src/view/frontend/web/js/password-policy.ts", import.meta.url),
            ),
            "MageObsidian_Customer::js/useAuth": fileURLToPath(
                new URL("./src/view/frontend/web/js/useAuth.ts", import.meta.url),
            ),
        },
    },
    test: {
        environment: "happy-dom",
        globals: true,
        include: ["src/view/frontend/web/**/*.test.{js,ts}"],
    },
});
