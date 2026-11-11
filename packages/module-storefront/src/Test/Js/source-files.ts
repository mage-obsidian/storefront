// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const packagesRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");

export function filesUnder(directory: string, accept: (path: string) => boolean): string[] {
    return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
        const path = join(directory, entry.name);
        if (entry.isDirectory()) {
            return entry.name === "node_modules" ? [] : filesUnder(path, accept);
        }
        return entry.isFile() && accept(path) ? [path] : [];
    });
}
