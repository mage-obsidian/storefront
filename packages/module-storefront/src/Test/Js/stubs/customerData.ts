// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
// Test stub for the engine's customer-data bridge
// (`MageObsidian_ModernFrontend::js/customer-data`) and its framework-neutral
// counterpart (`MageObsidian_ModernFrontend::js/customer-sections`), both aliased
// in vitest.config.js to this one controllable state.
// Holds a reactive section map so cart components react to `__setSection`, and
// records `reload()` calls so the add-to-cart flow can be asserted.
//
// `reload()` mirrors the real store's contract: it merges the server response
// and awaits a `section_reload_after` dispatch before resolving, so consumers
// that drain a section from that event can be exercised.
import { ref } from "vue";
import { LifecycleEvent } from "mage-obsidian/runtime/lifecycleEvents.ts";
import events from "./events";

type Section = Record<string, unknown>;
type Listener = (sections: Record<string, Section>) => void;

const sections = ref<Record<string, Section>>({});
const listeners = new Set<Listener>();
let reloadResponse: Record<string, Section> = {};

function publish(next: Record<string, Section>): void {
    sections.value = next;
    for (const listener of Array.from(listeners)) {
        listener(next);
    }
}

export function __setSection(name: string, value: Section): void {
    publish({ ...sections.value, [name]: value });
}

export function __setReloadResponse(incoming: Record<string, Section>): void {
    reloadResponse = incoming;
}

interface ReloadFn {
    (...args: unknown[]): Promise<void>;
    calls: unknown[][];
}

export const reload: ReloadFn = Object.assign(
    async (...args: unknown[]): Promise<void> => {
        reload.calls.push(args);
        const names = Array.isArray(args[0]) ? (args[0] as string[]) : [];
        publish({ ...sections.value, ...reloadResponse });
        await events.dispatch(LifecycleEvent.SectionReloadAfter, {
            names,
            changed: Object.keys(reloadResponse),
        });
    },
    { calls: [] as unknown[][] },
);

export function __reset(): void {
    sections.value = {};
    listeners.clear();
    reload.calls = [];
    reloadResponse = {};
}

function pick(names: string[]): Record<string, Section | null> {
    return Object.fromEntries(names.map((name) => [name, sections.value[name] ?? null]));
}

function neutralApi() {
    return {
        sections: (): Record<string, Section> => sections.value,
        section: (name: string): Section | null => sections.value[name] ?? null,
        isStale: (): boolean => false,
        sync: (): void => publish({ ...sections.value }),
        reload,
        patch: (name: string, partial: Section): void => {
            publish({
                ...sections.value,
                [name]: { ...(sections.value[name] ?? {}), ...partial },
            });
        },
        snapshot: (): Record<string, Section> => ({ ...sections.value }),
        restore: (previous: Record<string, Section>): void => {
            publish({ ...previous });
        },
        subscribe: (listener: Listener): (() => void) => {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
        watchSections: (
            names: string[],
            listener: (selection: Record<string, Section | null>) => void,
        ): (() => void) => {
            let last = pick(names);
            listener(last);
            return neutralApi().subscribe(() => {
                const next = pick(names);
                if (names.every((name) => next[name] === last[name])) {
                    return;
                }
                last = next;
                listener(next);
            });
        },
    };
}

export function customerSections() {
    return neutralApi();
}

export function useCustomerData() {
    return neutralApi();
}

export default useCustomerData;
