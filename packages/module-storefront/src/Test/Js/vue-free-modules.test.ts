// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { importClosure, manifestFrameworkChain, resolveEntry, staticSpecifiers, type ViteManifest } from "./support/import-closure";

const MODULES = [
    "MageObsidian_Storefront::js/wishlist-actions",
    "MageObsidian_Storefront::js/compare-actions",
    "MageObsidian_Storefront::js/guest-welcome",
    "MageObsidian_Storefront::js/persistent-greeting",
    "MageObsidian_Storefront::js/assisted-session",
    "MageObsidian_Storefront::js/session-messages",
    "MageObsidian_Storefront::js/section-bindings",
    "MageObsidian_Storefront::js/header-layers",
    "MageObsidian_Storefront::js/toast-loader",
    "MageObsidian_Storefront::js/useCart",
    "MageObsidian_Storefront::js/useWishlist",
    "MageObsidian_Storefront::js/useCompare",
    "MageObsidian_Catalog::js/recent-products",
    "MageObsidian_Checkout::js/cart-page",
    "MageObsidian_Checkout::js/minicart-shell",
    "MageObsidian_Checkout::js/minicart-contract",
    "MageObsidian_Checkout::js/guest-checkout-gate",
    "MageObsidian_Customer::js/login-enhancer",
    "MageObsidian_Customer::js/useAuth",
    "MageObsidian_ModernFrontend::js/customer-sections",
    "MageObsidian_ModernFrontend::js/activity",
];

describe("modules declared free of Vue and Pinia", () => {
    it.each(MODULES)("%s has no static path to vue or pinia", (specifier) => {
        const entry = resolveEntry(specifier);
        expect(existsSync(entry), `${specifier} resolves to ${entry}`).toBe(true);

        const { frameworks } = importClosure(entry);

        expect(frameworks.map((found) => found.chain.join(" -> "))).toEqual([]);
    });

    it("walks the whole static closure of a declared module", () => {
        const { files } = importClosure(resolveEntry("MageObsidian_Storefront::js/useCart"));
        const names = files.map((file) => file.split("/").pop());

        expect(names).toEqual(expect.arrayContaining(["useCart.ts", "customer-sections.ts", "section-data.ts", "derived.ts", "session-messages.ts"]));
    });

    it("finds vue behind the Pinia adapter and behind a single-file component", () => {
        const adapter = importClosure(resolveEntry("MageObsidian_ModernFrontend::js/customer-data"));
        const component = importClosure(resolveEntry("MageObsidian_Storefront::js/switcher"));

        expect(adapter.frameworks.map((found) => found.specifier)).toEqual(expect.arrayContaining(["vue", "pinia"]));
        expect(adapter.frameworks[0].chain.map((step) => step.split("/").pop())).toContain("section-store.ts");
        expect(component.files.length).toBeGreaterThan(0);
    });

    it("names the script and the chain when a module reintroduces vue", () => {
        const source = "import { computed } from 'vue';\nimport type { Ref } from 'vue';\nimport './a';\nexport * from './b';";

        expect(staticSpecifiers(source)).toEqual(["vue", "./a", "./b"]);
    });

    it("reports the chain through an intermediate module", () => {
        const manifest: ViteManifest = {
            "js/entry.ts": { file: "assets/entry-1.js", src: "js/entry.ts", imports: ["js/shared.ts"] },
            "js/shared.ts": { file: "assets/shared-2.js", src: "js/shared.ts", imports: ["_vue.runtime.esm-browser.prod-3.js"] },
            "_vue.runtime.esm-browser.prod-3.js": { file: "assets/vue.runtime.esm-browser.prod-3.js" },
        };

        expect(manifestFrameworkChain(manifest, "js/entry.ts")?.chain).toEqual(["js/entry.ts", "js/shared.ts", "_vue.runtime.esm-browser.prod-3.js"]);
    });

    it("accepts a manifest entry whose static closure holds neither", () => {
        const manifest: ViteManifest = {
            "js/entry.ts": { file: "assets/entry-1.js", src: "js/entry.ts", imports: ["js/shared.ts"], dynamicImports: ["js/lazy.ts"] },
            "js/shared.ts": { file: "assets/shared-2.js", src: "js/shared.ts" },
            "js/lazy.ts": { file: "assets/lazy-3.js", src: "js/lazy.ts", imports: ["_vue.runtime.esm-browser.prod-4.js"] },
            "_vue.runtime.esm-browser.prod-4.js": { file: "assets/vue.runtime.esm-browser.prod-4.js" },
        };

        expect(manifestFrameworkChain(manifest, "js/entry.ts")).toBeNull();
    });

    const builtManifest = process.env.MAGE_OBSIDIAN_VITE_MANIFEST;

    it.skipIf(!builtManifest || !existsSync(builtManifest))("the built manifest keeps every declared module free of vue and pinia", () => {
        const manifest = JSON.parse(readFileSync(resolve(builtManifest as string), "utf8")) as ViteManifest;
        const offenders = Object.keys(manifest)
            .filter((key) => MODULES.some((specifier) => key.endsWith(`${specifier.split("::")[1]}.ts`)))
            .map((key) => manifestFrameworkChain(manifest, key))
            .filter((found) => found !== null)
            .map((found) => found!.chain.join(" -> "));

        expect(offenders).toEqual([]);
    });
});
