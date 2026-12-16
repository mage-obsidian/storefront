// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount } from "@vue/test-utils";
import Toast from "./Toast.vue";
import { onNotification } from "MageObsidian_Storefront::js/notifications";

const REGION = '<div data-dialog-notices role="alert"></div>';

const fire = (detail: Record<string, unknown>) => window.dispatchEvent(new CustomEvent("obsidian:toast", { detail }));

const markup = (inner: string): void => {
    document.body.insertAdjacentHTML("beforeend", inner);
};

const dialogs = (): HTMLDialogElement[] => Array.from(document.querySelectorAll("dialog"));

const closeDialog = (dialog: HTMLDialogElement): void => {
    dialog.removeAttribute("open");
    dialog.dispatchEvent(new Event("close"));
};

const noticesIn = (dialog: HTMLDialogElement): string[] =>
    Array.from(dialog.querySelectorAll(".dialog-notice__text")).map((node) => node.textContent ?? "");

let openPopovers: Set<Element>;

beforeEach(() => {
    onNotification(() => {})();
    openPopovers = new Set();
    const original = Element.prototype.matches;
    vi.spyOn(Element.prototype, "matches").mockImplementation(function (this: Element, selector: string) {
        if (selector === ":modal") {
            return this instanceof HTMLDialogElement && this.hasAttribute("open");
        }
        if (selector === ":popover-open") {
            return openPopovers.has(this);
        }
        return original.call(this, selector);
    });
});

afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    document.body.innerHTML = "";
});

describe("Toast with a modal dialog open", () => {
    it("shows an error inside the dialog region and not as a floating toast", async () => {
        markup(`<dialog open>${REGION}</dialog>`);
        const wrapper = mount(Toast, { attachTo: document.body });

        fire({ message: "Could not save", tone: "error" });
        await wrapper.vm.$nextTick();

        expect(noticesIn(dialogs()[0])).toEqual(["Could not save"]);
        expect(wrapper.findAll(".obsidian-toast")).toHaveLength(0);

        closeDialog(dialogs()[0]);
        await wrapper.vm.$nextTick();
        expect(wrapper.findAll(".obsidian-toast")).toHaveLength(0);

        wrapper.unmount();
    });

    it("shows a warning inside the dialog region too", async () => {
        markup(`<dialog open>${REGION}</dialog>`);
        const wrapper = mount(Toast, { attachTo: document.body });

        fire({ message: "Low stock", tone: "warning" });

        expect(noticesIn(dialogs()[0])).toEqual(["Low stock"]);

        wrapper.unmount();
    });

    it("holds a success notice until the dialog closes and then shows it with its full duration", async () => {
        vi.useFakeTimers();
        markup(`<dialog open>${REGION}</dialog>`);
        const wrapper = mount(Toast, { attachTo: document.body });

        fire({ message: "Saved", tone: "success" });
        await wrapper.vm.$nextTick();
        expect(wrapper.findAll(".obsidian-toast")).toHaveLength(0);
        expect(noticesIn(dialogs()[0])).toEqual([]);

        closeDialog(dialogs()[0]);
        await wrapper.vm.$nextTick();
        expect(wrapper.findAll(".obsidian-toast")).toHaveLength(1);

        vi.advanceTimersByTime(5000 + 60 * "Saved".length - 1);
        await wrapper.vm.$nextTick();
        expect(wrapper.findAll(".obsidian-toast")).toHaveLength(1);

        vi.advanceTimersByTime(1);
        await wrapper.vm.$nextTick();
        expect(wrapper.findAll(".obsidian-toast")).toHaveLength(0);

        wrapper.unmount();
    });

    it("holds every notice, errors included, when the dialog declares no region", async () => {
        markup("<dialog open></dialog>");
        const wrapper = mount(Toast, { attachTo: document.body });

        fire({ message: "Boom", tone: "error" });
        fire({ message: "Fine", tone: "success" });
        await wrapper.vm.$nextTick();
        expect(wrapper.findAll(".obsidian-toast")).toHaveLength(0);

        closeDialog(dialogs()[0]);
        await wrapper.vm.$nextTick();

        const shown = wrapper.findAll(".obsidian-toast").map((row) => row.text());
        expect(shown).toHaveLength(2);
        expect(shown.some((text) => text.includes("Boom"))).toBe(true);
        expect(wrapper.findAll("[data-persistent='true']")).toHaveLength(1);

        wrapper.unmount();
    });

    it("never repeats an error that went to the dialog once the dialog closes", async () => {
        markup(`<dialog open>${REGION}</dialog>`);
        const wrapper = mount(Toast, { attachTo: document.body });

        fire({ message: "Could not save", tone: "error" });
        closeDialog(dialogs()[0]);
        await wrapper.vm.$nextTick();

        expect(wrapper.findAll(".obsidian-toast")).toHaveLength(0);

        wrapper.unmount();
    });

    it("routes to the dialog on top and walks down the stack as chained dialogs close", async () => {
        markup(`<dialog open id="outer">${REGION}</dialog><dialog open id="inner"><button id="ok">ok</button></dialog>`);
        const [outer, inner] = dialogs();
        document.getElementById("ok")?.focus();
        const wrapper = mount(Toast, { attachTo: document.body });

        fire({ message: "Inner failure", tone: "error" });
        fire({ message: "Inner success", tone: "success" });
        await wrapper.vm.$nextTick();
        expect(noticesIn(outer)).toEqual([]);
        expect(wrapper.findAll(".obsidian-toast")).toHaveLength(0);

        closeDialog(inner);
        await wrapper.vm.$nextTick();
        expect(noticesIn(outer)).toEqual(["Inner failure"]);
        expect(wrapper.findAll(".obsidian-toast")).toHaveLength(0);

        closeDialog(outer);
        await wrapper.vm.$nextTick();
        expect(wrapper.findAll(".obsidian-toast")).toHaveLength(1);
        expect(wrapper.text()).toContain("Inner success");

        wrapper.unmount();
    });

    it("labels the dialog notice dismiss button with the configured label", async () => {
        markup(`<dialog open>${REGION}</dialog>`);
        const wrapper = mount(Toast, { attachTo: document.body, props: { labels: { dismiss: "Cerrar aviso" } } });

        fire({ message: "Could not save", tone: "error" });

        expect(dialogs()[0].querySelector("button")?.getAttribute("aria-label")).toBe("Cerrar aviso");

        wrapper.unmount();
    });
});

