// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
    required,
    email,
    minLength,
    matches,
    when,
    runRules,
    isValidEmail,
    enhanceValidation,
    maxLength,
    registerAttributeValidator,
} from "./form-validation.ts";
import { i18n } from "mage-obsidian/runtime/i18nCore.ts";

describe("form-validation pure rules", () => {
    it("required flags empty/whitespace values", () => {
        expect(required()("", {})).toBe("This is a required field.");
        expect(required()("   ", {})).toBe("This is a required field.");
        expect(required()("x", {})).toBeNull();
        expect(required("Custom")("", {})).toBe("Custom");
    });

    it("email validates shape only on non-empty values", () => {
        expect(email()("", {})).toBeNull();
        expect(email()("not-an-email", {})).toBe("Please enter a valid email address.");
        expect(email()("a@b.co", {})).toBeNull();
        expect(isValidEmail("a@b.co")).toBe(true);
        expect(isValidEmail("a@b")).toBe(false);
    });

    it("minLength only triggers above empty and below the threshold", () => {
        expect(minLength(8)("", {})).toBeNull();
        expect(minLength(8)("short", {})).toContain("at least 8");
        expect(minLength(8)("longenough", {})).toBeNull();
    });

    it("matches compares against another field's value", () => {
        expect(matches("password")("abc", { password: "abc" })).toBeNull();
        expect(matches("password")("abc", { password: "xyz" })).toBe("The two passwords do not match.");
    });

    it("runRules returns the first failing message", () => {
        expect(runRules("", {}, [required(), email()])).toBe("This is a required field.");
        expect(runRules("bad", {}, [required(), email()])).toBe("Please enter a valid email address.");
        expect(runRules("a@b.co", {}, [required(), email()])).toBeNull();
    });

    it("when applies a rule only while the predicate holds", () => {
        const rule = when((all) => all.toggle === "1", required("req"));
        expect(rule("", { toggle: "1" })).toBe("req");
        expect(rule("", { toggle: "" })).toBeNull();
    });
});

describe("form-validation default messages", () => {
    afterEach(() => vi.restoreAllMocks());

    it("run every default message through the translation layer", () => {
        vi.spyOn(i18n, "$t").mockImplementation((phrase: string, ...args: unknown[]) =>
            args.reduce<string>((text, arg, index) => text.replace(`%${index + 1}`, String(arg)), `[es] ${phrase}`),
        );

        expect(required()("", {})).toBe("[es] This is a required field.");
        expect(email()("bad", {})).toBe("[es] Please enter a valid email address.");
        expect(minLength(8)("short", {})).toBe("[es] Please enter at least 8 characters.");
        expect(maxLength(3)("long", {})).toBe("[es] Please enter no more than 3 characters.");
        expect(matches("password")("a", { password: "b" })).toBe("[es] The two passwords do not match.");
    });

    it("keeps the message a caller passes untouched", () => {
        vi.spyOn(i18n, "$t").mockImplementation((phrase: string) => `[es] ${phrase}`);

        expect(required("Custom")("", {})).toBe("Custom");
        expect(minLength(8, "Short")("abc", {})).toBe("Short");
    });
});

