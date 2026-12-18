// This file is part of the MageObsidian - Checkout project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
export const PRIVATE_SECTION = 'obsidian-checkout';
export const SECTION_STORAGE_KEY = 'mage-cache-storage';

export function evictPrivateSection(): void {
    try {
        if (typeof sessionStorage === 'undefined') {
            return;
        }
        const raw = sessionStorage.getItem(SECTION_STORAGE_KEY);
        if (!raw) {
            return;
        }
        const parsed: unknown = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            sessionStorage.removeItem(SECTION_STORAGE_KEY);
            return;
        }
        const map = parsed as Record<string, unknown>;
        delete map[PRIVATE_SECTION];
        if (Object.keys(map).length === 0) {
            sessionStorage.removeItem(SECTION_STORAGE_KEY);
        } else {
            sessionStorage.setItem(SECTION_STORAGE_KEY, JSON.stringify(map));
        }
    } catch {
        return;
    }
}
