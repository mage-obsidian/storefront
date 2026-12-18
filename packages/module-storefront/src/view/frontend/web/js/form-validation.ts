// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
// Accessible inline validation for the auth forms — the progressive layer over
// the native HTML5-validated <form>. The validators are pure (unit-tested in
// isolation); enhanceValidation only wires them to the DOM: it toggles
// aria-invalid, links each field to a role=alert error node via aria-describedby,
// focuses the first invalid field on submit, and either hands a valid submit to a
// callback (AJAX login) or lets it proceed natively (register / forgot / reset).

import { i18n } from "mage-obsidian/runtime/i18nCore.ts";

export type Rule = (value: string, all: Record<string, string>) => string | null;

export function isValidEmail(value: string): boolean {
    // Pragmatic shape check (server-side validation remains authoritative).
    return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value.trim());
}

export const required = (message?: string): Rule =>
    (value) => (value.trim() === "" ? (message ?? i18n.$t("This is a required field.")) : null);

export const email = (message?: string): Rule =>
    (value) => (value.trim() !== "" && !isValidEmail(value)
        ? (message ?? i18n.$t("Please enter a valid email address."))
        : null);

export const minLength = (length: number, message?: string): Rule =>
    (value) => (value !== "" && value.length < length
        ? (message ?? i18n.$t("Please enter at least %1 characters.", length))
        : null);

export const maxLength = (length: number, message?: string): Rule =>
    (value) => (value.length > length
        ? (message ?? i18n.$t("Please enter no more than %1 characters.", length))
        : null);

export const matches = (otherField: string, message?: string): Rule =>
    (value, all) => (value !== (all[otherField] ?? "")
        ? (message ?? i18n.$t("The two passwords do not match."))
        : null);

/** Apply a rule only when the predicate holds (e.g. a field shown by a checkbox). */
export const when = (predicate: (all: Record<string, string>) => boolean, rule: Rule): Rule =>
    (value, all) => (predicate(all) ? rule(value, all) : null);

/** First failing rule's message, or null when the value passes every rule. */
export function runRules(value: string, all: Record<string, string>, rules: Rule[]): string | null {
    for (const rule of rules) {
        const error = rule(value, all);
        if (error !== null) {
            return error;
        }
    }
    return null;
}

/** Any control enhanceValidation can read and flag (text inputs, selects, textareas). */
export type ValidatableField = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

const isValidatable = (el: unknown): el is ValidatableField =>
    el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement;

export interface FieldRules {
    [fieldName: string]: Rule[];
}

export type AttributeValidator = Rule;

const attributeValidators = new Map<string, Set<AttributeValidator>>();

export function registerAttributeValidator(code: string, validator: AttributeValidator): () => void {
    const registered = attributeValidators.get(code) ?? new Set<AttributeValidator>();
    registered.add(validator);
    attributeValidators.set(code, registered);

    return () => {
        registered.delete(validator);
        if (registered.size === 0 && attributeValidators.get(code) === registered) {
            attributeValidators.delete(code);
        }
    };
}

const CUSTOM_ATTRIBUTE = "[data-custom-attribute]";

function lengthLimit(control: ValidatableField, attribute: "minlength" | "maxlength"): number | null {
    const limit = Number.parseInt(control.getAttribute(attribute) ?? "", 10);

    return Number.isInteger(limit) && limit > 0 ? limit : null;
}

function customAttributeRules(form: HTMLFormElement): FieldRules {
    const rules: FieldRules = {};
    for (const control of Array.from(form.querySelectorAll(CUSTOM_ATTRIBUTE))) {
        if (!isValidatable(control) || control.name === "") {
            continue;
        }
        const minimum = lengthLimit(control, "minlength");
        const maximum = lengthLimit(control, "maxlength");
        rules[control.name] = [
            ...(control.required ? [required(form.dataset.errRequired)] : []),
            ...(minimum === null ? [] : [minLength(minimum, control.dataset.errorMinlength)]),
            ...(maximum === null ? [] : [maxLength(maximum, control.dataset.errorMaxlength)]),
        ];
    }

    return rules;
}

