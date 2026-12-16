// This file is part of the MageObsidian - Search project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
const CARD_SELECTOR = '.product-item';
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const ENTRY_DURATION_MS = 240;
const ENTRY_EASING = 'cubic-bezier(0.2, 0, 0, 1)';

export type SwapRunner = <T>(update: () => T) => Promise<T>;

const prefersReducedMotion = (doc: Document): boolean =>
    doc.defaultView?.matchMedia?.(REDUCED_MOTION_QUERY).matches ?? false;

const fadeIn = (card: Element): void => {
    if (typeof card.animate !== 'function') {
        return;
    }
    card.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: ENTRY_DURATION_MS,
        easing: ENTRY_EASING,
    });
};

export function createListingTransition(doc: Document): SwapRunner {
    return async <T>(update: () => T): Promise<T> => {
        const before = new Set(doc.querySelectorAll(CARD_SELECTOR));
        const outcome = update();

        if (!prefersReducedMotion(doc)) {
            doc.querySelectorAll(CARD_SELECTOR).forEach((card) => {
                if (!before.has(card)) {
                    fadeIn(card);
                }
            });
        }

        return outcome;
    };
}
