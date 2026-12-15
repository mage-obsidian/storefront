// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import events from 'MageObsidian_ModernFrontend::js/events';

export const NOTIFICATION_EVENT = 'notification_add';

/** Kept so inline snippets written against the old CustomEvent keep working. */
export const LEGACY_TOAST_EVENT = 'obsidian:toast';

export const NotificationTone = {
    Success: 'success',
    Error: 'error',
    Warning: 'warning',
    Notice: 'notice',
} as const;

export type NotificationTone = (typeof NotificationTone)[keyof typeof NotificationTone];

export interface NotificationEvent {
    message: string;
    tone: NotificationTone;
    html?: boolean;
    durationMs?: number;
}

export interface NotifyOptions {
    html?: boolean;
    durationMs?: number;
}

declare module 'mage-obsidian/runtime/eventManager.ts' {
    interface StorefrontEventMap {
        [NOTIFICATION_EVENT]: NotificationEvent;
    }
}

const PENDING_LIMIT = 5;

const pending: NotificationEvent[] = [];

function hasSink(): boolean {
    return events.observersOf(NOTIFICATION_EVENT).length > 0;
}

export function onNotification(handler: (event: NotificationEvent) => void): () => void {
    const unobserve = events.observe(NOTIFICATION_EVENT, handler);
    pending.splice(0, pending.length).forEach(handler);
    return unobserve;
}

export function notify(
    message: string,
    tone: NotificationTone = NotificationTone.Success,
    options: NotifyOptions = {},
): Promise<NotificationEvent> {
    const event: NotificationEvent = { message, tone, ...options };
    if (!hasSink()) {
        pending.push(event);
        if (pending.length > PENDING_LIMIT) {
            pending.shift();
        }
        return Promise.resolve(event);
    }
    return events.dispatch(NOTIFICATION_EVENT, event);
}

export const MIN_TRANSIENT_MS = 5000;
export const MS_PER_CHARACTER = 60;
export const MAX_VISIBLE = 4;

export const PERSISTENT_TONES: readonly NotificationTone[] = [NotificationTone.Error, NotificationTone.Warning];

export interface ToastPolicy {
    persistent: boolean;
    durationMs: number | null;
}

export function isPersistentTone(tone: NotificationTone): boolean {
    return PERSISTENT_TONES.includes(tone);
}

export function plainText(message: string, html = false): string {
    if (!html) {
        return message;
    }

    return new DOMParser().parseFromString(message, 'text/html').body.textContent ?? '';
}

export function resolveToastPolicy(event: NotificationEvent): ToastPolicy {
    if (isPersistentTone(event.tone)) {
        return { persistent: true, durationMs: null };
    }

    const length = plainText(event.message, event.html).length;
    const floor = MIN_TRANSIENT_MS + MS_PER_CHARACTER * length;

    return { persistent: false, durationMs: Math.max(floor, event.durationMs ?? 0) };
}

export function toastKey(event: Pick<NotificationEvent, 'tone' | 'message' | 'html'>): string {
    const normalized = plainText(event.message, event.html).replace(/\s+/g, ' ').trim().toLowerCase();

    return `${event.tone}\u0000${normalized}`;
}

export function findDuplicate<T extends { key: string }>(toasts: readonly T[], key: string): T | undefined {
    return toasts.find((toast) => toast.key === key);
}

export function admit<T extends { persistent: boolean }>(
    toasts: readonly T[],
    incoming: T,
    limit: number = MAX_VISIBLE,
): { toasts: T[]; evicted: T[] } {
    const next = [...toasts, incoming];
    const evicted: T[] = [];

    while (next.length > limit) {
        const index = next.findIndex((toast, position) => position < next.length - 1 && !toast.persistent);
        if (index === -1) {
            break;
        }
        evicted.push(...next.splice(index, 1));
    }

    return { toasts: next, evicted };
}
