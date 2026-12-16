// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
    HOVER_CLOSE_DELAY,
    HOVER_OPEN_DELAY,
    MEASURED_ATTRIBUTE,
    bindHeaderLayers,
    clearPlacement,
    closeAllLayers,
    placePanel,
    unbindDocument,
    type LayerDeps,
} from "./header-layers";

interface Harness {
    deps: LayerDeps;
    open: Set<HTMLElement>;
    desktop(): void;
    lock: ReturnType<typeof vi.fn>;
    unlock: ReturnType<typeof vi.fn>;
}

const harness = (overrides: Partial<LayerDeps> = {}): Harness => {
    const open = new Set<HTMLElement>();
    const desktopListeners: Array<() => void> = [];
    const lock = vi.fn();
    const unlock = vi.fn();
    const deps: LayerDeps = {
        canHover: () => true,
        supportsPositionArea: () => false,
        supportsInvokerSource: () => false,
        supportsCommands: () => false,
        isPopoverOpen: (panel) => open.has(panel),
        viewport: () => ({ width: 1280, height: 800 }),
        onDesktop: (listener) => desktopListeners.push(listener),
        lock,
        unlock,
        ...overrides,
    };

    return {
        deps,
        open,
        desktop: () => desktopListeners.forEach((listener) => listener()),
        lock,
        unlock,
    };
};

const stubPopovers = (open: Set<HTMLElement>): void => {
    document.querySelectorAll<HTMLElement>("[popover]").forEach((panel) => {
        Object.assign(panel, {
            showPopover: vi.fn(() => open.add(panel)),
            hidePopover: vi.fn(() => open.delete(panel)),
        });
    });
};

const NAV = `
<nav>
  <div data-layer-hover id="item-a">
    <a href="/a">A</a>
    <button type="button" data-layer-trigger popovertarget="panel-a">v</button>
    <div id="panel-a" popover data-layer-panel><a href="/a/1">A1</a></div>
  </div>
  <div data-layer-hover id="item-b">
    <button type="button" data-layer-trigger popovertarget="panel-b">v</button>
    <div id="panel-b" popover data-layer-panel></div>
  </div>
</nav>`;

const MENU = `
<button type="button" id="opener" data-dialog-open commandfor="menu" command="show-modal">menu</button>
<dialog id="menu" data-layer-dialog>
  <button type="button" id="closer" data-dialog-close commandfor="menu" command="close">x</button>
  <div id="content"><a href="/x">x</a></div>
  <button type="button" id="toggle" data-accordion-toggle aria-controls="region" aria-expanded="false">+</button>
  <ul id="region" hidden><li>child</li></ul>
</dialog>`;

const pointer = (target: Element, type: string, pointerType = "mouse"): void => {
    const event = new Event(type);
    Object.defineProperty(event, "pointerType", { value: pointerType });
    target.dispatchEvent(event);
};

const stubDialog = (): HTMLDialogElement => {
    const dialog = document.getElementById("menu") as HTMLDialogElement;
    Object.assign(dialog, {
        showModal: vi.fn(() => dialog.setAttribute("open", "")),
        close: vi.fn(() => {
            dialog.removeAttribute("open");
            dialog.dispatchEvent(new Event("close"));
        }),
    });

    return dialog;
};

beforeAll(() => {
    unbindDocument();
});

const unbinders: Array<() => void> = [];

const bind = (deps: LayerDeps): void => {
    unbinders.push(bindHeaderLayers(document, deps));
};

beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = "";
});

afterEach(() => {
    unbinders.splice(0).forEach((unbind) => unbind());
    vi.useRealTimers();
});

