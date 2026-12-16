// This file is part of the MageObsidian - Checkout project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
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
const stale = ref(false);

export function __setSection(name: string, value: Section): void {
    sections.value = { ...sections.value, [name]: value };
}

export function __setStale(value: boolean): void {
    stale.value = value;
}

interface ReloadFn {
    (...args: unknown[]): Promise<void>;
    calls: unknown[][];
    impl?: (...args: unknown[]) => Promise<void>;
}

export const reload: ReloadFn = Object.assign(
    (...args: unknown[]): Promise<void> => {
        reload.calls.push(args);
        if (reload.impl) {
            return reload.impl(...args);
        }
        return Promise.resolve();
    },
    { calls: [] as unknown[][], impl: undefined as ((...args: unknown[]) => Promise<void>) | undefined },
);

export function __reset(): void {
    sections.value = {};
    stale.value = false;
    reload.calls = [];
    reload.impl = undefined;
}

export function useCustomerData() {
    return {
        section: (name: string): Section | null => sections.value[name] ?? null,
        isStale: (): boolean => stale.value,
        reload,
        patch: (name: string, partial: Section): void => {
            sections.value = {
                ...sections.value,
                [name]: { ...(sections.value[name] ?? {}), ...partial },
            };
        },
        snapshot: (names?: string[]): Record<string, Section> => {
            if (!names) {
                return { ...sections.value };
            }
            const picked: Record<string, Section> = {};
            for (const name of names) {
                if (name in sections.value) {
                    picked[name] = sections.value[name];
                }
            }
            return picked;
        },
        restore: (previous: Record<string, Section>): void => {
            sections.value = { ...sections.value, ...previous };
        },
    };
}

export function customerSections() {
    return useCustomerData();
}

export default useCustomerData;