export interface EnhanceOptions {
    /**
     * Called with the collected values when every field passes. When provided,
     * the native submit is suppressed (the caller drives an AJAX flow); when
     * omitted, a valid form submits natively.
     */
    onValidSubmit?: (values: Record<string, string>, form: HTMLFormElement) => void;
}

function collectValues(form: HTMLFormElement, fields: string[]): Record<string, string> {
    const values: Record<string, string> = {};
    for (const name of fields) {
        const field = form.elements.namedItem(name);
        if (field instanceof HTMLInputElement) {
            // A checkbox reports its value only when checked, so predicates can
            // gate rules on it (e.g. validate the password only when "change
            // password" is ticked).
            values[name] = field.type === "checkbox" ? (field.checked ? field.value || "1" : "") : field.value;
        } else if (field instanceof HTMLSelectElement || field instanceof HTMLTextAreaElement) {
            values[name] = field.value;
        } else {
            values[name] = "";
        }
    }
    return values;
}

/**
 * Writes into the `<p class="field__error">` the field macro already rendered,
 * emptying it rather than removing it: the node owns the `aria-describedby`
 * target and the styles, and one that is injected on demand has neither.
 */
function setFieldError(form: HTMLFormElement, name: string, message: string | null): void {
    const field = form.elements.namedItem(name);
    if (!isValidatable(field)) {
        return;
    }
    const errorId = `${field.id || name}-error`;
    let node = document.getElementById(errorId);

    if (!node) {
        node = document.createElement("p");
        node.id = errorId;
        node.className = "field__error";
        node.setAttribute("role", "alert");
        field.setAttribute("aria-describedby", errorId);
        field.insertAdjacentElement("afterend", node);
    }

    if (message === null) {
        field.removeAttribute("aria-invalid");
        node.textContent = "";

        return;
    }

    field.setAttribute("aria-invalid", "true");
    node.textContent = message;
}

/**
 * Wire accessible inline validation onto a form. Fields are validated on blur and
 * on submit; `data-error-<rule>` attributes (set in Twig with translated copy)
 * override the default English messages where present.
 */
export function enhanceValidation(
    form: HTMLFormElement,
    fieldRules: FieldRules,
    options: EnhanceOptions = {},
): void {
    const baseRules: FieldRules = { ...fieldRules };
    for (const [name, rules] of Object.entries(customAttributeRules(form))) {
        baseRules[name] = [...(baseRules[name] ?? []), ...rules];
    }

    const fieldNames = (): string[] => {
        const registered = Array.from(attributeValidators.keys()).filter((code) =>
            isValidatable(form.elements.namedItem(code)),
        );

        return Array.from(new Set([...Object.keys(baseRules), ...registered]));
    };

    const rulesFor = (name: string): Rule[] => [
        ...(baseRules[name] ?? []),
        ...Array.from(attributeValidators.get(name) ?? []),
    ];

    // With JS active we own validation, so suppress the browser's native bubble
    // (it would otherwise block the submit event before our accessible handler
    // runs). The required/type/minlength attributes still guard the no-JS path.
    form.noValidate = true;

    const validateField = (name: string): boolean => {
        const all = collectValues(form, fieldNames());
        const error = runRules(all[name] ?? "", all, rulesFor(name));
        setFieldError(form, name, error);
        return error === null;
    };

    for (const name of fieldNames()) {
        const field = form.elements.namedItem(name);
        if (isValidatable(field)) {
            // Validate on blur once the user has engaged; clears as they fix it.
            field.addEventListener("blur", () => validateField(name));
        }
    }

    form.addEventListener("submit", (event) => {
        const fields = fieldNames();
        let firstInvalid: string | null = null;
        for (const name of fields) {
            if (!validateField(name) && firstInvalid === null) {
                firstInvalid = name;
            }
        }

        if (firstInvalid !== null) {
            event.preventDefault();
            const field = form.elements.namedItem(firstInvalid);
            if (isValidatable(field)) {
                field.focus();
            }
            return;
        }

        if (options.onValidSubmit) {
            event.preventDefault();
            options.onValidSubmit(collectValues(form, fields), form);
        }
    });
}
