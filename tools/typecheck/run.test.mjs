// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";
import { buildResolvedConfig, findTsModules, findTypecheckedFiles, findUntypedVueFiles, findVueTsFiles, moduleAliases } from "./run.mjs";

const TOOL_DIR = dirname(fileURLToPath(import.meta.url));

describe("vue-tsc compiler options", () => {
    it("keeps strict type checking enabled", () => {
        const base = JSON.parse(readFileSync(join(TOOL_DIR, "tsconfig.base.json"), "utf8"));

        assert.equal(base.compilerOptions.strict, true);
    });

    it("extends the strict base config without relaxing it", () => {
        const cfg = buildResolvedConfig("/repo", "/opt/framework", ["/a.vue"]);

        assert.equal(cfg.extends, join(TOOL_DIR, "tsconfig.base.json"));
        assert.notEqual(cfg.compilerOptions.strict, false);
    });
});

describe("vue-tsc runner helpers", () => {
    it("discovers only production Vue files with lang=ts", () => {
        const root = mkdtempSync(join(tmpdir(), "obsidian-typecheck-"));
        try {
            const web = join(root, "packages/module-demo/src/view/frontend/web/components");
            const testDir = join(root, "packages/module-demo/src/Test/Js/stubs");
            mkdirSync(web, { recursive: true });
            mkdirSync(testDir, { recursive: true });

            const tsVue = join(web, "Typed.vue");
            writeFileSync(tsVue, '<script setup lang="ts">\nconst x: number = 1;\n</script>\n');
            writeFileSync(join(web, "Plain.vue"), "<script setup>\nconst x = 1;\n</script>\n");
            writeFileSync(join(testDir, "Stub.vue"), '<script setup lang="ts">\nconst y = 1;\n</script>\n');

            assert.deepEqual(findVueTsFiles(root), [tsVue]);
        } finally {
            rmSync(root, { recursive: true, force: true });
        }
    });

    it("includes standalone production .ts modules and skips tests, stubs and dependencies", () => {
        const root = mkdtempSync(join(tmpdir(), "obsidian-ts-modules-"));
        try {
            const js = join(root, "packages/module-demo/src/view/frontend/web/js");
            const nested = join(js, "nested");
            const stubs = join(root, "packages/module-demo/src/Test/Js/stubs");
            const vendored = join(js, "node_modules/dep");
            const themeWeb = join(root, "packages/theme-demo/web/js");
            for (const dir of [nested, stubs, vendored, themeWeb]) {
                mkdirSync(dir, { recursive: true });
            }

            const module = join(js, "turnstile.ts");
            const deepModule = join(nested, "login-enhancer.ts");
            const themeModule = join(themeWeb, "theme-helper.ts");
            const vueFile = join(js, "Typed.vue");
            writeFileSync(module, "export const a: number = 1;\n");
            writeFileSync(deepModule, "export const b: number = 2;\n");
            writeFileSync(themeModule, "export const c: number = 3;\n");
            writeFileSync(vueFile, '<script setup lang="ts">\nconst x: number = 1;\n</script>\n');
            writeFileSync(join(js, "turnstile.test.ts"), "export {};\n");
            writeFileSync(join(js, "turnstile.spec.ts"), "export {};\n");
            writeFileSync(join(js, "legacy.js"), "export {};\n");
            writeFileSync(join(stubs, "stub.ts"), "export {};\n");
            writeFileSync(join(vendored, "dep.ts"), "export {};\n");

            assert.deepEqual(findTsModules(root), [deepModule, module, themeModule].sort());
            assert.deepEqual(findTypecheckedFiles(root), [deepModule, module, themeModule, vueFile].sort());
        } finally {
            rmSync(root, { recursive: true, force: true });
        }
    });

    it("reports production Vue files whose script is not TypeScript", () => {
        const root = mkdtempSync(join(tmpdir(), "obsidian-untyped-"));
        try {
            const web = join(root, "packages/module-demo/src/view/frontend/web/components");
            const testDir = join(root, "packages/module-demo/src/Test/Js/stubs");
            mkdirSync(web, { recursive: true });
            mkdirSync(testDir, { recursive: true });

            const untyped = join(web, "Plain.vue");
            writeFileSync(untyped, "<script setup>\nconst x = 1;\n</script>\n");
            writeFileSync(join(web, "Typed.vue"), '<script setup lang="ts">\nconst x: number = 1;\n</script>\n');
            writeFileSync(join(web, "Static.vue"), "<template><p>static</p></template>\n");
            writeFileSync(join(testDir, "Stub.vue"), "<script setup>\nconst y = 1;\n</script>\n");

            assert.deepEqual(findUntypedVueFiles(root), [untyped]);
        } finally {
            rmSync(root, { recursive: true, force: true });
        }
    });

    it("leaves no production Vue component of this repository outside the TypeScript check", () => {
        const storefrontRoot = resolve(TOOL_DIR, "../..");

        assert.deepEqual(findUntypedVueFiles(storefrontRoot), []);
    });

    it("maps module aliases from module.xml and framework paths", () => {
        const root = mkdtempSync(join(tmpdir(), "obsidian-aliases-"));
        try {
            const etcDir = join(root, "packages/module-demo/src/etc");
            mkdirSync(etcDir, { recursive: true });
            writeFileSync(
                join(etcDir, "module.xml"),
                '<config><module name="MageObsidian_Demo"/></config>',
            );

            const aliases = moduleAliases(root, "/opt/framework");
            assert.deepEqual(aliases["MageObsidian_Demo::js/*"], [
                join(root, "packages/module-demo/src/view/frontend/web/js/*"),
            ]);
            assert.deepEqual(aliases["mage-obsidian/runtime/*"], [
                "/opt/framework/packages/js-package-utils/src/runtime/*",
            ]);

            const cfg = buildResolvedConfig(root, "/opt/framework", ["/a.vue"]);
            assert.deepEqual(cfg.files, ["/a.vue"]);
            assert.equal(cfg.compilerOptions.baseUrl, root);
        } finally {
            rmSync(root, { recursive: true, force: true });
        }
    });
});
