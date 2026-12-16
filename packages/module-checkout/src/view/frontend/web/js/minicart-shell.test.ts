// This file is part of the MageObsidian - Checkout project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bindMinicartShell, MinicartState, type MinicartShellDeps } from "MageObsidian_Checkout::js/minicart-shell";
import { MINICART_ADDED_EVENT } from "MageObsidian_Checkout::js/minicart-contract";

const PAGE = `
<a href="/checkout/cart" data-minicart-trigger id="trigger"></a>
<dialog id="minicart" data-minicart-dialog data-added-label="Added to your bag" data-load-failed="The bag could not be loaded">
    <p class="sr-only" role="status" data-minicart-live></p>
    <div data-minicart-panel><div data-mage-island></div></div>
    <a data-minicart-checkout data-checkout-url="/checkout" data-sign-in-url="/customer/account/login" href="/checkout">Checkout</a>
</dialog>`;

interface Harness {
    deps: MinicartShellDeps;
    mountPanel: ReturnType<typeof vi.fn>;
    prefetchPanel: ReturnType<typeof vi.fn>;
    notifyFailure: ReturnType<typeof vi.fn>;
    section: { value: unknown };
    emitBefore(event?: Record<string, unknown>): void;
    emitAfter(event: Record<string, unknown>): void;
    stopped: ReturnType<typeof vi.fn>;
}

function harness(overrides: Partial<MinicartShellDeps> = {}): Harness {
    let before: (event: never) => void = () => undefined;
    let after: (event: never) => void = () => undefined;
    const stopped = vi.fn();
    const section = { value: { items: [{ item_id: "15", qty: 2 }] } as unknown };
    const mountPanel = vi.fn(() => Promise.resolve());
    const prefetchPanel = vi.fn();
    const notifyFailure = vi.fn();
    const deps: MinicartShellDeps = {
        cartSection: () => section.value,
        mountPanel,
        prefetchPanel,
        notifyFailure,
        checkoutHref: (checkoutUrl, signInUrl) => (signInUrl ? `${signInUrl}?next=${checkoutUrl}` : checkoutUrl),
        observeAdd: (onBefore, onAfter) => {
            before = onBefore as never;
            after = onAfter as never;

            return stopped;
        },
        ...overrides,
    };

    return {
        deps,
        mountPanel,
        prefetchPanel,
        notifyFailure,
        section,
        emitBefore: (event = {}) => before(event as never),
        emitAfter: (event) => after(event as never),
        stopped,
    };
}

const flush = async (): Promise<void> => {
    for (let turn = 0; turn < 5; turn++) {
        await Promise.resolve();
    }
};

const dialog = (): HTMLDialogElement => document.getElementById("minicart") as HTMLDialogElement;
const trigger = (): HTMLElement => document.getElementById("trigger") as HTMLElement;

function click(target: Element, init: MouseEventInit = {}): MouseEvent {
    const event = new MouseEvent("click", { bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);

    return event;
}

beforeEach(() => {
    document.body.innerHTML = PAGE;
});

afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
});

describe("panel marker", () => {
    it("mounts the island marker inside the panel wrapper", async () => {
        const { deps, mountPanel } = harness();
        bindMinicartShell(document, deps);

        click(trigger());
        await flush();

        expect(mountPanel).toHaveBeenCalledWith(document.querySelector("[data-mage-island]"));
    });

    it("falls back to the wrapper when it carries no marker", async () => {
        document.querySelector("[data-mage-island]")?.remove();
        const { deps, mountPanel } = harness();
        bindMinicartShell(document, deps);

        click(trigger());
        await flush();

        expect(mountPanel).toHaveBeenCalledWith(document.querySelector("[data-minicart-panel]"));
    });
});