describe("pointer opening", () => {
    const mount = (overrides: Partial<LayerDeps> = {}): Harness => {
        document.body.innerHTML = NAV;
        const env = harness(overrides);
        stubPopovers(env.open);
        bind(env.deps);

        return env;
    };

    it("opens the panel after a short hover", () => {
        const env = mount();
        const panel = document.getElementById("panel-a") as HTMLElement;

        pointer(document.getElementById("item-a") as Element, "pointerenter");
        expect(env.open.has(panel)).toBe(false);
        vi.advanceTimersByTime(HOVER_OPEN_DELAY);

        expect(env.open.has(panel)).toBe(true);
        expect(panel.showPopover).toHaveBeenCalledWith({
            source: document.querySelector("#item-a [data-layer-trigger]"),
        });
    });

    it("does not open when the pointer only grazes the item", () => {
        const env = mount();

        pointer(document.getElementById("item-a") as Element, "pointerenter");
        vi.advanceTimersByTime(HOVER_OPEN_DELAY - 1);
        pointer(document.getElementById("item-a") as Element, "pointerleave");
        vi.advanceTimersByTime(HOVER_CLOSE_DELAY * 2);

        expect(env.open.size).toBe(0);
    });

    it("closes after the pointer leaves for good", () => {
        const env = mount();
        const item = document.getElementById("item-a") as Element;

        pointer(item, "pointerenter");
        vi.advanceTimersByTime(HOVER_OPEN_DELAY);
        pointer(item, "pointerleave");
        vi.advanceTimersByTime(HOVER_CLOSE_DELAY);

        expect(env.open.size).toBe(0);
    });

    it("keeps the panel while the pointer travels back before the close delay ends", () => {
        const env = mount();
        const item = document.getElementById("item-a") as Element;

        pointer(item, "pointerenter");
        vi.advanceTimersByTime(HOVER_OPEN_DELAY);
        pointer(item, "pointerleave");
        vi.advanceTimersByTime(HOVER_CLOSE_DELAY - 10);
        pointer(item, "pointerenter");
        vi.advanceTimersByTime(HOVER_CLOSE_DELAY * 2);

        expect(env.open.size).toBe(1);
    });

    it("ignores touch and pen pointers", () => {
        const env = mount();

        pointer(document.getElementById("item-a") as Element, "pointerenter", "touch");
        pointer(document.getElementById("item-a") as Element, "pointerenter", "pen");
        vi.advanceTimersByTime(HOVER_OPEN_DELAY * 2);

        expect(env.open.size).toBe(0);
    });

    it("ignores hover on devices that cannot hover", () => {
        const env = mount({ canHover: () => false });

        pointer(document.getElementById("item-a") as Element, "pointerenter");
        vi.advanceTimersByTime(HOVER_OPEN_DELAY * 2);

        expect(env.open.size).toBe(0);
    });

    it("falls back to a bare showPopover when the source option is rejected", () => {
        const env = mount();
        const panel = document.getElementById("panel-a") as HTMLElement;
        const calls: unknown[] = [];
        Object.assign(panel, {
            showPopover: vi.fn((options?: unknown) => {
                calls.push(options);
                if (options) {
                    throw new TypeError("unsupported");
                }
                env.open.add(panel);
            }),
        });

        pointer(document.getElementById("item-a") as Element, "pointerenter");
        vi.advanceTimersByTime(HOVER_OPEN_DELAY);

        expect(calls).toHaveLength(2);
        expect(env.open.has(panel)).toBe(true);
    });

    it("does not reopen a panel that is already open", () => {
        const env = mount();
        const panel = document.getElementById("panel-a") as HTMLElement;
        env.open.add(panel);

        pointer(document.getElementById("item-a") as Element, "pointerenter");
        vi.advanceTimersByTime(HOVER_OPEN_DELAY);

        expect(panel.showPopover).not.toHaveBeenCalled();
    });
});