describe("enhanceValidation DOM wiring", () => {
    function buildForm(): HTMLFormElement {
        document.body.innerHTML = `
            <form>
                <input id="f-email" name="email" />
                <input id="f-password" name="password" type="password" />
                <button type="submit">Go</button>
            </form>`;
        return document.querySelector("form") as HTMLFormElement;
    }

    beforeEach(() => {
        document.body.innerHTML = "";
    });

    it("disables native validation so the accessible handler owns submit", () => {
        const form = buildForm();
        enhanceValidation(form, { email: [required()] });
        // With JS active, native bubbles must not pre-empt our submit handler.
        expect(form.noValidate).toBe(true);
    });

    it("blocks an invalid submit, marks fields and inserts accessible errors", () => {
        const form = buildForm();
        const onValidSubmit = vi.fn();
        enhanceValidation(form, {
            email: [required(), email()],
            password: [required()],
        }, { onValidSubmit });

        const submit = new Event("submit", { cancelable: true });
        form.dispatchEvent(submit);

        expect(submit.defaultPrevented).toBe(true);
        expect(onValidSubmit).not.toHaveBeenCalled();

        const emailField = document.getElementById("f-email") as HTMLInputElement;
        expect(emailField.getAttribute("aria-invalid")).toBe("true");
        const errorNode = document.getElementById("f-email-error");
        expect(errorNode?.getAttribute("role")).toBe("alert");
        expect(emailField.getAttribute("aria-describedby")).toBe("f-email-error");
        // First invalid field receives focus.
        expect(document.activeElement).toBe(emailField);
    });

    it("hands a valid submit to onValidSubmit and clears errors", () => {
        const form = buildForm();
        const onValidSubmit = vi.fn();
        enhanceValidation(form, {
            email: [required(), email()],
            password: [required()],
        }, { onValidSubmit });

        (document.getElementById("f-email") as HTMLInputElement).value = "ada@shop.test";
        (document.getElementById("f-password") as HTMLInputElement).value = "secret";

        const submit = new Event("submit", { cancelable: true });
        form.dispatchEvent(submit);

        expect(submit.defaultPrevented).toBe(true); // intercepted for the callback
        expect(onValidSubmit).toHaveBeenCalledWith(
            { email: "ada@shop.test", password: "secret" },
            form,
        );
    });

    it("gates a conditional field on its checkbox", () => {
        document.body.innerHTML = `
            <form>
                <input type="checkbox" name="toggle" value="1" />
                <input id="f-extra" name="extra" />
                <button type="submit">Go</button>
            </form>`;
        const form = document.querySelector("form") as HTMLFormElement;
        enhanceValidation(form, {
            toggle: [],
            extra: [when((all) => all.toggle !== "", required())],
        });

        // Checkbox off → the empty conditional field does not block submit.
        let submit = new Event("submit", { cancelable: true });
        form.dispatchEvent(submit);
        expect(submit.defaultPrevented).toBe(false);

        // Checkbox on + field empty → blocked.
        (form.querySelector('[name="toggle"]') as HTMLInputElement).checked = true;
        submit = new Event("submit", { cancelable: true });
        form.dispatchEvent(submit);
        expect(submit.defaultPrevented).toBe(true);
    });

    it("validates and flags a required select", () => {
        document.body.innerHTML = `
            <form>
                <select id="f-region" name="region_id">
                    <option value="">Pick one</option>
                    <option value="1">Alabama</option>
                </select>
                <button type="submit">Go</button>
            </form>`;
        const form = document.querySelector("form") as HTMLFormElement;
        enhanceValidation(form, { region_id: [required()] });

        let submit = new Event("submit", { cancelable: true });
        form.dispatchEvent(submit);
        expect(submit.defaultPrevented).toBe(true);
        expect(document.getElementById("f-region")?.getAttribute("aria-invalid")).toBe("true");

        (document.getElementById("f-region") as HTMLSelectElement).value = "1";
        submit = new Event("submit", { cancelable: true });
        form.dispatchEvent(submit);
        expect(submit.defaultPrevented).toBe(false);
    });

    it("lets a valid form submit natively when no callback is given", () => {
        const form = buildForm();
        enhanceValidation(form, { email: [required(), email()] });

        (document.getElementById("f-email") as HTMLInputElement).value = "ada@shop.test";

        const submit = new Event("submit", { cancelable: true });
        form.dispatchEvent(submit);

        // Not prevented → the native POST proceeds.
        expect(submit.defaultPrevented).toBe(false);
    });
});

