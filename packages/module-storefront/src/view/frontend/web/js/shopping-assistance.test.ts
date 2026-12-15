// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { beforeEach, describe, expect, it } from "vitest";
import { bindShoppingAssistance, decisionFor, recordDecision } from "./shopping-assistance.ts";

const ALLOWED = "2";
const DENIED = "1";

const render = (checked: boolean, attributes = `data-assistance-allowed-value="${ALLOWED}" data-assistance-denied-value="${DENIED}"`): HTMLFormElement => {
    document.body.innerHTML = `
        <form action="/customer/account/editPost" method="post">
            <label>
                <input type="checkbox" data-assistance-checkbox ${checked ? "checked" : ""}>
                <span>Allow remote shopping assistance</span>
            </label>
            <input type="hidden" name="assistance_allowed" value="" data-assistance-decision ${attributes}>
            <button type="submit">Save</button>
        </form>`;
    return document.querySelector("form") as HTMLFormElement;
};

const field = (): HTMLInputElement => document.querySelector("[data-assistance-decision]") as HTMLInputElement;
const decision = (): string => field().value;

beforeEach(() => {
    document.body.innerHTML = "";
});

describe("decisionFor", () => {
    it("reads each decision from the attributes the server published", () => {
        render(true);

        expect(decisionFor(true, field())).toBe(ALLOWED);
        expect(decisionFor(false, field())).toBe(DENIED);
    });

    it("follows whatever values the platform publishes", () => {
        render(true, 'data-assistance-allowed-value="20" data-assistance-denied-value="10"');

        expect(decisionFor(true, field())).toBe("20");
        expect(decisionFor(false, field())).toBe("10");
    });

    it("has no decision when the attribute is missing or blank", () => {
        render(true, 'data-assistance-allowed-value="  "');

        expect(decisionFor(true, field())).toBeNull();
        expect(decisionFor(false, field())).toBeNull();
    });
});

describe("recordDecision", () => {
    it("records a refusal, which an unchecked box would not have posted", () => {
        const form = render(false);

        expect(recordDecision(form)).toBe(DENIED);
        expect(decision()).toBe(DENIED);
    });

    it("records consent", () => {
        expect(recordDecision(render(true))).toBe(ALLOWED);
    });

    it("never writes a literal of its own into the field", () => {
        const form = render(true, "");
        field().value = ALLOWED;

        expect(recordDecision(form)).toBeNull();
        expect(decision()).toBe(ALLOWED);
    });

    it("leaves the server-rendered value alone when only one attribute is published", () => {
        const form = render(false, 'data-assistance-allowed-value="2"');
        field().value = ALLOWED;

        expect(recordDecision(form)).toBeNull();
        expect(decision()).toBe(ALLOWED);
    });

    it("says nothing about a form that carries no opt-in", () => {
        document.body.innerHTML = "<form><button>Save</button></form>";

        expect(recordDecision(document.querySelector("form") as HTMLFormElement)).toBeNull();
    });
});

describe("bindShoppingAssistance", () => {
    it("seeds the decision before the customer touches anything", () => {
        render(true);

        bindShoppingAssistance(document.body);

        expect(decision()).toBe(ALLOWED);
    });

    it("follows the customer changing their mind", () => {
        const form = render(true);
        bindShoppingAssistance(document.body);

        const checkbox = form.querySelector("input[type=checkbox]") as HTMLInputElement;
        checkbox.checked = false;
        checkbox.dispatchEvent(new Event("change", { bubbles: true }));

        expect(decision()).toBe(DENIED);
    });

    it("records it again on submit, whatever else changed the box", () => {
        const form = render(false);
        bindShoppingAssistance(document.body);
        (form.querySelector("input[type=checkbox]") as HTMLInputElement).checked = true;

        form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));

        expect(decision()).toBe(ALLOWED);
    });
});
