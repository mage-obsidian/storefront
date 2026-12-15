// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { describe, it, expect, beforeEach } from "vitest";
import {
    MAX_VISIBLE,
    MIN_TRANSIENT_MS,
    MS_PER_CHARACTER,
    NotificationTone,
    admit,
    findDuplicate,
    isPersistentTone,
    notify,
    onNotification,
    plainText,
    resolveToastPolicy,
    toastKey,
} from "./notifications.ts";
import { __reset as __resetEvents } from "MageObsidian_ModernFrontend::js/events";

function drainPending(): void {
    onNotification(() => {})();
}

beforeEach(() => {
    __resetEvents();
    drainPending();
});

describe("notification buffer", () => {
    it("holds a notification raised before any host mounted", async () => {
        await notify("Thank you for registering.", NotificationTone.Success);

        const seen: string[] = [];
        onNotification((event) => seen.push(event.message));

        expect(seen).toEqual(["Thank you for registering."]);
    });

    it("replays the backlog in the order it arrived", async () => {
        await notify("First");
        await notify("Second");

        const seen: string[] = [];
        onNotification((event) => seen.push(event.message));

        expect(seen).toEqual(["First", "Second"]);
    });

    it("delivers straight through once a host is listening", async () => {
        const seen: string[] = [];
        const release = onNotification((event) => seen.push(event.message));

        await notify("Added to cart");
        expect(seen).toEqual(["Added to cart"]);

        release();

        const late: string[] = [];
        onNotification((event) => late.push(event.message));
        expect(late).toEqual([]);
    });

    it("drops the oldest when the backlog outgrows its cap", async () => {
        for (const n of [1, 2, 3, 4, 5, 6, 7]) {
            await notify(`Message ${n}`);
        }

        const seen: string[] = [];
        onNotification((event) => seen.push(event.message));

        expect(seen).toEqual([
            "Message 3",
            "Message 4",
            "Message 5",
            "Message 6",
            "Message 7",
        ]);
    });

    it("carries the tone and options through the backlog", async () => {
        await notify("Please confirm.", NotificationTone.Notice, { html: true, durationMs: 9000 });

        const seen: { tone: string; html?: boolean; durationMs?: number }[] = [];
        onNotification((event) =>
            seen.push({ tone: event.tone, html: event.html, durationMs: event.durationMs }),
        );

        expect(seen).toEqual([
            { tone: NotificationTone.Notice, html: true, durationMs: 9000 },
        ]);
    });
});

describe("resolveToastPolicy", () => {
    it("never dismisses errors and warnings on a timer", () => {
        expect(resolveToastPolicy({ message: "Nope", tone: NotificationTone.Error })).toEqual({
            persistent: true,
            durationMs: null,
        });
        expect(resolveToastPolicy({ message: "Careful", tone: NotificationTone.Warning })).toEqual({
            persistent: true,
            durationMs: null,
        });
    });

    it("keeps errors persistent whatever duration the caller asked for", () => {
        const policy = resolveToastPolicy({ message: "Nope", tone: NotificationTone.Error, durationMs: 1000 });

        expect(policy.durationMs).toBeNull();
    });

    it("gives success and notice the floor of 5000ms plus 60ms per character", () => {
        const message = "Added to cart";
        const expected = MIN_TRANSIENT_MS + MS_PER_CHARACTER * message.length;

        expect(resolveToastPolicy({ message, tone: NotificationTone.Success })).toEqual({
            persistent: false,
            durationMs: expected,
        });
        expect(resolveToastPolicy({ message, tone: NotificationTone.Notice }).durationMs).toBe(expected);
        expect(expected).toBeGreaterThanOrEqual(5000);
    });

    it("grows with the message", () => {
        const short = resolveToastPolicy({ message: "Hi", tone: NotificationTone.Success }).durationMs as number;
        const long = resolveToastPolicy({ message: "x".repeat(200), tone: NotificationTone.Success })
            .durationMs as number;

        expect(long - short).toBe(MS_PER_CHARACTER * 198);
    });

    it("lets the caller extend the time but never shorten it below the floor", () => {
        const floor = MIN_TRANSIENT_MS + MS_PER_CHARACTER * 4;

        expect(resolveToastPolicy({ message: "Done", tone: NotificationTone.Success, durationMs: 20000 }).durationMs).toBe(
            20000,
        );
        expect(resolveToastPolicy({ message: "Done", tone: NotificationTone.Success, durationMs: 100 }).durationMs).toBe(
            floor,
        );
    });

    it("counts the visible text of an html message, not its markup", () => {
        const plain = resolveToastPolicy({ message: "Please confirm.", tone: NotificationTone.Success });
        const html = resolveToastPolicy({
            message: 'Please <a href="/confirm" class="underline">confirm</a>.',
            tone: NotificationTone.Success,
            html: true,
        });

        expect(html.durationMs).toBe(plain.durationMs);
    });
});