// The field macro renders the error node up front so it carries the styles and
// the aria-describedby target; the enhancer has to write into that one.
describe("enhanceValidation and the field macro's error node", () => {
    const buildMacroForm = (): HTMLFormElement => {
        document.body.innerHTML = `
            <form>
                <div class="field">
                    <label class="field__label" for="field-email">Email<span class="field__required" aria-hidden="true">*</span></label>
                    <input class="field__control" type="email" id="field-email" name="email" required aria-required="true" aria-describedby="field-email-error">
                    <p class="field__error" id="field-email-error" role="alert"></p>
                </div>
            </form>`;
        return document.querySelector("form") as HTMLFormElement;
    };

    it("fills the node that is already there instead of injecting a second one", () => {
        const form = buildMacroForm();
        enhanceValidation(form, { email: [required("Required.")] });

        form.dispatchEvent(new Event("submit", { cancelable: true }));

        expect(form.querySelectorAll(".field__error")).toHaveLength(1);
        const node = document.getElementById("field-email-error") as HTMLElement;
        expect(node.textContent).toBe("Required.");
        expect(node.classList.contains("field__error")).toBe(true);
        expect(document.getElementById("field-email")?.getAttribute("aria-invalid")).toBe("true");
    });

    it("empties the node rather than removing it once the value is fixed", () => {
        const form = buildMacroForm();
        enhanceValidation(form, { email: [required("Required.")] });
        form.dispatchEvent(new Event("submit", { cancelable: true }));

        const input = document.getElementById("field-email") as HTMLInputElement;
        input.value = "ada@shop.test";
        input.dispatchEvent(new Event("blur"));

        const node = document.getElementById("field-email-error") as HTMLElement;
        expect(node).not.toBeNull();
        expect(node.textContent).toBe("");
        expect(input.hasAttribute("aria-invalid")).toBe(false);
        expect(input.getAttribute("aria-describedby")).toBe("field-email-error");
    });

    it("still works on a form that has no pre-rendered node", () => {
        document.body.innerHTML = `<form><input id="bare" name="email"></form>`;
        const form = document.querySelector("form") as HTMLFormElement;
        enhanceValidation(form, { email: [required("Required.")] });

        form.dispatchEvent(new Event("submit", { cancelable: true }));

        const node = document.getElementById("bare-error") as HTMLElement;
        expect(node?.className).toBe("field__error");
        expect(node?.textContent).toBe("Required.");
    });
});

describe("maxLength", () => {
    it("only triggers above the threshold", () => {
        expect(maxLength(5)("", {})).toBeNull();
        expect(maxLength(5)("12345", {})).toBeNull();
        expect(maxLength(5)("123456", {})).toContain("no more than 5");
        expect(maxLength(5, "Too long")("123456", {})).toBe("Too long");
    });
});

describe("registerAttributeValidator", () => {
    const unregister: (() => void)[] = [];
    const register = (code: string, validator: Parameters<typeof registerAttributeValidator>[1]): void => {
        unregister.push(registerAttributeValidator(code, validator));
    };

    function buildForm(extra = ""): HTMLFormElement {
        document.body.innerHTML = `
            <form data-err-required="Required here">
                <input id="f-name" name="firstname" />
                <input id="f-badge" name="badge_id" data-custom-attribute ${extra} />
                <button type="submit">Go</button>
            </form>`;
        return document.querySelector("form") as HTMLFormElement;
    }

    const submit = (form: HTMLFormElement): Event => {
        const event = new Event("submit", { cancelable: true });
        form.dispatchEvent(event);
        return event;
    };

    const errorOf = (id: string): string => document.getElementById(`${id}-error`)?.textContent ?? "";

    afterEach(() => {
        unregister.splice(0).forEach((undo) => undo());
    });

    it("applies a registered validator to the matching field of any form", () => {
        register("badge_id", (value) => (value.startsWith("B-") ? null : "Badges start with B-"));
        const form = buildForm();
        (document.getElementById("f-badge") as HTMLInputElement).value = "X-1";
        enhanceValidation(form, { firstname: [] });

        const event = submit(form);

        expect(event.defaultPrevented).toBe(true);
        expect(errorOf("f-badge")).toBe("Badges start with B-");
        expect(document.getElementById("f-badge")?.getAttribute("aria-invalid")).toBe("true");
    });

    it("lets a valid value through to a native submit", () => {
        register("badge_id", (value) => (value.startsWith("B-") ? null : "Badges start with B-"));
        const form = buildForm();
        (document.getElementById("f-badge") as HTMLInputElement).value = "B-1";
        enhanceValidation(form, { firstname: [] });

        expect(submit(form).defaultPrevented).toBe(false);
    });

    it("hands the validator every field's value", () => {
        const validator = vi.fn(() => null);
        register("badge_id", validator);
        const form = buildForm();
        (document.getElementById("f-name") as HTMLInputElement).value = "Ada";
        (document.getElementById("f-badge") as HTMLInputElement).value = "B-1";
        enhanceValidation(form, { firstname: [] });

        submit(form);

        expect(validator).toHaveBeenCalledWith("B-1", expect.objectContaining({ firstname: "Ada", badge_id: "B-1" }));
    });

    it("picks up a validator registered after the form was enhanced", () => {
        const form = buildForm();
        enhanceValidation(form, { firstname: [] });
        register("badge_id", () => "Always wrong");

        expect(submit(form).defaultPrevented).toBe(true);
        expect(errorOf("f-badge")).toBe("Always wrong");
    });

    it("stops applying a validator once it is unregistered", () => {
        const undo = registerAttributeValidator("badge_id", () => "Always wrong");
        const form = buildForm();
        enhanceValidation(form, { firstname: [] });
        undo();

        expect(submit(form).defaultPrevented).toBe(false);
    });

    it("keeps the other validators of a code when one is unregistered", () => {
        const undo = registerAttributeValidator("badge_id", () => "First");
        register("badge_id", () => "Second");
        const form = buildForm();
        enhanceValidation(form, { firstname: [] });
        undo();

        submit(form);

        expect(errorOf("f-badge")).toBe("Second");
    });

    it("runs several validators of one code until the first failure", () => {
        const second = vi.fn(() => "Second");
        register("badge_id", () => "First");
        register("badge_id", second);
        const form = buildForm();
        enhanceValidation(form, { firstname: [] });

        submit(form);

        expect(errorOf("f-badge")).toBe("First");
        expect(second).not.toHaveBeenCalled();
    });

    it("ignores a code the form has no field for", () => {
        const validator = vi.fn(() => "nope");
        register("absent_code", validator);
        const form = buildForm();
        enhanceValidation(form, { firstname: [] });

        expect(submit(form).defaultPrevented).toBe(false);
        expect(validator).not.toHaveBeenCalled();
    });

    it("validates on blur too", () => {
        register("badge_id", () => "Always wrong");
        const form = buildForm();
        enhanceValidation(form, { firstname: [] });

        document.getElementById("f-badge")?.dispatchEvent(new Event("blur"));

        expect(errorOf("f-badge")).toBe("Always wrong");
    });
});