describe("panel position", () => {
    const rect = {
        top: 20,
        bottom: 52,
        left: 300,
        right: 340,
        width: 40,
        height: 32,
        x: 300,
        y: 20,
        toJSON: () => ({}),
    };

    const toggle = (panel: HTMLElement, newState: string, source: Element | null = null): void => {
        const event = new Event("beforetoggle", { bubbles: false });
        Object.defineProperty(event, "newState", { value: newState });
        Object.defineProperty(event, "source", { value: source });
        panel.dispatchEvent(event);
    };

    const mount = (overrides: Partial<LayerDeps> = {}): HTMLElement => {
        document.body.innerHTML = NAV;
        const env = harness(overrides);
        bind(env.deps);
        const trigger = document.querySelector("#item-a [data-layer-trigger]") as HTMLElement;
        trigger.getBoundingClientRect = () => rect as DOMRect;

        return document.getElementById("panel-a") as HTMLElement;
    };

    it("measures the trigger and writes properties, never inline declarations", () => {
        const panel = mount();

        toggle(panel, "open");

        expect(panel.style.getPropertyValue("--layer-top")).toBe("52px");
        expect(panel.style.getPropertyValue("--layer-left")).toBe("300px");
        expect(panel.style.getPropertyValue("--layer-right")).toBe("940px");
        expect(panel.style.getPropertyValue("--layer-max-height")).toBe("732px");
        expect(panel.hasAttribute(MEASURED_ATTRIBUTE)).toBe(true);
        expect(panel.getAttribute("style")).not.toMatch(/(^|;)\s*(top|left|position)\s*:/);
    });

    it("leaves positioning to the anchor when the browser can do it", () => {
        const panel = mount({ supportsPositionArea: () => true });

        toggle(panel, "open", document.querySelector("#item-a [data-layer-trigger]"));

        expect(panel.hasAttribute(MEASURED_ATTRIBUTE)).toBe(false);
        expect(panel.style.getPropertyValue("--layer-top")).toBe("");
    });

    it("still measures an anchor-capable browser that cannot take a script source", () => {
        const panel = mount({
            supportsPositionArea: () => true,
            supportsInvokerSource: () => false,
        });

        toggle(panel, "open");

        expect(panel.hasAttribute(MEASURED_ATTRIBUTE)).toBe(true);
    });

    it("clears the measurement when the panel closes", () => {
        const panel = mount();

        toggle(panel, "open");
        toggle(panel, "closed");

        expect(panel.hasAttribute(MEASURED_ATTRIBUTE)).toBe(false);
        expect(panel.style.getPropertyValue("--layer-top")).toBe("");
    });

    it("ignores popovers that are not header panels", () => {
        document.body.innerHTML = `<div id="other" popover></div>`;
        bind(harness().deps);
        const other = document.getElementById("other") as HTMLElement;

        toggle(other, "open");

        expect(other.hasAttribute(MEASURED_ATTRIBUTE)).toBe(false);
    });

    it("never lets the max height go negative", () => {
        const panel = mount({ viewport: () => ({ width: 1280, height: 40 }) });

        toggle(panel, "open");

        expect(panel.style.getPropertyValue("--layer-max-height")).toBe("0px");
    });

    it("exposes placement helpers that round-trip", () => {
        const panel = mount();
        const trigger = document.querySelector("#item-a [data-layer-trigger]") as HTMLElement;

        placePanel(panel, trigger, harness().deps);
        expect(panel.hasAttribute(MEASURED_ATTRIBUTE)).toBe(true);
        clearPlacement(panel);

        expect(panel.hasAttribute(MEASURED_ATTRIBUTE)).toBe(false);
    });

    it("closes measured panels on scroll but not when the panel itself scrolls", () => {
        document.body.innerHTML = NAV;
        const env = harness();
        stubPopovers(env.open);
        bind(env.deps);
        const panel = document.getElementById("panel-a") as HTMLElement;
        panel.setAttribute(MEASURED_ATTRIBUTE, "");
        env.open.add(panel);

        panel.dispatchEvent(new Event("scroll"));
        expect(env.open.has(panel)).toBe(true);

        document.dispatchEvent(new Event("scroll"));
        expect(env.open.has(panel)).toBe(false);
    });

    it("closes measured panels on resize", () => {
        document.body.innerHTML = NAV;
        const env = harness();
        stubPopovers(env.open);
        bind(env.deps);
        const panel = document.getElementById("panel-a") as HTMLElement;
        panel.setAttribute(MEASURED_ATTRIBUTE, "");
        env.open.add(panel);

        window.dispatchEvent(new Event("resize"));

        expect(env.open.has(panel)).toBe(false);
    });
});

