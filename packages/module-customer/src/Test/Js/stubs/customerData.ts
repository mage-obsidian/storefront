// This file is part of the MageObsidian - Customer project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
// Test stub for the engine's customer-data bridge
// (`MageObsidian_ModernFrontend::js/customer-data`) and its framework-neutral
// counterpart (`MageObsidian_ModernFrontend::js/customer-sections`), aliased in
// vitest.config.js.
// Holds a reactive section map so the mini-cart reacts to `__setSection`, and
// records `reload()` calls so the qty/remove flow can be asserted.
import { ref } from "vue";

type Section = Record<string, unknown>;

const sections = ref<Record<string, Section>>({});
let staleOverride: boolean | null = null;

export function __setSection(name: string, value: Section): void {
    sections.value = { ...sections.value, [name]: value };
}

export function __setStale(value: boolean | null): void {
    staleOverride = value;
}

interface ReloadFn {
    (...args: unknown[]): Promise<void>;
    calls: unknown[][];
}

export const reload: ReloadFn = Object.assign(
    (...args: unknown[]): Promise<void> => {
        reload.calls.push(args);
        return Promise.resolve();
    },
    { calls: [] as unknown[][] },
);

export function __reset(): void {
    sections.value = {};
    staleOverride = null;
    reload.calls = [];
}

export function useCustomerData() {
    return {
        section: (name: string): Section | null => sections.value[name] ?? null,
        isStale: staleOverride === null ? undefined : (): boolean => staleOverride as boolean,
        reload,
    };
}

export function customerSections() {
    return useCustomerData();
}

export default useCustomerData;
