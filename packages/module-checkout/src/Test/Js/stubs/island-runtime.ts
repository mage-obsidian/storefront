// This file is part of the MageObsidian - Checkout project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
export const mounted: HTMLElement[] = [];
export const prefetched: HTMLElement[] = [];

let failure: Error | null = null;
let gate: Promise<void> | null = null;

export function __reset(): void {
    mounted.length = 0;
    prefetched.length = 0;
    failure = null;
    gate = null;
}

export function __failWith(error: Error | null): void {
    failure = error;
}

export function __holdMount(): () => void {
    let release: () => void = () => undefined;
    gate = new Promise<void>((resolve) => {
        release = resolve;
    });

    return release;
}

export async function mountIslandNow(element: HTMLElement): Promise<void> {
    mounted.push(element);
    if (gate) {
        await gate;
    }
    if (failure) {
        throw failure;
    }
}

export function prefetchIsland(element: HTMLElement): void {
    prefetched.push(element);
}
