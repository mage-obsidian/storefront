// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { describe, it, expect, vi, afterEach } from "vitest";
import {
    addressFieldLabel,
    customAttributesKey,
    defaultAddressRules,
    emptyAddress,
    missingFields,
    normalizeAddressRules,
    normalizeCustomAttributes,
    postcodeRequired,
    toRestAddress,
    type AddressData,
    type AddressRules,
} from "./address.ts";
import { i18n } from "mage-obsidian/runtime/i18nCore.ts";

function filled(overrides: Partial<AddressData> = {}): AddressData {
    return {
        ...emptyAddress("US"),
        firstname: "Ada",
        lastname: "Lovelace",
        street: ["1 Analytical Way", ""],
        city: "London",
        region: "California",
        regionId: 12,
        postcode: "94016",
        telephone: "555-0100",
        ...overrides,
    };
}

afterEach(() => vi.restoreAllMocks());

describe("emptyAddress", () => {
    it("seeds the given country and two blank street lines", () => {
        const address = emptyAddress("PT");
        expect(address.countryId).toBe("PT");
        expect(address.street).toEqual(["", ""]);
        expect(address.regionId).toBeNull();
    });
});

describe("missingFields", () => {
    it("returns nothing for a complete address", () => {
        expect(missingFields(filled(), true)).toEqual([]);
    });

    it("flags each blank required field in form order", () => {
        const address = emptyAddress("US");
        expect(missingFields(address, false)).toEqual([
            "firstname",
            "lastname",
            "street0",
            "city",
            "postcode",
            "telephone",
        ]);
    });

    it("requires a region only when the country mandates a state", () => {
        const address = filled({ region: "", regionId: null });
        expect(missingFields(address, false)).toEqual([]);
        expect(missingFields(address, true)).toEqual(["region"]);
    });

    it("accepts a region id alone as satisfying the region requirement", () => {
        const address = filled({ region: "", regionId: 5 });
        expect(missingFields(address, true)).toEqual([]);
    });

    it("treats a whitespace-only field as missing", () => {
        expect(missingFields(filled({ city: "   " }), true)).toEqual(["city"]);
    });
});

describe("toRestAddress", () => {
    it("maps to Magento's snake_case envelope and drops empty street lines", () => {
        const rest = toRestAddress(filled({ street: ["1 Analytical Way", ""] }));
        expect(rest).toMatchObject({
            country_id: "US",
            region: "California",
            region_id: 12,
            street: ["1 Analytical Way"],
            city: "London",
            postcode: "94016",
            telephone: "555-0100",
            firstname: "Ada",
            lastname: "Lovelace",
        });
    });

    it("keeps a single blank line when no street is given", () => {
        expect(toRestAddress(emptyAddress("US")).street).toEqual([""]);
    });

    it("omits company, region_code and email unless provided", () => {
        const rest = toRestAddress(filled());
        expect(rest).not.toHaveProperty("company");
        expect(rest).not.toHaveProperty("region_code");
        expect(rest).not.toHaveProperty("email");
    });

    it("adds the guest email, region code and save flag from extra", () => {
        const rest = toRestAddress(filled({ company: "ACME" }), {
            email: "ada@shop.test",
            regionCode: "CA",
            saveInAddressBook: false,
        });
        expect(rest.company).toBe("ACME");
        expect(rest.email).toBe("ada@shop.test");
        expect(rest.region_code).toBe("CA");
        expect(rest.save_in_address_book).toBe(0);
    });
});

describe("addressFieldLabel", () => {
    it("names every field missingFields can report", () => {
        const all = missingFields(emptyAddress(), true);
        expect(all.length).toBeGreaterThan(0);
        for (const field of all) {
            expect(addressFieldLabel(field)).not.toBe(field);
        }
    });

    it("maps the two field names that differ from their label key", () => {
        expect(addressFieldLabel("street0")).toBe("Street Address");
        expect(addressFieldLabel("countryId")).toBe("Country");
    });

    it("prefers the translated label the theme passes down", () => {
        expect(addressFieldLabel("street0", { street: "Dirección" })).toBe("Dirección");
        expect(addressFieldLabel("firstname", { firstname: "Nombre" })).toBe("Nombre");
    });

    it("falls back to the field name for something it does not know", () => {
        expect(addressFieldLabel("loyaltyId")).toBe("loyaltyId");
    });
});

function rulesWith(fields: AddressRules["fields"] = {}, extra: Partial<AddressRules> = {}): AddressRules {
    const base = defaultAddressRules();
    return { ...base, ...extra, fields: { ...base.fields, ...fields } };
}

describe("defaultAddressRules", () => {
    it("matches the platform defaults: telephone required, company optional, the rest hidden", () => {
        const { fields, streetLines, optionalZipCountries } = defaultAddressRules();
        expect(fields.telephone).toEqual({ visible: true, required: true, options: [] });
        expect(fields.company).toEqual({ visible: true, required: false, options: [] });
        expect(fields.prefix.visible).toBe(false);
        expect(fields.fax.visible).toBe(false);
        expect(streetLines).toBe(2);
        expect(optionalZipCountries).toEqual([]);
    });
});

describe("normalizeAddressRules", () => {
    it("reads the rules the way the platform may send them", () => {
        const rules = normalizeAddressRules({
            fields: { company: { visible: "0", required: "1", options: [] }, prefix: { visible: "1", required: "0", options: ["Mr", 7] } },
            streetLines: "3",
            optionalZipCountries: ["HK", "IE"],
        });

        expect(rules.fields.company).toEqual({ visible: false, required: false, options: [] });
        expect(rules.fields.prefix).toEqual({ visible: true, required: false, options: ["Mr", "7"] });
        expect(rules.streetLines).toBe(3);
        expect(rules.optionalZipCountries).toEqual(["HK", "IE"]);
    });

    it("keeps the defaults for rules that are not an object", () => {
        expect(normalizeAddressRules("oops")).toEqual(defaultAddressRules());
    });
});

