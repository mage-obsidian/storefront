// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import interceptorManager from "mage-obsidian/runtime/interceptorManager.ts";
import * as original from "./useCart.ts";
import { __reset, __setSection, reload } from "MageObsidian_ModernFrontend::js/customer-sections";

const TARGET = "MageObsidian_Storefront::js/useCart";

const cardForm = (): HTMLFormElement => {
    document.body.innerHTML = `
        <form data-add-to-cart action="/checkout/cart/add" method="post" data-product-id="7">
            <input type="hidden" name="product" value="7">
            <input type="hidden" name="form_key" value="abc">
            <button type="submit">Add to cart</button>
        </form>`;
    return document.querySelector("form") as HTMLFormElement;
};

beforeEach(() => {
    __reset();
    __setSection("cart", { summary_count: 0 });
    interceptorManager.interceptors = {};
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true }));
});

afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
    interceptorManager.interceptors = {};
});

describe("a third-party interceptor on useCart", () => {
    it("runs when a card adds a product, and the add still reaches the cart", async () => {
        const seen: string[] = [];
        interceptorManager.addInterceptor(`${TARGET}::useCart`, "third-party", "after", (_subject, api) => {
            const cart = api as ReturnType<typeof original.useCart>;
            return {
                ...cart,
                addFromForm: async (form: HTMLFormElement) => {
                    seen.push(form.dataset.productId ?? "");
                    return cart.addFromForm(form);
                },
            };
        });
        const intercepted = interceptorManager.intercept({ ...original }, TARGET, true);

        const cart = (await intercepted.useCart()) as ReturnType<typeof original.useCart>;
        const result = await cart.addFromForm(cardForm());

        expect(seen).toEqual(["7"]);
        expect(result.ok).toBe(true);
        expect(fetch).toHaveBeenCalledWith(expect.stringContaining("/checkout/cart/add"), expect.objectContaining({ method: "POST" }));
        expect(reload.calls.at(-1)).toEqual([["cart", "messages"]]);
    });

    it("sees the same reactive count the composable exposes", async () => {
        const counts: number[] = [];
        interceptorManager.addInterceptor(`${TARGET}::useCart`, "third-party", "after", (_subject, api) => {
            counts.push((api as ReturnType<typeof original.useCart>).count.value);
            return api;
        });
        const intercepted = interceptorManager.intercept({ ...original }, TARGET, true);
        __setSection("cart", { summary_count: 4 });

        await intercepted.useCart();

        expect(counts).toEqual([4]);
    });

    it("can replace the add from an after handler without reaching the network", async () => {
        interceptorManager.addInterceptor(`${TARGET}::useCart`, "third-party", "after", (_subject, api) => ({
            ...(api as ReturnType<typeof original.useCart>),
            addFromForm: async () => ({ ok: false, message: "Blocked by a third party" }),
        }));
        const intercepted = interceptorManager.intercept({ ...original }, TARGET, true);

        const cart = (await intercepted.useCart()) as ReturnType<typeof original.useCart>;
        const result = await cart.addFromForm(cardForm());

        expect(result).toEqual({ ok: false, message: "Blocked by a third party" });
        expect(fetch).not.toHaveBeenCalled();
    });
});