describe("mobile dialog", () => {
    const mount = (
        overrides: Partial<LayerDeps> = {},
    ): { env: Harness; dialog: HTMLDialogElement } => {
        document.body.innerHTML = MENU;
        const dialog = stubDialog();
        const env = harness(overrides);
        bind(env.deps);

        return { env, dialog };
    };

    it("opens with showModal where invoker commands are missing", () => {
        const { dialog } = mount();

        (document.getElementById("opener") as HTMLElement).click();

        expect(dialog.showModal).toHaveBeenCalledTimes(1);
    });

    it("leaves opening to the browser where invoker commands exist", () => {
        const { dialog } = mount({ supportsCommands: () => true });

        (document.getElementById("opener") as HTMLElement).click();
        (document.getElementById("closer") as HTMLElement).click();

        expect(dialog.showModal).not.toHaveBeenCalled();
        expect(dialog.close).not.toHaveBeenCalled();
    });

    it("does not reopen an open dialog", () => {
        const { dialog } = mount();
        dialog.setAttribute("open", "");

        (document.getElementById("opener") as HTMLElement).click();

        expect(dialog.showModal).not.toHaveBeenCalled();
    });

    it("closes from its close button", () => {
        const { dialog } = mount();

        (document.getElementById("closer") as HTMLElement).click();

        expect(dialog.close).toHaveBeenCalledTimes(1);
    });

    it("ignores a control that points at no dialog", () => {
        document.body.innerHTML = `<button type="button" id="lost" data-dialog-open commandfor="missing">x</button>`;
        bind(harness().deps);

        expect(() => (document.getElementById("lost") as HTMLElement).click()).not.toThrow();
    });

    it("closes on a click on the backdrop but not on its content", () => {
        const { dialog } = mount();

        (document.getElementById("content") as HTMLElement).click();
        expect(dialog.close).not.toHaveBeenCalled();

        dialog.click();
        expect(dialog.close).toHaveBeenCalledTimes(1);
    });

    it("locks the scroll once while open and releases it on close", async () => {
        const { env, dialog } = mount();

        dialog.setAttribute("open", "");
        await vi.advanceTimersByTimeAsync(0);
        dialog.setAttribute("data-x", "1");
        await vi.advanceTimersByTimeAsync(0);
        expect(env.lock).toHaveBeenCalledTimes(1);

        dialog.removeAttribute("open");
        dialog.dispatchEvent(new Event("close"));
        await vi.advanceTimersByTimeAsync(0);

        expect(env.unlock).toHaveBeenCalledTimes(1);
    });

    it("releases the lock when the dialog closes without touching the attribute observer", () => {
        const { env, dialog } = mount();
        dialog.setAttribute("open", "");
        dialog.dispatchEvent(new Event("close"));
        expect(env.lock).toHaveBeenCalledTimes(1);

        dialog.removeAttribute("open");
        dialog.dispatchEvent(new Event("close"));

        expect(env.unlock).toHaveBeenCalledTimes(1);
    });

    it("closes when the viewport grows to the desktop layout", () => {
        const { env, dialog } = mount();
        dialog.setAttribute("open", "");

        env.desktop();

        expect(dialog.close).toHaveBeenCalledTimes(1);
    });

    it("does not close a dialog that is already closed", () => {
        const { env, dialog } = mount();

        env.desktop();

        expect(dialog.close).not.toHaveBeenCalled();
    });
});

describe("accordion", () => {
    it("expands and collapses its region and exposes the state", () => {
        document.body.innerHTML = MENU;
        bind(harness().deps);
        const toggle = document.getElementById("toggle") as HTMLElement;
        const region = document.getElementById("region") as HTMLElement;

        toggle.click();
        expect(toggle.getAttribute("aria-expanded")).toBe("true");
        expect(region.hidden).toBe(false);

        toggle.click();
        expect(toggle.getAttribute("aria-expanded")).toBe("false");
        expect(region.hidden).toBe(true);
    });

    it("ignores a toggle whose region is missing", () => {
        document.body.innerHTML = `<button type="button" id="t" data-accordion-toggle aria-controls="nope" aria-expanded="false">+</button>`;
        bind(harness().deps);

        (document.getElementById("t") as HTMLElement).click();

        expect(document.getElementById("t")?.getAttribute("aria-expanded")).toBe("false");
    });
});

describe("leaving the page", () => {
    it("closes every panel and dialog on pagehide", () => {
        document.body.innerHTML = NAV + MENU;
        const env = harness();
        stubPopovers(env.open);
        const dialog = stubDialog();
        dialog.setAttribute("open", "");
        bind(env.deps);
        env.open.add(document.getElementById("panel-a") as HTMLElement);

        window.dispatchEvent(new Event("pagehide"));

        expect(env.open.size).toBe(0);
        expect(dialog.close).toHaveBeenCalledTimes(1);
    });

    it("closeAllLayers is safe on a page without layers", () => {
        document.body.innerHTML = "<main></main>";

        expect(() => closeAllLayers(document, harness().deps)).not.toThrow();
    });
});

describe("page without a header", () => {
    it("binds nothing and throws nothing", () => {
        document.body.innerHTML = "<main></main>";

        expect(() => bind(harness().deps)).not.toThrow();
    });
});

describe("unbinding", () => {
    it("stops reacting once unbound", () => {
        document.body.innerHTML = NAV;
        const env = harness();
        stubPopovers(env.open);
        const unbind = bindHeaderLayers(document, env.deps);

        unbind();
        pointer(document.getElementById("item-a") as Element, "pointerenter");
        vi.advanceTimersByTime(HOVER_OPEN_DELAY * 2);

        expect(env.open.size).toBe(0);
    });
});
