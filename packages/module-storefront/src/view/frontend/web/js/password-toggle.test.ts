// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { beforeEach, describe, expect, it, vi, afterEach } from "vitest";
import { bindPasswordToggles } from "./password-toggle.ts";
import { i18n } from "mage-obsidian/runtime/i18nCore.ts";

const render = (markup: string): HTMLInputElement => {
    document.body.innerHTML = markup;
    bindPasswordToggles();
    return document.querySelector("input") as HTMLInputElement;
};

const passwordField = (formAttrs = ""): HTMLInputElement =>
    render(`
        <form ${formAttrs}>
            <div class="field">
                <label class="field__label" for="pwd">Password</label>
                <input class="field__control" type="password" id="pwd" name="password">
            </div>
        </form>`);

const toggle = (): HTMLButtonElement =>
    document.querySelector(".field-password__toggle") as HTMLButtonElement;

beforeEach(() => {
    document.body.innerHTML = "";
});

afterEach(() => vi.restoreAllMocks());

describe("bindPasswordToggles", () => {
    it("gives every password field a way to read what was typed", () => {
        const input = passwordField();

        expect(input.parentElement?.className).toBe("field-password");
        expect(toggle()).not.toBeNull();
        expect(toggle().type).toBe("button");
    });

    it("reveals and hides the value", () => {
        const input = passwordField();

        toggle().click();
        expect(input.type).toBe("text");

        toggle().click();
        expect(input.type).toBe("password");
    });

    it("reports its state to assistive tech", () => {
        const input = passwordField();

        expect(toggle().getAttribute("aria-pressed")).toBe("false");
        expect(toggle().getAttribute("aria-label")).toBe("Show password");
        expect(toggle().getAttribute("aria-controls")).toBe(input.id);

        toggle().click();

        expect(toggle().getAttribute("aria-pressed")).toBe("true");
        expect(toggle().getAttribute("aria-label")).toBe("Hide password");
    });

    it("takes its wording from the form when the page supplies one", () => {
        passwordField('data-pwd-show="Mostrar" data-pwd-hide="Ocultar"');

        expect(toggle().getAttribute("aria-label")).toBe("Mostrar");
        toggle().click();
        expect(toggle().getAttribute("aria-label")).toBe("Ocultar");
    });

    it("swaps the icon so the control does not read as stuck", () => {
        passwordField();
        const href = () => toggle().querySelector("use")?.getAttribute("href") ?? "";

        expect(href()).toContain("eye.svg");
        toggle().click();
        expect(href()).toContain("eye-slash.svg");
    });

    it("draws its icon from the base the page publishes in its data block", () => {
        document.head.innerHTML =
            '<script type="application/json" data-mage-obsidian-config="icons">{"baseUrl":"/static/icons/"}</script>';
        passwordField();

        expect(toggle().querySelector("use")?.getAttribute("href")).toBe("/static/icons/20/solid/eye.svg#icon");
    });

    it("keeps the caret in the field after toggling", () => {
        const input = passwordField();

        toggle().click();

        expect(document.activeElement).toBe(input);
    });

    it("leaves other inputs alone", () => {
        render(`
            <div class="field">
                <input class="field__control" type="email" id="email" name="email">
            </div>`);

        expect(toggle()).toBeNull();
    });

    it("does not stack a second toggle when it runs again", () => {
        passwordField();
        bindPasswordToggles();

        expect(document.querySelectorAll(".field-password__toggle")).toHaveLength(1);
    });
});

describe("password toggle default labels", () => {
    it("words the toggle through the translation layer when the form carries none", () => {
        vi.spyOn(i18n, "$t").mockImplementation((phrase: string, ...args: unknown[]) =>
        args.reduce<string>((text, arg, index) => text.replace(`%${index + 1}`, String(arg)), `[es] ${phrase}`),
    );
        passwordField();

        expect(toggle().getAttribute("aria-label")).toBe("[es] Show password");
    });
});
