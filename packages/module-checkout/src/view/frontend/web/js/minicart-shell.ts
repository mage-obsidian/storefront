// This file is part of the MageObsidian - Checkout project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import events from "MageObsidian_ModernFrontend::js/events";
import { customerSections } from "MageObsidian_ModernFrontend::js/customer-sections";
import { MutationPhase, mutationEvent } from "mage-obsidian/runtime/mutationEvent.ts";
import { CART_DOMAIN, CartOperation } from "MageObsidian_Storefront::js/cart-contract";
import type { CartEvent } from "MageObsidian_Storefront::js/useCart";
import { NotificationTone, notify } from "MageObsidian_Storefront::js/notifications";
import { checkoutDestination } from "MageObsidian_Checkout::js/guest-checkout-gate";
import {
    MINICART_ADDED_EVENT,
    MINICART_DIALOG,
    MINICART_PANEL,
    MINICART_TRIGGER,
    quantitiesByItem,
    type MinicartAddedDetail,
} from "MageObsidian_Checkout::js/minicart-contract";

export const ADD_BEFORE = mutationEvent(CART_DOMAIN, CartOperation.Add, MutationPhase.Before);
export const ADD_AFTER = mutationEvent(CART_DOMAIN, CartOperation.Add, MutationPhase.After);
export const ISLAND_MARKER = "[data-mage-island]";
export const CART_PAGE_ROOT = "[data-cart-root]";
export const LIVE_REGION = "[data-minicart-live]";
export const CHECKOUT_LINK = "[data-minicart-checkout]";
export const LIVE_MESSAGE_MS = 4000;
export const MAX_PENDING_ADDS = 4;
export const PREFETCH_EVENTS = ["pointerenter", "touchstart", "focusin"] as const;

export const MinicartState = {
    Idle: "idle",
    Loading: "loading",
    Ready: "ready",
    Failed: "failed",
} as const;

export type MinicartState = (typeof MinicartState)[keyof typeof MinicartState];

export interface MinicartShellDeps {
    cartSection(): unknown;
    mountPanel(panel: HTMLElement): Promise<void>;
    prefetchPanel(panel: HTMLElement): void;
    notifyFailure(message: string): void;
    checkoutHref(checkoutUrl: string, signInUrl: string | undefined): string;
    observeAdd(
        before: (event: CartEvent) => void,
        after: (event: CartEvent) => void,
    ): () => void;
}

export const browserDeps: MinicartShellDeps = {
    cartSection: () => customerSections().section("cart"),
    mountPanel: async (panel) => {
        const { mountIslandNow } = await import("MageObsidian_ModernFrontend::js/island-runtime");
        await mountIslandNow(panel);
    },
    prefetchPanel: (panel) => {
        void import("MageObsidian_ModernFrontend::js/island-runtime").then(({ prefetchIsland }) =>
            prefetchIsland(panel),
        );
    },
    notifyFailure: (message) => {
        void notify(message, NotificationTone.Error);
    },
    checkoutHref: checkoutDestination,
    observeAdd: (before, after) => {
        const stopBefore = events.observe(ADD_BEFORE, before, { name: "minicart", sortOrder: 1000 });
        const stopAfter = events.observe(ADD_AFTER, after, { name: "minicart" });

        return () => {
            stopBefore();
            stopAfter();
        };
    },
};