describe("opening", () => {
    it("opens the server dialog at once and keeps the link from navigating", () => {
        const { deps } = harness();
        bindMinicartShell(document, deps);

        const event = click(trigger());

        expect(event.defaultPrevented).toBe(true);
        expect(dialog().open).toBe(true);
    });

    it("opens before the panel has been downloaded", () => {
        const { deps, mountPanel } = harness({ mountPanel: () => new Promise<void>(() => undefined) });
        bindMinicartShell(document, deps);

        click(trigger());

        expect(dialog().open).toBe(true);
        expect(dialog().dataset.minicartState).toBe(MinicartState.Loading);
        expect(mountPanel).not.toHaveBeenCalled();
    });

    it("mounts the panel once however often the dialog opens", async () => {
        const { deps, mountPanel } = harness();
        bindMinicartShell(document, deps);

        click(trigger());
        await flush();
        dialog().close();
        click(trigger());
        click(trigger());
        await flush();

        expect(mountPanel).toHaveBeenCalledTimes(1);
        expect(dialog().dataset.minicartState).toBe(MinicartState.Ready);
    });

    it("leaves modified clicks to the browser so the cart opens in a new tab", () => {
        const { deps } = harness();
        bindMinicartShell(document, deps);

        const event = click(trigger(), { ctrlKey: true });

        expect(event.defaultPrevented).toBe(false);
        expect(dialog().open).toBe(false);
    });

    it("wires dialog semantics onto the trigger and tracks its expanded state", () => {
        const { deps } = harness();
        bindMinicartShell(document, deps);

        expect(trigger().getAttribute("aria-haspopup")).toBe("dialog");
        expect(trigger().getAttribute("aria-controls")).toBe("minicart");
        expect(trigger().getAttribute("aria-expanded")).toBe("false");

        click(trigger());
        expect(trigger().getAttribute("aria-expanded")).toBe("true");

        dialog().close();
        dialog().dispatchEvent(new Event("close"));
        expect(trigger().getAttribute("aria-expanded")).toBe("false");
    });

    it("points the checkout link at the sign-in gate when the bag demands it", () => {
        const { deps } = harness();
        bindMinicartShell(document, deps);

        click(trigger());

        expect(document.querySelector<HTMLAnchorElement>("[data-minicart-checkout]")?.getAttribute("href")).toBe(
            "/customer/account/login?next=/checkout",
        );
    });
});

describe("prefetch", () => {
    it.each(["pointerenter", "touchstart", "focusin"])("starts the download on %s without opening", (type) => {
        const { deps, prefetchPanel, mountPanel } = harness();
        bindMinicartShell(document, deps);

        trigger().dispatchEvent(new Event(type));
        trigger().dispatchEvent(new Event(type));

        expect(prefetchPanel).toHaveBeenCalledTimes(1);
        expect(mountPanel).not.toHaveBeenCalled();
        expect(dialog().open).toBe(false);
    });

    it("does not prefetch once the panel is loading", () => {
        const { deps, prefetchPanel } = harness({ mountPanel: () => new Promise<void>(() => undefined) });
        bindMinicartShell(document, deps);

        click(trigger());
        trigger().dispatchEvent(new Event("pointerenter"));

        expect(prefetchPanel).not.toHaveBeenCalled();
    });
});

