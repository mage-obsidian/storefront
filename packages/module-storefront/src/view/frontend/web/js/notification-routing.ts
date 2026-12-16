// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { sanitizeHtml } from "MageObsidian_ModernFrontend::js/safe-html";
import { isPersistentTone, toastKey, type NotificationEvent } from "MageObsidian_Storefront::js/notifications";

export const NOTIFICATION_REGION_ATTRIBUTE = "data-dialog-notices";

export const NotificationRoute = {
    Toast: "toast",
    Dialog: "dialog",
    Deferred: "deferred",
} as const;

export type NotificationRoute = (typeof NotificationRoute)[keyof typeof NotificationRoute];

export type ModalPredicate = (dialog: HTMLDialogElement) => boolean;

const matchesModal: ModalPredicate = (dialog) => dialog.matches(":modal");

export function activeModal(doc: Document = document, isModal: ModalPredicate = matchesModal): HTMLDialogElement | null {
    const modals = Array.from(doc.querySelectorAll<HTMLDialogElement>("dialog[open]")).filter(isModal);
    if (modals.length === 0) {
        return null;
    }

    const focused = doc.activeElement;
    const holder = modals.filter((dialog) => focused !== null && dialog.contains(focused));

    return holder.length > 0 ? holder[holder.length - 1] : modals[modals.length - 1];
}

export function noticeRegion(modal: HTMLDialogElement): HTMLElement | null {
    return modal.querySelector<HTMLElement>(`[${NOTIFICATION_REGION_ATTRIBUTE}]`);
}

export function routeNotification(event: Pick<NotificationEvent, "tone">, modal: HTMLDialogElement | null): NotificationRoute {
    if (modal === null) {
        return NotificationRoute.Toast;
    }

    if (isPersistentTone(event.tone) && noticeRegion(modal) !== null) {
        return NotificationRoute.Dialog;
    }

    return NotificationRoute.Deferred;
}

const waiting = new WeakMap<HTMLDialogElement, NotificationEvent[]>();

export function deferUntilClose(
    modal: HTMLDialogElement,
    event: NotificationEvent,
    redeliver: (event: NotificationEvent) => void,
): void {
    const queue = waiting.get(modal);
    if (queue) {
        queue.push(event);
        return;
    }

    const created = [event];
    waiting.set(modal, created);
    modal.addEventListener(
        "close",
        () => {
            waiting.delete(modal);
            created.forEach(redeliver);
        },
        { once: true },
    );
}

export const DIALOG_NOTICE_ATTRIBUTE = "data-dialog-notice";

const DISMISS_KEY = "Escape";

export function showInRegion(region: HTMLElement, event: NotificationEvent, dismissLabel: string): HTMLElement {
    const key = toastKey(event);
    const existing = Array.from(region.querySelectorAll<HTMLElement>(`[${DIALOG_NOTICE_ATTRIBUTE}]`)).find(
        (notice) => notice.dataset.key === key,
    );
    if (existing) {
        const count = Number(existing.dataset.count ?? "1") + 1;
        existing.dataset.count = String(count);
        const badge = existing.querySelector<HTMLElement>("[data-dialog-notice-count]");
        if (badge) {
            badge.textContent = `\u00d7${count}`;
        }
        return existing;
    }

    const doc = region.ownerDocument;
    const notice = doc.createElement("div");
    notice.setAttribute(DIALOG_NOTICE_ATTRIBUTE, "");
    notice.className = "dialog-notice";
    notice.dataset.tone = event.tone;
    notice.dataset.key = key;
    notice.dataset.count = "1";

    const text = doc.createElement("span");
    text.className = "dialog-notice__text";
    if (event.html) {
        text.append(sanitizeHtml(event.message, doc));
    } else {
        text.textContent = event.message;
    }

    const badge = doc.createElement("span");
    badge.className = "dialog-notice__count";
    badge.setAttribute("data-dialog-notice-count", "");

    const dismiss = doc.createElement("button");
    dismiss.type = "button";
    dismiss.className = "dialog-notice__dismiss";
    dismiss.setAttribute("aria-label", dismissLabel);
    dismiss.textContent = "\u00d7";

    const remove = (): void => {
        const hadFocus = notice.contains(doc.activeElement);
        notice.remove();
        if (hadFocus) {
            region.closest("dialog")?.focus();
        }
    };
    dismiss.addEventListener("click", remove);
    notice.addEventListener("keydown", (keyboardEvent) => {
        if (keyboardEvent.key !== DISMISS_KEY) {
            return;
        }
        keyboardEvent.preventDefault();
        keyboardEvent.stopPropagation();
        remove();
    });

    notice.append(text, badge, dismiss);
    region.append(notice);

    return notice;
}
