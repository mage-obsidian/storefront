// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const packagesRoot = resolve(process.cwd(), "..");
const frameworkRoot = resolve(packagesRoot, "..", process.env.MAGE_OBSIDIAN_FRAMEWORK_DIR ?? "../framework");
const frameworkPath = (relative: string): string => resolve(frameworkRoot, relative);

const MODULE_PACKAGES: Record<string, string> = {
    MageObsidian_Storefront: resolve(packagesRoot, "module-storefront"),
    MageObsidian_Catalog: resolve(packagesRoot, "module-catalog"),
    MageObsidian_Checkout: resolve(packagesRoot, "module-checkout"),
    MageObsidian_Customer: resolve(packagesRoot, "module-customer"),
};

const MODERN_FRONTEND_JS = "packages/module-modern-frontend/src/view/frontend/web/js";
const RUNTIME = "packages/js-package-utils/src/runtime";
const FRAMEWORK_PACKAGE = /^(vue|pinia)(\/|$)/;
const STATIC_IMPORT = /^\s*(?:import|export)\s+(type\s+)?(?:[^;]*?\sfrom\s+)?["']([^"']+)["']/gm;

export interface Closure {
    files: string[];
    frameworks: { specifier: string; chain: string[] }[];
}

export function staticSpecifiers(source: string): string[] {
    return Array.from(source.matchAll(STATIC_IMPORT))
        .filter((match) => match[1] === undefined)
        .map((match) => match[2]);
}

function withExtension(path: string): string {
    for (const candidate of [path, `${path}.ts`, `${path}.js`, `${path}.vue`]) {
        if (existsSync(candidate) && /\.\w+$/.test(candidate)) {
            return candidate;
        }
    }
    return path;
}

function resolveSpecifier(specifier: string, importer: string): string | null {
    const named = specifier.match(/^(MageObsidian_\w+)::(.+)$/);
    if (named) {
        const [, vendorModule, path] = named;
        if (vendorModule === "MageObsidian_ModernFrontend") {
            return withExtension(frameworkPath(`${MODERN_FRONTEND_JS}/${path.replace(/^js\//, "")}`));
        }
        const root = MODULE_PACKAGES[vendorModule];
        return root ? withExtension(resolve(root, "src/view/frontend/web", path)) : null;
    }
    const runtime = specifier.match(/^mage-obsidian\/runtime\/(.+)$/);
    if (runtime) {
        return withExtension(frameworkPath(`${RUNTIME}/${runtime[1]}`));
    }
    if (specifier.startsWith(".")) {
        return withExtension(resolve(dirname(importer), specifier));
    }
    return null;
}

export function resolveEntry(specifier: string): string {
    return resolveSpecifier(specifier, packagesRoot) ?? specifier;
}

export function importClosure(entry: string): Closure {
    const files = new Set<string>();
    const frameworks: Closure["frameworks"] = [];
    const walk = (file: string, chain: string[]): void => {
        if (files.has(file)) {
            return;
        }
        files.add(file);
        if (file.endsWith(".vue")) {
            frameworks.push({ specifier: "vue", chain: [...chain, file] });
            return;
        }
        if (!existsSync(file)) {
            return;
        }
        for (const specifier of staticSpecifiers(readFileSync(file, "utf8"))) {
            if (FRAMEWORK_PACKAGE.test(specifier)) {
                frameworks.push({ specifier, chain: [...chain, file, specifier] });
                continue;
            }
            const next = resolveSpecifier(specifier, file);
            if (next !== null) {
                walk(next, [...chain, file]);
            }
        }
    };
    walk(entry, []);
    return { files: Array.from(files), frameworks };
}

export interface ManifestChunk {
    file: string;
    imports?: string[];
    dynamicImports?: string[];
    src?: string;
    name?: string;
}

export type ViteManifest = Record<string, ManifestChunk>;

const FRAMEWORK_CHUNK = /(^|\/)(vue\.runtime[^/]*|vue|pinia)([.-][^/]*)?\.js$/;

export function manifestFrameworkChain(
    manifest: ViteManifest,
    entry: string,
): { specifier: string; chain: string[] } | null {
    const seen = new Set<string>();
    const walk = (key: string, chain: string[]): { specifier: string; chain: string[] } | null => {
        if (seen.has(key)) {
            return null;
        }
        seen.add(key);
        const chunk = manifest[key];
        if (!chunk) {
            return null;
        }
        const here = [...chain, chunk.src ?? key];
        if (FRAMEWORK_CHUNK.test(chunk.file)) {
            return { specifier: chunk.file, chain: here };
        }
        for (const next of chunk.imports ?? []) {
            const found = walk(next, here);
            if (found) {
                return found;
            }
        }
        return null;
    };
    return walk(entry, []);
}