export function bindMinicartShell(root: Document, deps: MinicartShellDeps): () => void {
    const dialog = root.querySelector<HTMLDialogElement>(MINICART_DIALOG);
    const wrapper = dialog?.querySelector<HTMLElement>(MINICART_PANEL) ?? null;
    const panel = wrapper?.querySelector<HTMLElement>(ISLAND_MARKER) ?? wrapper;
    if (!dialog || !panel) {
        return () => undefined;
    }

    const controller = new AbortController();
    const { signal } = controller;
    const triggers = Array.from(root.querySelectorAll<HTMLElement>(MINICART_TRIGGER));
    const pendingBefore: Array<Record<string, number>> = [];
    let state: MinicartState = MinicartState.Idle;
    let loading: Promise<boolean> | null = null;
    let liveTimer: ReturnType<typeof setTimeout> | undefined;

    const setState = (next: MinicartState): void => {
        state = next;
        dialog.dataset.minicartState = next;
    };

    const syncExpanded = (): void => {
        for (const trigger of triggers) {
            trigger.setAttribute("aria-expanded", dialog.open ? "true" : "false");
        }
    };

    const refreshCheckoutLink = (): void => {
        const link = dialog.querySelector<HTMLAnchorElement>(CHECKOUT_LINK);
        const checkoutUrl = link?.dataset.checkoutUrl;
        if (link && checkoutUrl) {
            link.href = deps.checkoutHref(checkoutUrl, link.dataset.signInUrl);
        }
    };

    const loadPanel = (): Promise<boolean> => {
        if (state === MinicartState.Ready) {
            return Promise.resolve(true);
        }
        if (loading) {
            return loading;
        }
        setState(MinicartState.Loading);
        loading = deps.mountPanel(panel).then(
            () => {
                setState(MinicartState.Ready);
                loading = null;

                return true;
            },
            () => {
                setState(MinicartState.Failed);
                loading = null;
                deps.notifyFailure(dialog.dataset.loadFailed ?? "");

                return false;
            },
        );

        return loading;
    };

    const open = (): void => {
        refreshCheckoutLink();
        if (!dialog.open) {
            dialog.showModal();
        }
        syncExpanded();
        void loadPanel();
    };

    const announce = (): void => {
        const region = dialog.querySelector<HTMLElement>(LIVE_REGION);
        if (!region) {
            return;
        }
        region.textContent = "";
        region.textContent = dialog.dataset.addedLabel ?? "";
        clearTimeout(liveTimer);
        liveTimer = setTimeout(() => {
            region.textContent = "";
        }, LIVE_MESSAGE_MS);
    };

    for (const trigger of triggers) {
        trigger.setAttribute("aria-haspopup", "dialog");
        trigger.setAttribute("aria-controls", dialog.id);
        trigger.setAttribute("aria-expanded", "false");
        trigger.addEventListener(
            "click",
            (event) => {
                if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey) {
                    return;
                }
                event.preventDefault();
                open();
            },
            { signal },
        );
        let prefetched = false;
        for (const type of PREFETCH_EVENTS) {
            trigger.addEventListener(
                type,
                () => {
                    if (!prefetched && state === MinicartState.Idle) {
                        prefetched = true;
                        deps.prefetchPanel(panel);
                    }
                },
                { signal, passive: true },
            );
        }
    }

    dialog.addEventListener("close", syncExpanded, { signal });

    const stopAdd = deps.observeAdd(
        (event) => {
            if (event.cancelled) {
                return;
            }
            pendingBefore.push(quantitiesByItem(deps.cartSection()));
            if (pendingBefore.length > MAX_PENDING_ADDS) {
                pendingBefore.shift();
            }
        },
        (event) => {
            const before = pendingBefore.shift() ?? {};
            if (!event.result?.ok || root.querySelector(CART_PAGE_ROOT) !== null) {
                return;
            }
            event.result.announced = true;
            open();
            announce();
            void loadPanel().then((ready) => {
                if (ready) {
                    root.dispatchEvent(
                        new CustomEvent<MinicartAddedDetail>(MINICART_ADDED_EVENT, { detail: { before } }),
                    );
                }
            });
        },
    );

    signal.addEventListener("abort", () => {
        stopAdd();
        clearTimeout(liveTimer);
    });

    return () => controller.abort();
}

export const unbindDocument: () => void =
    typeof document === "undefined" ? () => undefined : bindMinicartShell(document, browserDeps);
