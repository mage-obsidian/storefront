// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LEGACY_TOAST_EVENT, NotificationTone, notify, onNotification } from "MageObsidian_Storefront::js/notifications";
import { bindToastLoader, type ToastLoaderDeps } from "MageObsidian_Storefront::js/toast-loader";
import { __reset } from "MageObsidian_ModernFrontend::js/events";

const flush = async (): Promise<void> => {
    for (let turn = 0; turn < 6; turn++) {
        await Promise.resolve();
    }
};

function page(): void {
    document.body.innerHTML =
        '<div data-toast-host></div><p role="status" data-toast-fallback></p><p role="alert" data-toast-fallback></p>';
}

function deps(overrides: Partial<ToastLoaderDeps> = {}): ToastLoaderDeps {
    return { mount: vi.fn(async () => undefined), replay: vi.fn(), ...overrides };
}

let release: () => void = () => undefined;

beforeEach(() => {
    __reset();
    onNotification(() => undefined)();
    page();
});

afterEach(() => {
    release();
    document.body.innerHTML = "";
});

describe("toast loader", () => {
    it("does not load the toast component when nothing is announced", async () => {
        const d = deps();
        release = bindToastLoader(document, d);

        await flush();

        expect(d.mount).not.toHaveBeenCalled();
    });

    it("loads once for several notices and replays them in order", async () => {
        const d = deps();
        release = bindToastLoader(document, d);

        void notify("first", NotificationTone.Success);
        void notify("second", NotificationTone.Warning);
        void notify("third", NotificationTone.Error);
        await flush();

        expect(d.mount).toHaveBeenCalledTimes(1);
        expect(d.mount).toHaveBeenCalledWith(document.querySelector("[data-toast-host]"));
        expect((d.replay as ReturnType<typeof vi.fn>).mock.calls.map(([event]) => event.message)).toEqual([
            "first",
            "second",
            "third",
        ]);
    });

    it("picks up notices that were emitted before the loader started", async () => {
        void notify("early", NotificationTone.Notice);
        const d = deps();
        release = bindToastLoader(document, d);

        await flush();

        expect((d.replay as ReturnType<typeof vi.fn>).mock.calls.map(([event]) => event.message)).toEqual(["early"]);
    });

    it("keeps buffering notices that arrive while the component downloads", async () => {
        let finish: () => void = () => undefined;
        const d = deps({ mount: vi.fn(() => new Promise<void>((resolve) => (finish = resolve))) });
        release = bindToastLoader(document, d);

        void notify("one", NotificationTone.Success);
        await flush();
        void notify("two", NotificationTone.Success);
        await flush();
        expect(d.replay).not.toHaveBeenCalled();

        finish();
        await flush();

        expect((d.replay as ReturnType<typeof vi.fn>).mock.calls.map(([event]) => event.message)).toEqual([
            "one",
            "two",
        ]);
        expect(d.mount).toHaveBeenCalledTimes(1);
    });

    it("loads on the legacy toast event and carries its detail", async () => {
        const d = deps();
        release = bindToastLoader(document, d);

        window.dispatchEvent(new CustomEvent(LEGACY_TOAST_EVENT, { detail: { message: "legacy" } }));
        await flush();

        expect(d.mount).toHaveBeenCalledTimes(1);
        expect(d.replay).toHaveBeenCalledWith({ message: "legacy", tone: NotificationTone.Success });
    });

    it("ignores a legacy event without a message", async () => {
        const d = deps();
        release = bindToastLoader(document, d);

        window.dispatchEvent(new CustomEvent(LEGACY_TOAST_EVENT, { detail: {} }));
        await flush();

        expect(d.mount).not.toHaveBeenCalled();
    });

    it("stops listening once the component is in place, so nothing is replayed twice", async () => {
        const d = deps();
        release = bindToastLoader(document, d);
        void notify("one", NotificationTone.Success);
        await flush();

        window.dispatchEvent(new CustomEvent(LEGACY_TOAST_EVENT, { detail: { message: "later" } }));
        await flush();

        expect(d.replay).toHaveBeenCalledTimes(1);
        expect(d.mount).toHaveBeenCalledTimes(1);
    });

    it("announces in the server live regions when the component cannot be loaded", async () => {
        const d = deps({ mount: vi.fn(async () => Promise.reject(new Error("offline"))) });
        release = bindToastLoader(document, d);

        void notify("saved", NotificationTone.Success);
        void notify("<b>broke</b>", NotificationTone.Error, { html: true });
        await flush();

        expect(document.querySelector('[role="status"]')?.textContent).toBe("saved");
        expect(document.querySelector('[role="alert"]')?.textContent).toBe("broke");
        expect(d.replay).not.toHaveBeenCalled();
    });

    it("does not pile up notices after a failed load", async () => {
        const d = deps({ mount: vi.fn(async () => Promise.reject(new Error("offline"))) });
        release = bindToastLoader(document, d);
        void notify("first", NotificationTone.Success);
        await flush();

        void notify("second", NotificationTone.Success);
        await flush();

        expect(d.mount).toHaveBeenCalledTimes(1);
        expect(document.querySelector('[role="status"]')?.textContent).toBe("first");
    });

    it("falls back to the live regions when the host is missing", async () => {
        document.querySelector("[data-toast-host]")?.remove();
        const d = deps();
        release = bindToastLoader(document, d);

        void notify("hello", NotificationTone.Notice);
        await flush();

        expect(d.mount).not.toHaveBeenCalled();
        expect(document.querySelector('[role="status"]')?.textContent).toBe("hello");
    });
});