describe("adding to the bag", () => {
    it("opens the dialog, claims the announcement and announces once", async () => {
        const { deps, mountPanel, emitBefore, emitAfter } = harness();
        bindMinicartShell(document, deps);
        const result: Record<string, unknown> = { ok: true };

        emitBefore();
        emitAfter({ result });
        await flush();

        expect(dialog().open).toBe(true);
        expect(result.announced).toBe(true);
        expect(mountPanel).toHaveBeenCalledTimes(1);
        expect(document.querySelector("[data-minicart-live]")?.textContent).toBe("Added to your bag");
    });

    it("hands the quantities from before the add to the panel", async () => {
        const { deps, emitBefore, emitAfter, section } = harness();
        bindMinicartShell(document, deps);
        const received: Array<Record<string, number>> = [];
        document.addEventListener(MINICART_ADDED_EVENT, (event) => received.push((event as CustomEvent).detail.before));

        emitBefore();
        section.value = { items: [{ item_id: "15", qty: 3 }] };
        emitAfter({ result: { ok: true } });
        await flush();

        expect(received).toEqual([{ "15": 2 }]);
    });

    it("delivers one state per add when two land while the panel downloads", async () => {
        let release: () => void = () => undefined;
        const mountPanel = vi.fn(
            () =>
                new Promise<void>((resolve) => {
                    release = resolve;
                }),
        );
        const { deps, emitBefore, emitAfter, section } = harness({ mountPanel });
        bindMinicartShell(document, deps);
        const received: Array<Record<string, number>> = [];
        document.addEventListener(MINICART_ADDED_EVENT, (event) => received.push((event as CustomEvent).detail.before));

        emitBefore();
        section.value = { items: [{ item_id: "15", qty: 3 }] };
        emitAfter({ result: { ok: true } });
        emitBefore();
        section.value = { items: [{ item_id: "15", qty: 4 }] };
        emitAfter({ result: { ok: true } });
        release();
        await flush();

        expect(mountPanel).toHaveBeenCalledTimes(1);
        expect(received).toEqual([{ "15": 2 }, { "15": 3 }]);
    });

    it("does nothing for an add that failed, so the toast still shows", async () => {
        const { deps, emitBefore, emitAfter, mountPanel } = harness();
        bindMinicartShell(document, deps);
        const result: Record<string, unknown> = { ok: false };

        emitBefore();
        emitAfter({ result });
        await flush();

        expect(dialog().open).toBe(false);
        expect(result.announced).toBeUndefined();
        expect(mountPanel).not.toHaveBeenCalled();
    });

    it("keeps no snapshot for an add that a before observer cancelled", async () => {
        const { deps, emitBefore, emitAfter, section } = harness();
        bindMinicartShell(document, deps);
        const received: Array<Record<string, number>> = [];
        document.addEventListener(MINICART_ADDED_EVENT, (event) => received.push((event as CustomEvent).detail.before));

        emitBefore({ cancelled: true });
        section.value = { items: [{ item_id: "15", qty: 9 }] };
        emitBefore();
        emitAfter({ result: { ok: true } });
        await flush();

        expect(received).toEqual([{ "15": 9 }]);
    });

    it("leaves the dialog out of it when the bag page is already showing", async () => {
        document.body.insertAdjacentHTML("beforeend", "<div data-cart-root></div>");
        const { deps, emitBefore, emitAfter } = harness();
        bindMinicartShell(document, deps);
        const result: Record<string, unknown> = { ok: true };

        emitBefore();
        emitAfter({ result });
        await flush();

        expect(dialog().open).toBe(false);
        expect(result.announced).toBeUndefined();
    });

    it("clears the live message after a moment", async () => {
        vi.useFakeTimers();
        const { deps, emitBefore, emitAfter } = harness();
        bindMinicartShell(document, deps);

        emitBefore();
        emitAfter({ result: { ok: true } });
        await vi.advanceTimersByTimeAsync(4001);

        expect(document.querySelector("[data-minicart-live]")?.textContent).toBe("");
    });

    it("stops reacting to adds once unbound", () => {
        const { deps, stopped } = harness();

        bindMinicartShell(document, deps)();

        expect(stopped).toHaveBeenCalledTimes(1);
    });
});

describe("when the panel cannot be downloaded", () => {
    it("keeps the dialog and its links and says so", async () => {
        const { deps, notifyFailure } = harness({ mountPanel: () => Promise.reject(new Error("chunk")) });
        bindMinicartShell(document, deps);

        click(trigger());
        await flush();

        expect(dialog().open).toBe(true);
        expect(dialog().dataset.minicartState).toBe(MinicartState.Failed);
        expect(document.querySelector("[data-minicart-checkout]")).not.toBeNull();
        expect(notifyFailure).toHaveBeenCalledWith("The bag could not be loaded");
    });

    it("tries again the next time the dialog opens", async () => {
        const mountPanel = vi.fn().mockRejectedValueOnce(new Error("chunk")).mockResolvedValue(undefined);
        const { deps } = harness({ mountPanel });
        bindMinicartShell(document, deps);

        click(trigger());
        await flush();
        dialog().close();
        click(trigger());
        await flush();

        expect(mountPanel).toHaveBeenCalledTimes(2);
        expect(dialog().dataset.minicartState).toBe(MinicartState.Ready);
    });

    it("does not announce the add on the highlight channel when there is nothing to highlight", async () => {
        const { deps, emitBefore, emitAfter } = harness({ mountPanel: () => Promise.reject(new Error("chunk")) });
        bindMinicartShell(document, deps);
        const received: unknown[] = [];
        document.addEventListener(MINICART_ADDED_EVENT, (event) => received.push(event));

        emitBefore();
        emitAfter({ result: { ok: true } });
        await flush();

        expect(received).toEqual([]);
    });
});

describe("when the store switched the minicart off", () => {
    it("binds nothing, so the trigger stays a link to the cart page", () => {
        document.body.innerHTML = '<a href="/checkout/cart" data-minicart-trigger id="trigger"></a>';
        const { deps } = harness();
        const observeAdd = vi.spyOn(deps, "observeAdd");
        bindMinicartShell(document, deps);

        const event = click(trigger());

        expect(event.defaultPrevented).toBe(false);
        expect(observeAdd).not.toHaveBeenCalled();
    });
});
