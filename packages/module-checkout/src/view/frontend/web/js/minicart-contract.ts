// This file is part of the MageObsidian - Checkout project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
export const MINICART_ADDED_EVENT = "minicart:added";

export const MINICART_DIALOG = "dialog[data-minicart-dialog]";

export const MINICART_TRIGGER = "[data-minicart-trigger]";

export const MINICART_PANEL = "[data-minicart-panel]";

export interface MinicartAddedDetail {
    before: Record<string, number>;
}

export function quantitiesByItem(section: unknown): Record<string, number> {
    const items = (section as { items?: unknown } | null | undefined)?.items;
    if (!Array.isArray(items)) {
        return {};
    }
    const quantities: Record<string, number> = {};
    for (const item of items) {
        const record = item as { item_id?: unknown; qty?: unknown };
        quantities[String(record.item_id)] = Number(record.qty) || 0;
    }

    return quantities;
}
