// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const TOOL_DIR = dirname(fileURLToPath(import.meta.url));
const STOREFRONT_ROOT = resolve(TOOL_DIR, "../..");
const TS_SCRIPT_RE = /<script\b[^>]*\blang\s*=\s*["']ts["']/i;
const SCRIPT_RE = /<script\b/i;

const SKIPPED_DIRECTORIES = new Set(["node_modules", "vendor", "Test"]);
const TEST_MODULE_RE = /\.(test|spec)\.ts$/;

function frontendWebRoots(rootDir) {
    const packagesDir = join(rootDir, "packages");
    if (!existsSync(packagesDir)) {
        return [];
    }

    return readdirSync(packagesDir, { withFileTypes: true })
        .filter((pkg) => pkg.isDirectory())
        .map((pkg) =>
            pkg.name.startsWith("theme-")
                ? join(packagesDir, pkg.name)
                : join(packagesDir, pkg.name, "src/view/frontend/web"),
        )
        .filter((webDir) => existsSync(webDir));
}

function collectFiles(rootDir, accepts) {
    const found = [];
    const walk = (dir) => {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
            const fullPath = join(dir, entry.name);
            if (entry.isDirectory()) {
                if (!SKIPPED_DIRECTORIES.has(entry.name)) {
                    walk(fullPath);
                }
            } else if (entry.isFile() && accepts(entry.name, fullPath)) {
                found.push(fullPath);
            }
        }
    };

    for (const webDir of frontendWebRoots(rootDir)) {
        walk(webDir);
    }

    return found.sort();
}

export function findVueTsFiles(rootDir) {
    return collectFiles(
        rootDir,
        (name, fullPath) => name.endsWith(".vue") && TS_SCRIPT_RE.test(readFileSync(fullPath, "utf8")),
    );
}

export function findUntypedVueFiles(rootDir) {
    return collectFiles(rootDir, (name, fullPath) => {
        if (!name.endsWith(".vue")) {
            return false;
        }
        const content = readFileSync(fullPath, "utf8");

        return SCRIPT_RE.test(content) && !TS_SCRIPT_RE.test(content);
    });
}

export function findTsModules(rootDir) {
    return collectFiles(rootDir, (name) => name.endsWith(".ts") && !TEST_MODULE_RE.test(name));
}

export function findTypecheckedFiles(rootDir) {
    return [...findVueTsFiles(rootDir), ...findTsModules(rootDir)].sort();
}

export function moduleAliases(storefrontRoot, frameworkRoot) {
    const aliases = {
        "vue": [join(TOOL_DIR, "node_modules/vue")],
        "pinia": [join(TOOL_DIR, "node_modules/pinia")],
        "@vueuse/core": [join(TOOL_DIR, "node_modules/@vueuse/core")],
        "@heroicons/vue/*": [join(TOOL_DIR, "node_modules/@heroicons/vue/*")],
        "mage-obsidian/runtime/*": [join(frameworkRoot, "packages/js-package-utils/src/runtime/*")],
        "MageObsidian_ModernFrontend::js/*": [
            join(frameworkRoot, "packages/module-modern-frontend/src/view/frontend/web/js/*"),
        ],
        "MageObsidian_ModernFrontend::*": [
            join(frameworkRoot, "packages/module-modern-frontend/src/view/frontend/web/components/*.vue"),
        ],
    };

    const packagesDir = join(storefrontRoot, "packages");
    if (!existsSync(packagesDir)) {
        return aliases;
    }

    for (const pkg of readdirSync(packagesDir, { withFileTypes: true })) {
        if (!pkg.isDirectory() || !pkg.name.startsWith("module-")) {
            continue;
        }
        const moduleXml = join(packagesDir, pkg.name, "src/etc/module.xml");
        if (!existsSync(moduleXml)) {
            continue;
        }
        const xml = readFileSync(moduleXml, "utf8");
        const match = xml.match(/<module\b[^>]*\bname="([^"]+)"/);
        if (!match) {
            continue;
        }
        const moduleName = match[1];
        const webRoot = join(packagesDir, pkg.name, "src/view/frontend/web");
        aliases[`${moduleName}::js/*`] = [join(webRoot, "js/*")];
        aliases[`${moduleName}::components/*`] = [join(webRoot, "components/*.vue")];
        aliases[`${moduleName}::*`] = [join(webRoot, "components/*.vue")];
    }

    return aliases;
}

export function buildResolvedConfig(storefrontRoot, frameworkRoot, files) {
    return {
        extends: resolve(TOOL_DIR, "tsconfig.base.json"),
        compilerOptions: {
            baseUrl: storefrontRoot,
            paths: moduleAliases(storefrontRoot, frameworkRoot),
        },
        files,
    };
}

function main() {
    const frameworkRoot = resolve(
        STOREFRONT_ROOT,
        process.env.MAGE_OBSIDIAN_FRAMEWORK_DIR ?? "../framework",
    );
    if (!existsSync(join(frameworkRoot, "packages/js-package-utils"))) {
        console.error(
            `No MageObsidian framework checkout at ${frameworkRoot}. Clone mage-obsidian/framework next to this repository or set MAGE_OBSIDIAN_FRAMEWORK_DIR.`,
        );
        process.exit(1);
    }

    const files = findTypecheckedFiles(STOREFRONT_ROOT);
    if (files.length === 0) {
        console.error("No TypeScript sources found under packages/*/src/view/frontend/web.");
        process.exit(1);
    }

    const cacheDir = join(TOOL_DIR, "node_modules/.cache");
    mkdirSync(cacheDir, { recursive: true });
    const configPath = join(cacheDir, "tsconfig.resolved.json");
    writeFileSync(
        configPath,
        JSON.stringify(buildResolvedConfig(STOREFRONT_ROOT, frameworkRoot, files), null, 2) + "\n",
    );

    const vueTscBin = join(TOOL_DIR, "node_modules/.bin/vue-tsc");
    const result = spawnSync(vueTscBin, ["--noEmit", "-p", configPath], {
        cwd: STOREFRONT_ROOT,
        stdio: "inherit",
    });

    if (result.status === 0) {
        console.log(`vue-tsc passed for ${files.length} TypeScript sources (${relative(STOREFRONT_ROOT, configPath)}).`);
    }
    process.exit(result.status ?? 1);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main();
}
