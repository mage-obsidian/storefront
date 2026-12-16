// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
    NotificationRoute,
    activeModal,
    deferUntilClose,
    noticeRegion,
    routeNotification,
    showInRegion,
} from "MageObsidian_Storefront::js/notification-routing";
import { NotificationTone, type NotificationEvent } from "MageObsidian_Storefront::js/notifications";

const REGION = '<div data-dialog-notices role="alert"></div>';

const build = (markup: string): HTMLDialogElement[] => {
    document.body.innerHTML = markup;
    return Array.from(document.querySelectorAll("dialog"));
};

const modalOnly = (dialog: HTMLDialogElement) => dialog.hasAttribute("data-modal");

afterEach(() => {
    document.body.innerHTML = "";
});

describe("activeModal", () => {
    it("returns null when no dialog is open", () => {
        build("<dialog></dialog>");

        expect(activeModal(document, modalOnly)).toBeNull();
    });

    it("ignores open dialogs that are not modal", () => {
        build("<dialog open></dialog>");

        expect(activeModal(document, modalOnly)).toBeNull();
    });

    it("returns the only open modal", () => {
        const [only] = build("<dialog open data-modal></dialog>");

        expect(activeModal(document, modalOnly)).toBe(only);
    });

    it("prefers the modal that holds the focus", () => {
        const [first] = build(
            '<dialog open data-modal><button id="inside">x</button></dialog><dialog open data-modal></dialog>',
        );
        document.getElementById("inside")?.focus();

        expect(activeModal(document, modalOnly)).toBe(first);
    });

    it("falls back to the last modal in the document when none holds the focus", () => {
        const dialogs = build("<dialog open data-modal></dialog><dialog open data-modal></dialog>");

        expect(activeModal(document, modalOnly)).toBe(dialogs[1]);
    });

    it("asks the browser for :modal by default", () => {
        const [dialog] = build("<dialog open></dialog>");
        const matches = vi.spyOn(dialog, "matches").mockReturnValue(true);

        expect(activeModal(document)).toBe(dialog);
        expect(matches).toHaveBeenCalledWith(":modal");
    });
});

describe("noticeRegion", () => {
    it("finds the declared region", () => {
        const [dialog] = build(`<dialog>${REGION}</dialog>`);

        expect(noticeRegion(dialog)).toBe(dialog.querySelector("[data-dialog-notices]"));
    });

    it("returns null when the dialog declares none", () => {
        const [dialog] = build("<dialog></dialog>");

        expect(noticeRegion(dialog)).toBeNull();
    });
});

describe("routeNotification", () => {
    it("floats every tone when no modal is open", () => {
        Object.values(NotificationTone).forEach((tone) => {
            expect(routeNotification({ tone }, null)).toBe(NotificationRoute.Toast);
        });
    });

    it("places errors and warnings inside a modal that declares a region", () => {
        const [dialog] = build(`<dialog>${REGION}</dialog>`);

        expect(routeNotification({ tone: NotificationTone.Error }, dialog)).toBe(NotificationRoute.Dialog);
        expect(routeNotification({ tone: NotificationTone.Warning }, dialog)).toBe(NotificationRoute.Dialog);
    });

    it("defers success and notice tones while a modal is open", () => {
        const [dialog] = build(`<dialog>${REGION}</dialog>`);

        expect(routeNotification({ tone: NotificationTone.Success }, dialog)).toBe(NotificationRoute.Deferred);
        expect(routeNotification({ tone: NotificationTone.Notice }, dialog)).toBe(NotificationRoute.Deferred);
    });

    it("defers errors when the modal declares no region", () => {
        const [dialog] = build("<dialog></dialog>");

        expect(routeNotification({ tone: NotificationTone.Error }, dialog)).toBe(NotificationRoute.Deferred);
    });
});

