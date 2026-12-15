// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { beforeEach, describe, expect, it } from "vitest";
import { BUY_FORM_SELECTOR, buyFormData, findBuyForm, withBuyFormData } from "./buy-form.ts";

function pdp(): void {
    document.body.innerHTML = `
        <form id="legacy" data-product-id="7"><input name="product" value="7"></form>
        <form id="first" data-buy-form data-product-id="7">
            <input type="hidden" name="product" value="7">
            <input type="hidden" name="form_key" value="abc">
            <input name="qty" value="3">
            <input name="super_attribute[93]" value="52">
            <input name="links[]" value="1">
            <input name="links[]" value="2">
        </form>
        <form id="second" data-buy-form data-product-id="9">
            <input type="hidden" name="product" value="9">
        </form>`;
}

describe("buy form lookup", () => {
    beforeEach(() => {
        document.body.innerHTML = "";
    });

    it("targets only the canonical attribute pair", () => {
        expect(BUY_FORM_SELECTOR).toBe("form[data-buy-form]");
    });

    it("finds the form whose data-product-id matches", () => {
        pdp();

        expect(findBuyForm(9)?.id).toBe("second");
        expect(findBuyForm("7")?.id).toBe("first");
    });

    it("ignores forms that are not marked as a buy form", () => {
        document.body.innerHTML = `<form data-product-id="7"><input name="product" value="7"></form>`;

        expect(findBuyForm(7)).toBeNull();
        expect(buyFormData(7)).toBeNull();
    });

    it("falls back to the first buy form when no product id is given", () => {
        pdp();

        expect(findBuyForm()?.id).toBe("first");
        expect(findBuyForm(null)?.id).toBe("first");
    });

    it("returns null when no buy form matches the product", () => {
        pdp();

        expect(findBuyForm(404)).toBeNull();
    });

    it("scopes the lookup to a given root", () => {
        pdp();
        const root = document.createElement("div");
        root.innerHTML = `<form data-buy-form data-product-id="7" id="scoped"></form>`;

        expect(findBuyForm(7, root)?.id).toBe("scoped");
    });
});

describe("buyFormData", () => {
    it("serializes every native control of the matching buy form", () => {
        pdp();

        const data = buyFormData(7) as FormData;

        expect(data.get("product")).toBe("7");
        expect(data.get("qty")).toBe("3");
        expect(data.get("super_attribute[93]")).toBe("52");
        expect(data.getAll("links[]")).toEqual(["1", "2"]);
    });

    it("does not leak fields from another product's buy form", () => {
        pdp();

        expect((buyFormData(9) as FormData).get("qty")).toBeNull();
    });
});

describe("withBuyFormData", () => {
    it("adds the selected options the target does not carry yet", () => {
        pdp();
        const target = new FormData();
        target.set("product", "7");
        target.set("form_key", "fresh");

        const merged = withBuyFormData(target, 7);

        expect(merged).toBe(target);
        expect(merged.get("product")).toBe("7");
        expect(merged.get("form_key")).toBe("fresh");
        expect(merged.get("qty")).toBe("3");
        expect(merged.get("super_attribute[93]")).toBe("52");
        expect(merged.getAll("links[]")).toEqual(["1", "2"]);
    });

    it("leaves the target alone when the page has no matching buy form", () => {
        document.body.innerHTML = "";
        const target = new FormData();
        target.set("product", "7");

        expect([...withBuyFormData(target, 7).keys()]).toEqual(["product"]);
    });
});
