// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ActivityApi } from "MageObsidian_ModernFrontend::js/activity";
import * as stub from "../../../../Test/Js/stubs/customerData";
import {
    bindSectionElements,
    parseBinding,
    readCount,
    readPrice,
    readText,
    renderLabel,
    resolveValue,
} from "./section-bindings";

const activityStub = (): ActivityApi & {
    emit(scope: string, pending: number): void;
} => {
    const listeners = new Set<(scope: string, pending: number) => void>();
    const counts: Record<string, number> = {};

    return {
        pending: (scope) => counts[scope] ?? 0,
        isBusy: (scope) => (counts[scope] ?? 0) > 0,
        busy: () => ({ value: false }) as never,
        subscribe: (listener) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        emit(scope, pending) {
            counts[scope] = pending;
            listeners.forEach((listener) => listener(scope, pending));
        },
    };
};

const mount = (html: string): ReturnType<typeof activityStub> => {
    document.body.innerHTML = html;
    const activity = activityStub();
    bindSectionElements(document, stub.customerSections() as never, activity);

    return activity;
};

const badge = (): HTMLElement => document.querySelector("[data-section-count]") as HTMLElement;

beforeEach(() => {
    stub.__reset();
    document.body.innerHTML = "";
});

describe("section-bindings helpers", () => {
    it("parses a section and a dotted path", () => {
        expect(parseBinding("cart:summary_count")).toEqual({
            section: "cart",
            path: ["summary_count"],
        });
        expect(parseBinding("customer:address.city")).toEqual({
            section: "customer",
            path: ["address", "city"],
        });
    });

    it.each([null, "", "cart", "cart:", ":summary_count"])(
        "rejects the malformed binding %s",
        (value) => {
            expect(parseBinding(value)).toBeNull();
        },
    );

    it("walks a path and stops at anything that is not an object", () => {
        expect(resolveValue({ a: { b: 3 } }, ["a", "b"])).toBe(3);
        expect(resolveValue({ a: 1 }, ["a", "b"])).toBeUndefined();
        expect(resolveValue(null, ["a"])).toBeUndefined();
    });

    it.each([
        [3, 3],
        ["12", 12],
        [0, 0],
        [[1, 2, 3], 3],
        [{ a: "x", b: "y" }, 2],
        [{}, 0],
        [-1, null],
        [1.5, null],
        ["many", null],
        [null, null],
        [undefined, null],
        [true, null],
    ])("reads the count of %j as %j", (value, expected) => {
        expect(readCount(value)).toBe(expected);
    });

    it.each([
        ["Ada", "Ada"],
        ["", null],
        [4, "4"],
        [null, null],
        [{}, null],
        [["Ada"], null],
    ])("reads the text of %j as %j", (value, expected) => {
        expect(readText(value)).toBe(expected);
    });

    it("renders every occurrence of the count token", () => {
        expect(renderLabel("{count} in your bag ({count})", 4)).toBe("4 in your bag (4)");
    });
});

describe("counts", () => {
    const html = `<span data-section-count="cart:summary_count" hidden></span>`;

    it("shows the number and reveals the badge", () => {
        stub.__setSection("cart", { summary_count: 3 });

        mount(html);

        expect(badge().textContent).toBe("3");
        expect(badge().hidden).toBe(false);
        expect(badge().style.getPropertyValue("translate")).toBe("0.05px 0");
    });

    it("hides the badge at zero", () => {
        stub.__setSection("cart", { summary_count: 0 });

        mount(html.replace(" hidden", ""));

        expect(badge().hidden).toBe(true);
    });

    it("fills a badge that never carried the hidden attribute", () => {
        stub.__setSection("cart", { summary_count: 4 });

        mount(html.replace(" hidden", ""));

        expect(badge().textContent).toBe("4");
        expect(badge().hidden).toBe(false);
    });

    it("leaves a badge without the hidden attribute empty at zero", () => {
        stub.__setSection("cart", { summary_count: 0 });

        mount(html.replace(" hidden", ""));

        expect(badge().textContent).toBe("");
    });

    it("empties a badge whose count drops back to zero", () => {
        stub.__setSection("cart", { summary_count: 2 });
        mount(html.replace(" hidden", ""));

        stub.__setSection("cart", { summary_count: 0 });

        expect(badge().textContent).toBe("");
        expect(badge().hidden).toBe(true);
    });

    it("counts the keys of a map and the items of a list", () => {
        stub.__setSection("wishlist", { saved: { 1: "a", 2: "b" } });
        stub.__setSection("compare-products", { items: [{}, {}, {}] });

        mount(
            `<span data-section-count="wishlist:saved" hidden></span><span data-section-count="compare-products:items" hidden></span>`,
        );

        const [wishlist, compare] = Array.from(document.querySelectorAll("[data-section-count]"));
        expect(wishlist.textContent).toBe("2");
        expect(compare.textContent).toBe("3");
    });

    it("follows the section after the page", () => {
        mount(html);
        expect(badge().hidden).toBe(true);

        stub.__setSection("cart", { summary_count: 5 });

        expect(badge().textContent).toBe("5");
        expect(badge().hidden).toBe(false);
    });

    it("keeps the server markup while the section is pending", () => {
        mount(html);

        expect(badge().textContent).toBe("");
        expect(badge().hidden).toBe(true);
    });

    it("never shows a number when the payload is invalid", () => {
        stub.__setSection("cart", { summary_count: "lots" });

        mount(html);

        expect(badge().textContent).toBe("");
        expect(badge().hidden).toBe(true);
    });
});

