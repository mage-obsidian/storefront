// This file is part of the MageObsidian - Checkout project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { markRaw, reactive, type Component } from 'vue';

export const CHECKOUT_SLOT_REVIEW = 'checkout.slot.review';

const registry = reactive<Record<string, Component[]>>({});

export function registerCheckoutSlot(name: string, component: Component): () => void {
    const entry = markRaw(component);
    registry[name] = [...(registry[name] ?? []), entry];

    return () => {
        registry[name] = (registry[name] ?? []).filter((candidate) => candidate !== entry);
    };
}

export function checkoutSlotComponents(name: string): Component[] {
    return registry[name] ?? [];
}

export function resetCheckoutSlots(): void {
    for (const name of Object.keys(registry)) {
        delete registry[name];
    }
}
