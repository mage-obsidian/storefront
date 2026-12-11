// This file is part of the MageObsidian - Checkout project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
export function rendererSource(component: string, staticBase: string): string | null {
    try {
        const target = new URL(component, staticBase);
        const base = new URL(staticBase);
        return target.protocol === base.protocol && target.host === base.host ? component : null;
    } catch {
        return null;
    }
}