describe("deferUntilClose", () => {
    const event = (message: string): NotificationEvent => ({ message, tone: NotificationTone.Success });

    it("holds the events until the dialog closes and then redelivers them in order", () => {
        const [dialog] = build("<dialog></dialog>");
        const redeliver = vi.fn();

        deferUntilClose(dialog, event("one"), redeliver);
        deferUntilClose(dialog, event("two"), redeliver);
        expect(redeliver).not.toHaveBeenCalled();

        dialog.dispatchEvent(new Event("close"));

        expect(redeliver.mock.calls.map(([delivered]) => delivered.message)).toEqual(["one", "two"]);
    });

    it("registers a single close listener per dialog", () => {
        const [dialog] = build("<dialog></dialog>");
        const add = vi.spyOn(dialog, "addEventListener");

        deferUntilClose(dialog, event("one"), vi.fn());
        deferUntilClose(dialog, event("two"), vi.fn());

        expect(add).toHaveBeenCalledTimes(1);
    });

    it("starts a fresh queue after a close", () => {
        const [dialog] = build("<dialog></dialog>");
        const redeliver = vi.fn();

        deferUntilClose(dialog, event("one"), redeliver);
        dialog.dispatchEvent(new Event("close"));
        deferUntilClose(dialog, event("two"), redeliver);
        dialog.dispatchEvent(new Event("close"));

        expect(redeliver).toHaveBeenCalledTimes(2);
    });

    it("keeps queues of different dialogs apart", () => {
        const [first, second] = build("<dialog></dialog><dialog></dialog>");
        const redeliver = vi.fn();

        deferUntilClose(first, event("first"), redeliver);
        deferUntilClose(second, event("second"), redeliver);
        second.dispatchEvent(new Event("close"));

        expect(redeliver.mock.calls.map(([delivered]) => delivered.message)).toEqual(["second"]);
    });
});

describe("showInRegion", () => {
    const failure = (message: string, html = false): NotificationEvent => ({
        message,
        tone: NotificationTone.Error,
        html,
    });

    const region = (): HTMLElement => {
        build(`<dialog open>${REGION}<button id="other">other</button></dialog>`);
        return document.querySelector<HTMLElement>("[data-dialog-notices]") as HTMLElement;
    };

    beforeEach(() => {
        document.body.innerHTML = "";
    });

    it("writes the message as text", () => {
        const target = region();

        showInRegion(target, failure("<b>raw</b>"), "Dismiss");

        expect(target.querySelector(".dialog-notice__text")?.textContent).toBe("<b>raw</b>");
        expect(target.querySelector(".dialog-notice__text b")).toBeNull();
    });

    it("passes allowed html through the sanitizer and drops scripts", () => {
        const target = region();

        showInRegion(target, failure('<strong>kept</strong><script>window.hit = 1</script>', true), "Dismiss");

        expect(target.querySelector(".dialog-notice__text strong")?.textContent).toBe("kept");
        expect(target.querySelector("script")).toBeNull();
    });

    it("groups duplicates and counts them", () => {
        const target = region();

        showInRegion(target, failure("Broke"), "Dismiss");
        showInRegion(target, failure("Broke"), "Dismiss");

        expect(target.querySelectorAll("[data-dialog-notice]")).toHaveLength(1);
        expect(target.querySelector("[data-dialog-notice-count]")?.textContent).toBe("\u00d72");
    });

    it("labels the dismiss button and removes the notice without closing the dialog", () => {
        const target = region();
        const dialog = target.closest("dialog") as HTMLDialogElement;
        const close = vi.fn();
        dialog.addEventListener("close", close);

        showInRegion(target, failure("Broke"), "Dismiss notice");
        const button = target.querySelector<HTMLButtonElement>("button");
        expect(button?.getAttribute("aria-label")).toBe("Dismiss notice");
        button?.click();

        expect(target.querySelector("[data-dialog-notice]")).toBeNull();
        expect(close).not.toHaveBeenCalled();
        expect(dialog.open).toBe(true);
    });

    it("dismisses with Escape from inside the notice and stops it reaching the dialog", () => {
        const target = region();
        const reachedDialog = vi.fn();
        target.closest("dialog")?.addEventListener("keydown", reachedDialog);

        const notice = showInRegion(target, failure("Broke"), "Dismiss");
        const press = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
        notice.querySelector("button")?.dispatchEvent(press);

        expect(press.defaultPrevented).toBe(true);
        expect(reachedDialog).not.toHaveBeenCalled();
        expect(target.querySelector("[data-dialog-notice]")).toBeNull();
    });

    it("hands the focus back to the dialog when the focused notice is dismissed", () => {
        const target = region();
        const dialog = target.closest("dialog") as HTMLDialogElement;
        dialog.tabIndex = -1;

        showInRegion(target, failure("Broke"), "Dismiss");
        const button = target.querySelector<HTMLButtonElement>("button") as HTMLButtonElement;
        button.focus();
        button.click();

        expect(document.activeElement).toBe(dialog);
    });
});
