// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import {
    LEGACY_TOAST_EVENT,
    NotificationTone,
    notify,
    onNotification,
    plainText,
    type NotificationEvent,
} from "MageObsidian_Storefront::js/notifications";

export const HOST_SELECTOR = "[data-toast-host]";
export const FALLBACK_SELECTOR = "[data-toast-fallback]";

export interface ToastLoaderDeps {
    mount(host: HTMLElement): Promise<void>;
    replay(event: NotificationEvent): void;
}

export const browserDeps: ToastLoaderDeps = {
    mount: async (host) => {
        const { mountIslandNow } = await import("MageObsidian_ModernFrontend::js/island-runtime");
        await mountIslandNow(host);
    },
    replay: (event) => {
        const { message, tone, html, durationMs } = event;
        void notify(message, tone, { html, durationMs });
    },
};

function normalize(detail: Partial<NotificationEvent> | undefined): NotificationEvent | null {
    if (!detail?.message) {
        return null;
    }

    return { ...detail, message: detail.message, tone: detail.tone ?? NotificationTone.Success };
}

function announceFallback(doc: Document, event: NotificationEvent): void {
    const regions = Array.from(doc.querySelectorAll<HTMLElement>(FALLBACK_SELECTOR));
    const assertive = event.tone === NotificationTone.Error;
    const region = regions.find((candidate) =>
        assertive ? candidate.getAttribute("role") === "alert" : candidate.getAttribute("role") === "status",
    );
    if (region) {
        region.textContent = plainText(event.message, event.html);
    }
}

export function bindToastLoader(doc: Document, deps: ToastLoaderDeps = browserDeps): () => void {
    const buffer: NotificationEvent[] = [];
    let loading = false;
    let settled = false;
    let stop: () => void = () => undefined;

    const view = doc.defaultView;
    const legacy = (event: Event): void => {
        const normalized = normalize((event as CustomEvent).detail);
        if (normalized) {
            receive(normalized);
        }
    };

    function release(): void {
        settled = true;
        stop();
        view?.removeEventListener(LEGACY_TOAST_EVENT, legacy);
    }

    async function load(): Promise<void> {
        const host = doc.querySelector<HTMLElement>(HOST_SELECTOR);
        try {
            if (!host) {
                throw new Error("Toast host is missing.");
            }
            await deps.mount(host.matches("[data-mage-island]") ? host : (host.querySelector<HTMLElement>("[data-mage-island]") ?? host));
        } catch {
            release();
            buffer.splice(0).forEach((event) => announceFallback(doc, event));
            return;
        }
        release();
        buffer.splice(0).forEach((event) => deps.replay(event));
    }

    function receive(event: NotificationEvent): void {
        if (settled) {
            return;
        }
        buffer.push(event);
        if (!loading) {
            loading = true;
            void load();
        }
    }

    stop = onNotification(receive);
    if (settled) {
        stop();
    }
    view?.addEventListener(LEGACY_TOAST_EVENT, legacy);

    return release;
}

if (typeof document !== "undefined") {
    bindToastLoader(document);
}