describe("custom attribute constraints rendered by the server", () => {
    function buildForm(attributes: string): HTMLFormElement {
        document.body.innerHTML = `
            <form data-err-required="Required here">
                <input id="f-badge" name="badge_id" data-custom-attribute ${attributes} />
                <button type="submit">Go</button>
            </form>`;
        return document.querySelector("form") as HTMLFormElement;
    }

    const setAndSubmit = (form: HTMLFormElement, value: string): Event => {
        (document.getElementById("f-badge") as HTMLInputElement).value = value;
        const event = new Event("submit", { cancelable: true });
        form.dispatchEvent(event);
        return event;
    };

    const error = (): string => document.getElementById("f-badge-error")?.textContent ?? "";

    it("enforces minlength although native validation is off", () => {
        const form = buildForm('minlength="3"');
        enhanceValidation(form, {});

        expect(setAndSubmit(form, "ab").defaultPrevented).toBe(true);
        expect(error()).toContain("at least 3");
        expect(setAndSubmit(form, "abc").defaultPrevented).toBe(false);
    });

    it("enforces maxlength", () => {
        const form = buildForm('maxlength="4"');
        enhanceValidation(form, {});

        expect(setAndSubmit(form, "abcde").defaultPrevented).toBe(true);
        expect(error()).toContain("no more than 4");
        expect(setAndSubmit(form, "abcd").defaultPrevented).toBe(false);
    });

    it("uses the translated messages the server rendered", () => {
        const form = buildForm('maxlength="4" data-error-maxlength="Máximo 4 caracteres"');
        enhanceValidation(form, {});

        setAndSubmit(form, "abcde");

        expect(error()).toBe("Máximo 4 caracteres");
    });

    it("enforces required with the form's translated message", () => {
        const form = buildForm("required");
        enhanceValidation(form, {});

        expect(setAndSubmit(form, "").defaultPrevented).toBe(true);
        expect(error()).toBe("Required here");
    });

    it("keeps the length rules when the caller already ruled the field", () => {
        const form = buildForm("required maxlength=\"4\"");
        enhanceValidation(form, { badge_id: [required("Caller message")] });

        expect(setAndSubmit(form, "").defaultPrevented).toBe(true);
        expect(error()).toBe("Caller message");
        expect(setAndSubmit(form, "abcde").defaultPrevented).toBe(true);
        expect(error()).toContain("no more than 4");
    });

    it("leaves controls that are not custom attributes alone", () => {
        document.body.innerHTML = `<form><input name="city" maxlength="2" /><button type="submit">Go</button></form>`;
        const form = document.querySelector("form") as HTMLFormElement;
        (form.elements.namedItem("city") as HTMLInputElement).value = "Madrid";
        enhanceValidation(form, {});

        const event = new Event("submit", { cancelable: true });
        form.dispatchEvent(event);

        expect(event.defaultPrevented).toBe(false);
    });
});
