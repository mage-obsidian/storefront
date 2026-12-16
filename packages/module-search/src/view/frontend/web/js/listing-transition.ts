// This file is part of the MageObsidian - Search project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
const CARD_SELECTOR = '.product-item';
const CARD_KEY_PREFIX = 'product-item--';
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const MODAL_SELECTOR = 'dialog[open]';
const MOVE_DURATION_MS = 280;
const ENTRY_DURATION_MS = 220;
const EASING = 'cubic-bezier(0.2, 0, 0, 1)';
const MOVE_THRESHOLD_PX = 1;

export type SwapRunner = <T>(update: () => T) => Promise<T>;

type Origin = { left: number; top: number };

const prefersReducedMotion = (doc: Document): boolean =>
    doc.defaultView?.matchMedia?.(REDUCED_MOTION_QUERY).matches ?? false;

const hasModalOpen = (doc: Document): boolean => doc.querySelector(MODAL_SELECTOR) !== null;

const supportsAnimation = (doc: Document): boolean => typeof doc.documentElement.animate === 'function';

const cardKey = (card: Element): string | null => {
    const modifier = Array.from(card.classList).find((name) => name.startsWith(CARD_KEY_PREFIX));
    if (modifier) {
        return modifier;
    }
    const productId = card.getAttribute('data-product-id');
    if (productId) {
        return `id:${productId}`;
    }
    const href = card.querySelector('a[href]')?.getAttribute('href');
    return href ? `href:${href}` : null;
};

const snapshot = (doc: Document): Map<string, Origin> => {
    const origins = new Map<string, Origin>();
    doc.querySelectorAll(CARD_SELECTOR).forEach((card) => {
        const key = cardKey(card);
        if (key !== null) {
            const { left, top } = card.getBoundingClientRect();
            origins.set(key, { left, top });
        }
    });
    return origins;
};

export function createListingTransition(doc: Document): SwapRunner {
    let running: Animation[] = [];

    const cancelRunning = (): void => {
        running.forEach((animation) => animation.cancel?.());
        running = [];
    };

    const play = (card: Element, keyframes: Keyframe[], duration: number): void => {
        const animation = card.animate(keyframes, { duration, easing: EASING });
        running.push(animation);
    };

    const animateCards = (origins: Map<string, Origin>): void => {
        doc.querySelectorAll(CARD_SELECTOR).forEach((card) => {
            const key = cardKey(card);
            const origin = key === null ? undefined : origins.get(key);
            if (origin === undefined) {
                play(card, [
                    { opacity: 0, transform: 'scale(0.98)' },
                    { opacity: 1, transform: 'scale(1)' },
                ], ENTRY_DURATION_MS);
                return;
            }
            const { left, top } = card.getBoundingClientRect();
            const dx = origin.left - left;
            const dy = origin.top - top;
            if (Math.abs(dx) > MOVE_THRESHOLD_PX || Math.abs(dy) > MOVE_THRESHOLD_PX) {
                play(card, [
                    { transform: `translate(${dx}px, ${dy}px)` },
                    { transform: 'translate(0, 0)' },
                ], MOVE_DURATION_MS);
            }
        });
    };

    return async <T>(update: () => T): Promise<T> => {
        if (prefersReducedMotion(doc) || !supportsAnimation(doc) || hasModalOpen(doc)) {
            cancelRunning();
            return update();
        }

        const origins = snapshot(doc);
        cancelRunning();
        const outcome = update();
        animateCards(origins);

        return outcome;
    };
}