describe("plainText", () => {
    it("returns plain messages untouched, markup and all", () => {
        expect(plainText("<b>x</b>")).toBe("<b>x</b>");
    });

    it("strips the markup of an html message", () => {
        expect(plainText("a <b>bold</b> <i>move</i>", true)).toBe("a bold move");
    });
});

describe("isPersistentTone", () => {
    it("is true for error and warning only", () => {
        expect(isPersistentTone(NotificationTone.Error)).toBe(true);
        expect(isPersistentTone(NotificationTone.Warning)).toBe(true);
        expect(isPersistentTone(NotificationTone.Success)).toBe(false);
        expect(isPersistentTone(NotificationTone.Notice)).toBe(false);
    });
});

describe("toastKey", () => {
    it("treats the same tone and message as the same toast, whatever the spacing and case", () => {
        const a = toastKey({ tone: NotificationTone.Success, message: "Added  to cart " });
        const b = toastKey({ tone: NotificationTone.Success, message: "added to cart" });

        expect(a).toBe(b);
    });

    it("tells tones apart", () => {
        expect(toastKey({ tone: NotificationTone.Success, message: "Done" })).not.toBe(
            toastKey({ tone: NotificationTone.Error, message: "Done" }),
        );
    });

    it("compares an html message by its visible text", () => {
        expect(toastKey({ tone: NotificationTone.Notice, message: "Hi <b>you</b>", html: true })).toBe(
            toastKey({ tone: NotificationTone.Notice, message: "Hi you" }),
        );
    });
});

describe("findDuplicate", () => {
    it("finds the active toast with the same key", () => {
        const toasts = [{ key: "a", id: 1 }, { key: "b", id: 2 }];

        expect(findDuplicate(toasts, "b")).toBe(toasts[1]);
        expect(findDuplicate(toasts, "c")).toBeUndefined();
    });
});

describe("admit", () => {
    const toast = (id: number, persistent = false) => ({ id, persistent });

    it("adds a toast while there is room", () => {
        const result = admit([toast(1), toast(2)], toast(3));

        expect(result.toasts.map((t) => t.id)).toEqual([1, 2, 3]);
        expect(result.evicted).toEqual([]);
    });

    it("evicts the oldest transient toast when the stack is full", () => {
        const full = [toast(1), toast(2), toast(3), toast(4)];

        const result = admit(full, toast(5));

        expect(result.toasts.map((t) => t.id)).toEqual([2, 3, 4, 5]);
        expect(result.evicted.map((t) => t.id)).toEqual([1]);
    });

    it("skips persistent toasts when choosing who to evict", () => {
        const full = [toast(1, true), toast(2), toast(3, true), toast(4)];

        const result = admit(full, toast(5));

        expect(result.toasts.map((t) => t.id)).toEqual([1, 3, 4, 5]);
        expect(result.evicted.map((t) => t.id)).toEqual([2]);
    });

    it("lets the stack overflow rather than drop an error", () => {
        const full = [toast(1, true), toast(2, true), toast(3, true), toast(4, true)];

        const result = admit(full, toast(5, true));

        expect(result.toasts).toHaveLength(MAX_VISIBLE + 1);
        expect(result.evicted).toEqual([]);
    });

    it("never evicts the toast being admitted", () => {
        const full = [toast(1, true), toast(2, true), toast(3, true), toast(4, true)];

        const result = admit(full, toast(5));

        expect(result.toasts.map((t) => t.id)).toEqual([1, 2, 3, 4, 5]);
    });

    it("honours a custom limit", () => {
        const result = admit([toast(1), toast(2)], toast(3), 2);

        expect(result.toasts.map((t) => t.id)).toEqual([2, 3]);
    });
});
