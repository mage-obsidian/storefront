// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { withCookiesOff, NO_COOKIES_URL } from "../../../../Test/Js/cookiesOff.ts";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { useCompare, CompareOperation } from "./useCompare.ts";
import events, { dispatched, __reset as __resetEvents } from "MageObsidian_ModernFrontend::js/events";
import { __setSection, __reset, reload } from "MageObsidian_ModernFrontend::js/customer-data";

function mockFetch(ok = true) {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok, status: ok ? 200 : 400 });
    return globalThis.fetch as ReturnType<typeof vi.fn>;
}

const REMOVE = JSON.stringify({
    action: "https://shop.test/catalog/product_compare/remove/",
    data: { product: 12, uenc: "abc" },
});

beforeEach(() => {
    __reset();
    document.cookie = "form_key=abc123";
});

describe("useCompare", () => {
    it("reads count and membership from the compare-products section", () => {
        __setSection("compare-products", { items: [{ id: "12", remove_url: REMOVE }, { id: "34" }] });
        const compare = useCompare();

        expect(compare.count.value).toBe(2);
        expect(compare.has(12)).toBe(true);
        expect(compare.has("34")).toBe(true);
        expect(compare.has(99)).toBe(false);
    });

    it("keeps only the entries that are objects and reads the list url", () => {
        __setSection("compare-products", {
            count: 1,
            countCaption: "1 item",
            listUrl: "https://shop.test/catalog/product_compare/",
            items: [{ id: "12", name: "Joust Duffle Bag", product_url: "https://shop.test/joust.html" }, "oops", null],
        });
        const compare = useCompare();

        expect(compare.count.value).toBe(1);
        expect(compare.items.value[0]).toMatchObject({ id: "12", name: "Joust Duffle Bag", remove_url: undefined });
        expect(compare.listUrl.value).toBe("https://shop.test/catalog/product_compare/");
    });

    it("treats items that are not a list as an empty compare list", () => {
        __setSection("compare-products", { items: { 0: { id: "12" } } });
        const compare = useCompare();

        expect(compare.count.value).toBe(0);
        expect(compare.has("12")).toBe(false);
    });

    it("adds from a form and reloads the section", async () => {
        const fetchMock = mockFetch();
        const form = document.createElement("form");
        form.action = "https://shop.test/catalog/product_compare/add/";

        const ok = await useCompare().add(form);

        expect(ok).toBe(true);
        expect(fetchMock.mock.calls[0][0]).toBe("https://shop.test/catalog/product_compare/add/");
        expect(reload.calls).toContainEqual([["compare-products"]]);
    });

    it("removes by parsing the item's post-data remove_url", async () => {
        const fetchMock = mockFetch();
        __setSection("compare-products", { items: [{ id: "12", remove_url: REMOVE }] });

        const ok = await useCompare().remove(12);

        expect(ok).toBe(true);
        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe("https://shop.test/catalog/product_compare/remove/");
        expect((init.body as FormData).get("product")).toBe("12");
        expect((init.body as FormData).get("uenc")).toBe("abc");
    });

    it("does not POST when removing a product not in the list", async () => {
        const fetchMock = mockFetch();
        const ok = await useCompare().remove(999);

        expect(ok).toBe(false);
        expect(fetchMock).not.toHaveBeenCalled();
    });
});

describe("compare events", () => {
    beforeEach(() => {
        __resetEvents();
    });

    it("sends the options chosen in the canonical buy form of the same product", async () => {
        const fetchMock = mockFetch();
        document.body.innerHTML = `
            <form data-buy-form data-product-id="12"><input name="super_attribute[93]" value="52"></form>
            <form data-add-to-compare data-product-id="12" action="https://shop.test/catalog/product_compare/add/">
                <input name="product" value="12">
            </form>`;

        await useCompare().add(document.querySelector("[data-add-to-compare]") as HTMLFormElement);

        const body = (fetchMock.mock.calls[0][1] as RequestInit).body as FormData;
        expect(body.get("product")).toBe("12");
        expect(body.get("super_attribute[93]")).toBe("52");
        document.body.innerHTML = "";
    });

    it("announces before and after around an add", async () => {
        mockFetch(true);
        const form = document.createElement("form");
        form.action = "https://shop.test/catalog/product_compare/add/";

        await useCompare().add(form);

        expect(dispatched.map((d) => d.event)).toEqual([
            "compare_add_before",
            "section_reload_after",
            "compare_add_after",
        ]);
        expect(dispatched[0].data.operation).toBe(CompareOperation.Add);
    });

    it("adds a failed phase when the server rejects a removal", async () => {
        __setSection("compare-products", { items: [{ id: "12", remove_url: REMOVE }] });
        mockFetch(false);

        await useCompare().remove(12);

        expect(dispatched.map((d) => d.event)).toEqual([
            "compare_remove_before",
            "section_reload_after",
            "compare_remove_after",
            "compare_remove_failed",
        ]);
    });

    it("lets a before observer cancel without touching the network", async () => {
        const fetchMock = mockFetch(true);
        const form = document.createElement("form");
        form.action = "https://shop.test/catalog/product_compare/add/";
        events.observe("compare_add_before", (data) => {
            data.cancelled = true;
        });

        await expect(useCompare().add(form)).resolves.toBe(false);

        expect(fetchMock).not.toHaveBeenCalled();
        expect(dispatched.map((d) => d.event)).toEqual(["compare_add_before"]);
    });
});

describe("useCompare with cookies off", () => {
    it("sends the shopper to the no-cookies page and posts nothing", async () => {
        const off = withCookiesOff();
        const fetchMock = mockFetch();
        const element = document.createElement("form");
        element.action = "https://shop.test/catalog/product_compare/add/";

        const ok = await useCompare().add(element);

        expect(ok).toBe(false);
        expect(fetchMock).not.toHaveBeenCalled();
        expect(off.visited).toEqual([NO_COOKIES_URL]);
        off.restore();
    });
});