describe("texts", () => {
    it("writes the first name with textContent", () => {
        stub.__setSection("customer", { firstname: "<b>Ada</b>" });

        mount(`<span data-section-text="customer:firstname">Account</span>`);

        const element = document.querySelector("[data-section-text]") as HTMLElement;
        expect(element.textContent).toBe("<b>Ada</b>");
        expect(element.children).toHaveLength(0);
    });

    it("leaves the server text when the value is missing or invalid", () => {
        stub.__setSection("customer", { firstname: { first: "Ada" } });

        mount(`<span data-section-text="customer:firstname">Account</span>`);

        expect(document.querySelector("[data-section-text]")?.textContent).toBe("Account");
    });
});

describe("prices", () => {
    it("shows the amount of the price markup the platform renders, never the markup", () => {
        stub.__setSection("cart", { subtotal: '<span class="price">$45.00</span><img src="x" onerror="alert(1)">' });

        mount(`<span data-section-price="cart:subtotal">&nbsp;</span>`);

        const element = document.querySelector("[data-section-price]") as HTMLElement;
        expect(element.textContent).toBe("$45.00");
        expect(element.children).toHaveLength(0);
    });

    it("takes the first amount when the subtotal carries both tax displays", () => {
        stub.__setSection("cart", {
            subtotal:
                '<span class="price-excluding-tax"><span class="price">$45.00</span></span><span class="price-including-tax"><span class="price">$49.00</span></span>',
        });

        mount(`<span data-section-price="cart:subtotal"></span>`);

        expect(document.querySelector("[data-section-price]")?.textContent).toBe("$45.00");
    });

    it("falls back to the plain text of a value with no price element", () => {
        expect(readPrice("  $12.00 ")).toBe("$12.00");
    });

    it("leaves the server text when the value is missing, empty or invalid", () => {
        stub.__setSection("cart", { subtotal: { amount: 1 } });

        mount(`<span data-section-price="cart:subtotal">$0.00</span>`);

        expect(document.querySelector("[data-section-price]")?.textContent).toBe("$0.00");
        expect(readPrice("")).toBeNull();
        expect(readPrice(undefined)).toBeNull();
        expect(readPrice("<span></span>")).toBeNull();
    });
});

describe("accessible labels", () => {
    const html = `<span data-section-label="cart:summary_count" data-section-template="{count} in your bag">Shopping bag</span>`;
    const label = (): HTMLElement => document.querySelector("[data-section-label]") as HTMLElement;

    it("writes the quantity into the name", () => {
        stub.__setSection("cart", { summary_count: 2 });

        mount(html);

        expect(label().textContent).toBe("2 in your bag");
    });

    it("does not announce the first write and announces the next ones", () => {
        mount(html);
        expect(label().hasAttribute("aria-live")).toBe(false);

        stub.__setSection("cart", { summary_count: 1 });
        expect(label().getAttribute("aria-live")).toBe("polite");
        expect(label().textContent).toBe("1 in your bag");

        stub.__setSection("cart", { summary_count: 2 });
        expect(label().textContent).toBe("2 in your bag");
    });

    it("keeps the neutral name when the quantity is unknown", () => {
        stub.__setSection("cart", { summary_count: null });

        mount(html);

        expect(label().textContent).toBe("Shopping bag");
        expect(label().hasAttribute("aria-live")).toBe(false);
    });

    it("keeps the neutral name when the template is missing", () => {
        stub.__setSection("cart", { summary_count: 2 });

        mount(`<span data-section-label="cart:summary_count">Shopping bag</span>`);

        expect(label().textContent).toBe("Shopping bag");
    });
});

describe("busy state", () => {
    it("marks the element while the scope has pending work", () => {
        const activity = mount(`<span data-section-busy="cart"></span>`);
        const element = document.querySelector("[data-section-busy]") as HTMLElement;

        activity.emit("cart", 1);
        expect(element.classList.contains("is-syncing")).toBe(true);

        activity.emit("cart", 0);
        expect(element.classList.contains("is-syncing")).toBe(false);
    });

    it("ignores other scopes", () => {
        const activity = mount(`<span data-section-busy="cart"></span>`);

        activity.emit("wishlist", 1);

        expect(
            document.querySelector("[data-section-busy]")?.classList.contains("is-syncing"),
        ).toBe(false);
    });

    it("stops listening once unbound", () => {
        document.body.innerHTML = `<span data-section-busy="cart"></span>`;
        const activity = activityStub();
        const unbind = bindSectionElements(document, stub.customerSections() as never, activity);

        unbind();
        activity.emit("cart", 1);

        expect(
            document.querySelector("[data-section-busy]")?.classList.contains("is-syncing"),
        ).toBe(false);
    });
});

describe("page without bindings", () => {
    it("does not subscribe to anything", () => {
        const watch = vi.fn();
        document.body.innerHTML = "<main></main>";

        bindSectionElements(document, { watchSections: watch } as never, activityStub());

        expect(watch).not.toHaveBeenCalled();
    });

    it("binds on import", async () => {
        vi.resetModules();
        const fresh = await import("../../../../Test/Js/stubs/customerData");
        fresh.__setSection("cart", { summary_count: 7 });
        document.body.innerHTML = `<span data-section-count="cart:summary_count" hidden></span>`;

        await import("./section-bindings");

        expect(badge().textContent).toBe("7");
    });
});