describe("Toast top layer", () => {
    const showPopover = vi.fn(function (this: Element) {
        openPopovers.add(this);
    });
    const hidePopover = vi.fn(function (this: Element) {
        openPopovers.delete(this);
    });

    beforeEach(() => {
        showPopover.mockClear();
        hidePopover.mockClear();
        Object.assign(HTMLElement.prototype, { showPopover, hidePopover });
    });

    afterEach(() => {
        Reflect.deleteProperty(HTMLElement.prototype, "showPopover");
        Reflect.deleteProperty(HTMLElement.prototype, "hidePopover");
    });

    it("declares the container as a manual popover", () => {
        const wrapper = mount(Toast, { attachTo: document.body });

        expect(wrapper.get(".toast-host").attributes("popover")).toBe("manual");

        wrapper.unmount();
    });

    it("promotes the container when the first notice arrives and keeps the fixed classes as fallback", async () => {
        const wrapper = mount(Toast, { attachTo: document.body });
        expect(showPopover).not.toHaveBeenCalled();

        fire({ message: "Saved", tone: "success" });
        await wrapper.vm.$nextTick();
        await wrapper.vm.$nextTick();

        expect(showPopover).toHaveBeenCalledTimes(1);
        expect(wrapper.get(".toast-host").classes()).toContain("fixed");

        wrapper.unmount();
    });

    it("reopens the container above a popover that opened after it", async () => {
        const wrapper = mount(Toast, { attachTo: document.body });
        markup('<div popover="manual" id="menu"></div>');

        fire({ message: "Saved", tone: "success" });
        await wrapper.vm.$nextTick();
        await wrapper.vm.$nextTick();
        showPopover.mockClear();

        const menu = document.getElementById("menu") as HTMLElement;
        const toggle = new Event("toggle", { bubbles: false });
        Object.assign(toggle, { newState: "open" });
        menu.dispatchEvent(toggle);

        expect(hidePopover).toHaveBeenCalled();
        expect(showPopover).toHaveBeenCalledTimes(1);

        wrapper.unmount();
    });

    it("works without the Popover API", async () => {
        Reflect.deleteProperty(HTMLElement.prototype, "showPopover");
        Reflect.deleteProperty(HTMLElement.prototype, "hidePopover");
        const wrapper = mount(Toast, { attachTo: document.body });

        fire({ message: "Saved", tone: "success" });
        await wrapper.vm.$nextTick();
        await wrapper.vm.$nextTick();

        expect(wrapper.findAll(".obsidian-toast")).toHaveLength(1);

        wrapper.unmount();
    });
});
