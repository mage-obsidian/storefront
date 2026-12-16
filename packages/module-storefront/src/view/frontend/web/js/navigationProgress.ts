// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { i18n } from "mage-obsidian/runtime/i18nCore.ts";
import { PROGRESS_FINISH, PROGRESS_START } from "./progress-events.ts";

const ATTRIBUTE = "data-navigation-progress";
const ACTIVE = "data-active";
const STILL = "data-still";
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

interface NavigateEventLike extends Event {
    destination: { url: string; sameDocument: boolean };
    hashChange: boolean;
    downloadRequest: string | null;
}

export function leavesThePage(event: NavigateEventLike, origin: string): boolean {
    if (event.destination.sameDocument || event.hashChange || event.downloadRequest !== null) {
        return false;
    }

    try {
        return new URL(event.destination.url).origin === origin;
    } catch {
        return false;
    }
}

function createIndicator(doc: Document): HTMLElement {
    const indicator = doc.createElement("div");
    indicator.className = "navigation-progress";
    indicator.setAttribute(ATTRIBUTE, "");
    indicator.setAttribute("role", "status");
    indicator.setAttribute("aria-live", "polite");
    doc.body.appendChild(indicator);

    return indicator;
}

export function bindNavigationProgress(win: Window & typeof globalThis): () => void {
    const navigation = (win as unknown as { navigation?: EventTarget }).navigation;
    const doc = win.document;
    const indicator = createIndicator(doc);
    let pending = 0;
    let navigating = false;

    const render = (): void => {
        if (!navigating && pending === 0) {
            indicator.removeAttribute(ACTIVE);
            indicator.textContent = "";
            return;
        }
        if (indicator.hasAttribute(ACTIVE)) {
            return;
        }
        indicator.toggleAttribute(STILL, win.matchMedia?.(REDUCED_MOTION).matches === true);
        indicator.setAttribute(ACTIVE, "");
        indicator.textContent = i18n.$t("Loading the page");
    };

    const onNavigate = (event: Event): void => {
        navigating = leavesThePage(event as NavigateEventLike, win.location.origin);
        render();
    };

    const onNavigateError = (): void => {
        navigating = false;
        render();
    };

    const onStart = (): void => {
        pending += 1;
        render();
    };

    const onFinish = (): void => {
        pending = Math.max(0, pending - 1);
        render();
    };

    const onPageShow = (event: Event): void => {
        if ((event as PageTransitionEvent).persisted) {
            navigating = false;
            pending = 0;
            render();
        }
    };

    navigation?.addEventListener("navigate", onNavigate);
    navigation?.addEventListener("navigateerror", onNavigateError);
    win.addEventListener(PROGRESS_START, onStart);
    win.addEventListener(PROGRESS_FINISH, onFinish);
    win.addEventListener("pageshow", onPageShow);

    return () => {
        navigation?.removeEventListener("navigate", onNavigate);
        navigation?.removeEventListener("navigateerror", onNavigateError);
        win.removeEventListener(PROGRESS_START, onStart);
        win.removeEventListener(PROGRESS_FINISH, onFinish);
        win.removeEventListener("pageshow", onPageShow);
        indicator.remove();
    };
}

if (typeof window !== "undefined") {
    bindNavigationProgress(window);
}