describe("postcodeRequired", () => {
    it("is required unless the country is declared optional", () => {
        const rules = rulesWith({}, { optionalZipCountries: ["IE"] });
        expect(postcodeRequired("US", rules)).toBe(true);
        expect(postcodeRequired("IE", rules)).toBe(false);
    });
});

describe("missingFields with store rules", () => {
    it("does not ask for a postcode where the country declares it optional", () => {
        const rules = rulesWith({}, { optionalZipCountries: ["IE"] });
        const address = filled({ countryId: "IE", postcode: "", region: "", regionId: null });
        expect(missingFields(address, false, rules)).toEqual([]);
        expect(missingFields({ ...address, countryId: "US" }, false, rules)).toEqual(["postcode"]);
    });

    it("does not ask for a telephone the store made optional", () => {
        const rules = rulesWith({ telephone: { visible: true, required: false, options: [] } });
        expect(missingFields(filled({ telephone: "" }), false, rules)).toEqual([]);
    });

    it("does not ask for a telephone the store hides", () => {
        const rules = rulesWith({ telephone: { visible: false, required: false, options: [] } });
        expect(missingFields(filled({ telephone: "" }), false, rules)).toEqual([]);
    });

    it("asks for every visible field the store makes required", () => {
        const rules = rulesWith({
            prefix: { visible: true, required: true, options: ["Mr.", "Mrs."] },
            company: { visible: true, required: true, options: [] },
            vat_id: { visible: true, required: true, options: [] },
        });
        expect(missingFields(filled(), false, rules)).toEqual(["prefix", "company", "vatId"]);
    });

    it("ignores a required flag on a hidden field", () => {
        const rules = rulesWith({ company: { visible: false, required: true, options: [] } });
        expect(missingFields(filled(), false, rules)).toEqual([]);
    });
});

describe("emptyAddress with the configured street lines", () => {
    it("seeds as many blank lines as the store configures", () => {
        expect(emptyAddress("US", 3).street).toEqual(["", "", ""]);
    });

    it("seeds the optional name fields blank", () => {
        const address = emptyAddress("US");
        expect([address.prefix, address.middlename, address.suffix, address.fax, address.vatId]).toEqual(["", "", "", "", ""]);
    });
});

describe("toRestAddress with the optional fields", () => {
    it("carries each filled optional field under its REST name", () => {
        const rest = toRestAddress(
            filled({ prefix: "Dr.", middlename: "Byron", suffix: "Jr.", fax: "555-0199", vatId: "GB123" }),
        );
        expect(rest).toMatchObject({ prefix: "Dr.", middlename: "Byron", suffix: "Jr.", fax: "555-0199", vat_id: "GB123" });
    });

    it("omits the optional fields left blank", () => {
        const rest = toRestAddress(filled());
        for (const key of ["prefix", "middlename", "suffix", "fax", "vat_id"]) {
            expect(rest).not.toHaveProperty(key);
        }
    });
});

describe("custom attributes", () => {
    it("reads Magento's attribute list and a plain map alike", () => {
        expect(normalizeCustomAttributes([{ attribute_code: "barrio", value: "Centro" }])).toEqual({ barrio: "Centro" });
        expect(normalizeCustomAttributes({ barrio: "Centro", comuna: 7 })).toEqual({ barrio: "Centro", comuna: "7" });
    });

    it("drops entries that are not a code with a scalar value", () => {
        expect(
            normalizeCustomAttributes([{ attribute_code: "", value: "x" }, { attribute_code: "a", value: { b: 1 } }, null, "x"]),
        ).toEqual({});
        expect(normalizeCustomAttributes(undefined)).toEqual({});
        expect(normalizeCustomAttributes(7)).toEqual({});
    });

    it("keys the attributes in a stable order and ignores blank values", () => {
        const left = customAttributesKey({ customAttributes: { b: "2", a: "1", empty: " " } });
        const right = customAttributesKey({ customAttributes: { a: "1", b: "2" } });

        expect(left).toEqual([["a", "1"], ["b", "2"]]);
        expect(left).toEqual(right);
    });

    it("sends the filled attributes in the REST envelope", () => {
        const rest = toRestAddress(filled({ customAttributes: { tipo_documento: "RUT", barrio: "Centro", vacio: "" } }));

        expect(rest.custom_attributes).toEqual([
            { attribute_code: "barrio", value: "Centro" },
            { attribute_code: "tipo_documento", value: "RUT" },
        ]);
    });

    it("sends no attribute list when there is nothing to carry", () => {
        expect(toRestAddress(filled())).not.toHaveProperty("custom_attributes");
        expect(toRestAddress(filled({ customAttributes: {} }))).not.toHaveProperty("custom_attributes");
    });
});

describe("address field label defaults", () => {
    it("word the default field labels through the translation layer", () => {
        vi.spyOn(i18n, "$t").mockImplementation((phrase: string, ...args: unknown[]) =>
        args.reduce<string>((text, arg, index) => text.replace(`%${index + 1}`, String(arg)), `[es] ${phrase}`),
    );

        expect(addressFieldLabel("firstname")).toBe("[es] First Name");
        expect(addressFieldLabel("postcode")).toBe("[es] Zip/Postal Code");
        expect(addressFieldLabel("firstname", { firstname: "Nombre" })).toBe("Nombre");
    });
});
