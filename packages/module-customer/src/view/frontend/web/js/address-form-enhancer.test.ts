// This file is part of the MageObsidian - Customer project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { afterEach, describe, it, expect, beforeEach, vi } from "vitest";
import { i18n } from "mage-obsidian/runtime/i18nCore.ts";
import { computeRegionState, enhanceAddressForm } from "./address-form-enhancer.ts";

const REGION_JSON = {
    config: { show_all_regions: true, regions_required: ["US", "ES"] },
    US: [
        { id: 1, name: "Alabama" },
        { id: 2, name: "Alaska" },
    ],
};

describe("computeRegionState", () => {
    it("uses a populated select for a country with regions", () => {
        const state = computeRegionState(REGION_JSON, "US");
        expect(state.mode).toBe("select");
        expect(state.required).toBe(true);
        expect(state.regions).toHaveLength(2);
    });

    it("falls back to a free-text input for a country without regions", () => {
        const state = computeRegionState(REGION_JSON, "GB");
        expect(state.mode).toBe("text");
        expect(state.required).toBe(false);
        expect(state.regions).toEqual([]);
    });

    it("skips a region entry that is not an object", () => {
        const state = computeRegionState({ US: [null, { id: "12", name: "California" }] }, "US");

        expect(state.regions).toEqual([{ id: "12", name: "California" }]);
    });

    it("reads requiredness from the directory config even without region data", () => {
        const state = computeRegionState({ config: { regions_required: ["XX"] } }, "XX");
        expect(state.mode).toBe("text");
        expect(state.required).toBe(true);
    });
});

describe("computeRegionState region payloads", () => {
    const ID_KEYED = {
        config: { show_all_regions: true, regions_required: ["US"] },
        US: {
            "3": { code: "AZ", name: "Arizona" },
            "1": { code: "AL", name: "Alabama" },
            "2": { code: "AK", name: "Alaska" },
        },
    };

    afterEach(() => {
        document.documentElement.removeAttribute("lang");
    });

    it("decodes the id-keyed object Magento's getRegionJson() emits", () => {
        const state = computeRegionState(ID_KEYED, "US");

        expect(state.mode).toBe("select");
        expect(state.required).toBe(true);
        expect(state.regions).toEqual([
            { id: "1", name: "Alabama" },
            { id: "2", name: "Alaska" },
            { id: "3", name: "Arizona" },
        ]);
    });

    it("decodes the same regions from an array", () => {
        const fromArray = computeRegionState(
            { US: [{ id: "3", name: "Arizona" }, { id: "1", name: "Alabama" }, { id: "2", name: "Alaska" }] },
            "US",
        );

        expect(fromArray.regions).toEqual(computeRegionState(ID_KEYED, "US").regions);
    });

    it("skips an id-keyed entry that has no name or is not an object", () => {
        const state = computeRegionState({ US: { "1": { code: "AL" }, "2": "nonsense", "3": { name: "Ohio" } } }, "US");

        expect(state.regions).toEqual([{ id: "3", name: "Ohio" }]);
    });

    it("answers a free-text control for a country whose entry is neither shape", () => {
        expect(computeRegionState({ US: "nonsense" }, "US").mode).toBe("text");
        expect(computeRegionState({ US: {} }, "US").mode).toBe("text");
    });

    it("sorts accent-insensitively in the page language", () => {
        document.documentElement.lang = "es";
        const state = computeRegionState(
            { ES: { "1": { name: "Zaragoza" }, "2": { name: "Álava" }, "3": { name: "Barcelona" }, "4": { name: "alicante" } } },
            "ES",
        );

        expect(state.regions.map((region) => region.name)).toEqual(["Álava", "alicante", "Barcelona", "Zaragoza"]);
    });

    it("sorts an array payload the same way, whatever order the server sent", () => {
        const state = computeRegionState(
            { US: [{ id: "9", name: "Utah" }, { id: "4", name: "Ohio" }, { id: "7", name: "Texas" }] },
            "US",
        );

        expect(state.regions.map((region) => region.name)).toEqual(["Ohio", "Texas", "Utah"]);
    });
});

