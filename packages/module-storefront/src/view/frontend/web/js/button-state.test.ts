// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { describe, it, expect, beforeEach } from "vitest";
import { setButtonBusy } from "./button-state.ts";

function button(label = "Add to cart"): HTMLButtonElement {
    document.body.innerHTML = `<button type="submit">${label}</button>`;
    return document.querySelector("button") as HTMLButtonElement;
}

beforeEach(() => {
    document.body.innerHTML = "";
});

describe("setButtonBusy", () => {
    it("swaps the label for a spinner and locks the button", () => {
        const element = button();

        setButtonBusy(element, true);

        expect(element.querySelector(".btn__spinner")).not.toBeNull();
        expect(element.disabled).toBe(true);
        expect(element.getAttribute("aria-busy")).toBe("true");
    });

    it("keeps the label in the box so the button cannot change size", () => {
        const element = button();

        setButtonBusy(element, true);

        const label = element.querySelector(".btn__label");
        expect(label?.textContent?.trim()).toBe("Add to cart");
        expect(element.classList.contains("is-loading")).toBe(true);
    });

    it("restores the exact markup it replaced", () => {
        const element = button('Add <b>2</b> to cart');
        const before = element.innerHTML;

        setButtonBusy(element, true);
        setButtonBusy(element, false);

        expect(element.innerHTML).toBe(before);
        expect(element.disabled).toBe(false);
        expect(element.hasAttribute("aria-busy")).toBe(false);
        expect(element.classList.contains("is-loading")).toBe(false);
    });

    it("keeps the very nodes of the label, so listeners bound inside it survive a busy cycle", () => {
        const element = button('Add <b>2</b> to cart');
        const bold = element.querySelector("b") as HTMLElement;
        let clicks = 0;
        bold.addEventListener("click", () => {
            clicks += 1;
        });

        setButtonBusy(element, true);
        expect(element.querySelector(".btn__label b")).toBe(bold);
        setButtonBusy(element, false);

        expect(element.querySelector("b")).toBe(bold);
        bold.click();
        expect(clicks).toBe(1);
    });

    it("never parses the label as markup", () => {
        const element = button("Save");
        element.textContent = "<img src=x onerror=alert(1)>";

        setButtonBusy(element, true);

        expect(element.querySelector("img")).toBeNull();
        expect(element.querySelector(".btn__label")?.textContent).toBe("<img src=x onerror=alert(1)>");
        setButtonBusy(element, false);
        expect(element.textContent).toBe("<img src=x onerror=alert(1)>");
        expect(element.querySelector("img")).toBeNull();
    });

    it("builds the busy markup with exactly a label and a spinner", () => {
        const element = button();

        setButtonBusy(element, true);

        expect(Array.from(element.children).map((child) => child.className)).toEqual(["btn__label", "btn__spinner"]);
    });

    it("restores the original label even when the content was replaced while busy", () => {
        const element = button("Add to cart");

        setButtonBusy(element, true);
        element.textContent = "Something else";
        setButtonBusy(element, false);

        expect(element.innerHTML).toBe("Add to cart");
    });

    it("ignores a second busy call, so the label is never lost", () => {
        const element = button();

        setButtonBusy(element, true);
        setButtonBusy(element, true);
        setButtonBusy(element, false);

        expect(element.innerHTML).toBe("Add to cart");
    });

    it("is a no-op when releasing a button that was never busy, or with none at all", () => {
        const element = button();

        setButtonBusy(element, false);
        expect(element.textContent).toBe("Add to cart");
        expect(() => setButtonBusy(null, true)).not.toThrow();
    });
});
