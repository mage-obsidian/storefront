// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { withCookiesOff, NO_COOKIES_URL } from "../../../../Test/Js/cookiesOff.ts";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { useWishlist, WishlistOperation } from "./useWishlist.ts";
import events, { dispatched, __reset as __resetEvents } from "MageObsidian_ModernFrontend::js/events";
import { __setSection, __reset, reload } from "MageObsidian_ModernFrontend::js/customer-data";

function form() {
    const element = document.createElement("form");
    element.action = "https://shop.test/wishlist/index/add/";
    return element;
}

function mockFetch(ok = true) {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok, status: ok ? 200 : 400 });
    return globalThis.fetch as ReturnType<typeof vi.fn>;
}

beforeEach(() => {
    __reset();
    document.cookie = "form_key=abc123";
});

describe("useWishlist", () => {
    it("reads count and membership from the wishlist section", () => {
        __setSection("wishlist", { saved: { "12": "/wishlist/index/remove/item/5/", "34": "/wishlist/index/remove/item/9/" } });
        const wishlist = useWishlist();

        expect(wishlist.count.value).toBe(2);
        expect(wishlist.has(12)).toBe(true);
        expect(wishlist.has("34")).toBe(true);
        expect(wishlist.has(99)).toBe(false);
    });

    it("treats saved products that are not a map as an empty wish list", () => {
        __setSection("wishlist", { saved: "unexpected" });
        const wishlist = useWishlist();

        expect(wishlist.count.value).toBe(0);
        expect(wishlist.has(0)).toBe(false);
    });

    it("reports the logged-in state from the customer section", () => {
        const wishlist = useWishlist();
        expect(wishlist.isLoggedIn.value).toBe(false);
        __setSection("customer", { firstname: "Ada" });
        expect(wishlist.isLoggedIn.value).toBe(true);
    });

    it("adds from a form and reloads the wishlist section", async () => {
        const fetchMock = mockFetch();
        const form = document.createElement("form");
        form.action = "https://shop.test/wishlist/index/add/";
        const ok = await useWishlist().add(form);

        expect(ok).toBe(true);
        expect(fetchMock.mock.calls[0][0]).toBe("https://shop.test/wishlist/index/add/");
        expect(reload.calls).toContainEqual([["wishlist"]]);
    });

    it("sends the options chosen in the canonical buy form of the same product", async () => {
        const fetchMock = mockFetch();
        document.body.innerHTML = `
            <form data-buy-form data-product-id="12">
                <input name="product" value="12">
                <input name="super_attribute[93]" value="52">
                <input name="qty" value="2">
            </form>
            <form data-add-to-wishlist data-product-id="12" action="https://shop.test/wishlist/index/add/">
                <input name="product" value="12">
            </form>`;

        await useWishlist().add(document.querySelector("[data-add-to-wishlist]") as HTMLFormElement);

        const body = (fetchMock.mock.calls[0][1] as RequestInit).body as FormData;
        expect(body.get("product")).toBe("12");
        expect(body.get("super_attribute[93]")).toBe("52");
        expect(body.get("qty")).toBe("2");
        document.body.innerHTML = "";
    });

    it("does not borrow options from the buy form of another product", async () => {
        const fetchMock = mockFetch();
        document.body.innerHTML = `
            <form data-buy-form data-product-id="99"><input name="qty" value="5"></form>
            <form data-add-to-wishlist data-product-id="12" action="https://shop.test/wishlist/index/add/">
                <input name="product" value="12">
            </form>`;

        await useWishlist().add(document.querySelector("[data-add-to-wishlist]") as HTMLFormElement);

        const body = (fetchMock.mock.calls[0][1] as RequestInit).body as FormData;
        expect(body.get("qty")).toBeNull();
        document.body.innerHTML = "";
    });

    it("removes via the per-product url from the section", async () => {
        const fetchMock = mockFetch();
        __setSection("wishlist", { saved: { "12": "https://shop.test/wishlist/index/remove/item/5/" } });

        const ok = await useWishlist().remove(12);

        expect(ok).toBe(true);
        expect(fetchMock.mock.calls[0][0]).toBe("https://shop.test/wishlist/index/remove/item/5/");
    });

    it("does not POST when removing a product that is not saved", async () => {
        const fetchMock = mockFetch();
        const ok = await useWishlist().remove(999);

        expect(ok).toBe(false);
        expect(fetchMock).not.toHaveBeenCalled();
    });
});

describe("wishlist events", () => {
    beforeEach(() => {
        __resetEvents();
    });

    it("announces before and after around an add", async () => {
        mockFetch(true);
        await useWishlist().add(form());

        expect(dispatched.map((d) => d.event)).toEqual([
            "wishlist_add_before",
            "section_reload_after",
            "wishlist_add_after",
        ]);
        expect(dispatched[0].data.operation).toBe(WishlistOperation.Add);
        expect(dispatched.at(-1).data.result).toBe(true);
    });

    it("adds a failed phase when the server rejects a removal", async () => {
        __setSection("wishlist", { saved: { "12": "/wishlist/index/remove/item/5/" } });
        mockFetch(false);
        await useWishlist().remove(12);

        expect(dispatched.map((d) => d.event)).toEqual([
            "wishlist_remove_before",
            "section_reload_after",
            "wishlist_remove_after",
            "wishlist_remove_failed",
        ]);
    });

    it("lets a before observer cancel without touching the network", async () => {
        const fetchMock = mockFetch(true);
        events.observe("wishlist_add_before", (data) => {
            data.cancelled = true;
        });

        await expect(useWishlist().add(form())).resolves.toBe(false);

        expect(fetchMock).not.toHaveBeenCalled();
        expect(dispatched.map((d) => d.event)).toEqual(["wishlist_add_before"]);
    });
});

describe("useWishlist with cookies off", () => {
    it("sends the shopper to the no-cookies page and posts nothing", async () => {
        const off = withCookiesOff();
        const fetchMock = mockFetch();

        const ok = await useWishlist().add(form());

        expect(ok).toBe(false);
        expect(fetchMock).not.toHaveBeenCalled();
        expect(off.visited).toEqual([NO_COOKIES_URL]);
        off.restore();
    });
});