describe("enhanceAddressForm region swapping", () => {
    function buildForm(): HTMLFormElement {
        document.body.innerHTML = `
            <form data-address-form data-err-required="Required">
                <script type="application/json" data-region-json>${JSON.stringify(REGION_JSON)}</script>
                <input name="firstname" value="Ada" />
                <input name="lastname" value="Lovelace" />
                <input name="telephone" value="555" />
                <input name="street[0]" value="1 Way" />
                <input name="city" value="Town" />
                <input name="postcode" value="0000" />
                <select name="country_id" data-country>
                    <option value="US" selected>United States</option>
                    <option value="GB">United Kingdom</option>
                </select>
                <select name="region_id" data-region-select>
                    <option value="">Pick one</option>
                    <option value="1">Alabama</option>
                </select>
                <input name="region" data-region-input class="hidden" disabled />
                <button type="submit">Save</button>
            </form>`;
        return document.querySelector("form") as HTMLFormElement;
    }

    beforeEach(() => {
        document.body.innerHTML = "";
    });

    it("swaps to the free-text input when the country has no regions", () => {
        const form = buildForm();
        enhanceAddressForm(form);

        const country = form.querySelector("[data-country]") as HTMLSelectElement;
        const select = form.querySelector("[data-region-select]") as HTMLSelectElement;
        const input = form.querySelector("[data-region-input]") as HTMLInputElement;

        country.value = "GB";
        country.dispatchEvent(new Event("change"));

        expect(select.disabled).toBe(true);
        expect(select.classList.contains("hidden")).toBe(true);
        expect(input.disabled).toBe(false);
        expect(input.classList.contains("hidden")).toBe(false);
    });

    it("repopulates the select when switching back to a country with regions", () => {
        const form = buildForm();
        enhanceAddressForm(form);

        const country = form.querySelector("[data-country]") as HTMLSelectElement;
        const select = form.querySelector("[data-region-select]") as HTMLSelectElement;

        country.value = "GB";
        country.dispatchEvent(new Event("change"));
        country.value = "US";
        country.dispatchEvent(new Event("change"));

        expect(select.disabled).toBe(false);
        expect(select.classList.contains("hidden")).toBe(false);
        // Placeholder + the two US regions.
        expect(select.options).toHaveLength(3);
        expect(select.options[1].text).toBe("Alabama");
    });

    it("requires the region select while the country needs one", () => {
        const form = buildForm();
        enhanceAddressForm(form);

        // US selected, region empty → blocked.
        let submit = new Event("submit", { cancelable: true });
        form.dispatchEvent(submit);
        expect(submit.defaultPrevented).toBe(true);

        // Pick a region → passes.
        (form.querySelector("[data-region-select]") as HTMLSelectElement).value = "1";
        submit = new Event("submit", { cancelable: true });
        form.dispatchEvent(submit);
        expect(submit.defaultPrevented).toBe(false);
    });

    it("drops the region requirement for a country without regions", () => {
        const form = buildForm();
        enhanceAddressForm(form);

        const country = form.querySelector("[data-country]") as HTMLSelectElement;
        country.value = "GB";
        country.dispatchEvent(new Event("change"));

        // Region untouched but no longer required → submit proceeds.
        const submit = new Event("submit", { cancelable: true });
        form.dispatchEvent(submit);
        expect(submit.defaultPrevented).toBe(false);
    });
});

describe("enhanceAddressForm store rules", () => {
    afterEach(() => vi.restoreAllMocks());

    function buildForm(extra = "", optionalZip = '["IE"]'): HTMLFormElement {
        document.body.innerHTML = `
            <form data-address-form data-optional-zip='${optionalZip}' data-err-required="Required">
                <script type="application/json" data-region-json>${JSON.stringify(REGION_JSON)}</script>
                <input name="firstname" value="Ada" required />
                <input name="lastname" value="Lovelace" required />
                <input name="street[0]" value="1 Way" required />
                <input name="city" value="Town" required />
                <label for="zip">Zip<span class="field__required" aria-hidden="true">*</span></label>
                <input id="zip" name="postcode" value="" required aria-required="true" />
                <p id="zip-error" class="field__error" role="alert"></p>
                ${extra}
                <select name="country_id" data-country>
                    <option value="GB" selected>United Kingdom</option>
                    <option value="IE">Ireland</option>
                </select>
                <select name="region_id" data-region-select class="hidden" disabled>
                    <option value="">Pick one</option>
                </select>
                <input name="region" data-region-input />
                <button type="submit">Save</button>
            </form>`;
        return document.querySelector("form") as HTMLFormElement;
    }

    const submit = (form: HTMLFormElement): boolean => {
        const event = new Event("submit", { cancelable: true });
        form.dispatchEvent(event);
        return event.defaultPrevented;
    };

    const chooseCountry = (form: HTMLFormElement, value: string): void => {
        const country = form.querySelector("[data-country]") as HTMLSelectElement;
        country.value = value;
        country.dispatchEvent(new Event("change"));
    };

    it("blocks a blank postcode in a country the store does not declare optional", () => {
        const form = buildForm();
        enhanceAddressForm(form);

        expect(submit(form)).toBe(true);
    });

    it("lets a blank postcode through once the country is declared optional", () => {
        const form = buildForm();
        enhanceAddressForm(form);

        chooseCountry(form, "IE");

        expect(submit(form)).toBe(false);
    });

    it("drops and restores the required marker on the postcode with the country", () => {
        const form = buildForm();
        enhanceAddressForm(form);
        const postcode = form.querySelector("[name=postcode]") as HTMLInputElement;

        chooseCountry(form, "IE");
        expect(postcode.required).toBe(false);
        expect(postcode.hasAttribute("aria-required")).toBe(false);
        expect(form.querySelector("label .field__required")).toBeNull();

        chooseCountry(form, "GB");
        expect(postcode.required).toBe(true);
        expect(postcode.getAttribute("aria-required")).toBe("true");
        expect(form.querySelector("label .field__required")).not.toBeNull();
    });

    it("words the required message through the translation layer when the form carries none", () => {
        vi.spyOn(i18n, "$t").mockImplementation((phrase: string) => `[es] ${phrase}`);
        const form = buildForm();
        form.removeAttribute("data-err-required");
        enhanceAddressForm(form);

        submit(form);

        expect(form.querySelector("#zip-error")!.textContent).toBe("[es] This is a required field.");
    });

    it("blocks a blank field the store marks required, such as the company", () => {
        const form = buildForm('<input name="company" value="" required />');
        enhanceAddressForm(form);
        chooseCountry(form, "IE");

        expect(submit(form)).toBe(true);
    });

    it("lets a blank telephone through when the store made it optional", () => {
        const form = buildForm('<input name="telephone" value="" />');
        enhanceAddressForm(form);
        chooseCountry(form, "IE");

        expect(submit(form)).toBe(false);
    });
});
