// This file is part of the MageObsidian - Vault project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { defineConfig } from "vitest/config";
import vue from "@vitejs/plugin-vue";
import { frameworkPath } from "../../tools/vitest/framework.js";

export default defineConfig({
    plugins: [vue()],
    test: {
        environment: "happy-dom",
        include: ["src/view/frontend/web/**/*.test.{js,ts}"],
    },
    resolve: {
        alias: {
            "mage-obsidian/runtime": frameworkPath("packages/js-package-utils/src/runtime"),
        },
    },
});
