// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { i18n } from 'mage-obsidian/runtime/i18nCore.ts';
import { bool, int, list, map, shape, text } from 'MageObsidian_ModernFrontend::js/payload';

/**
 * Address value type + pure helpers shared by every address island (checkout
 * shipping/billing today, the customer address book later). The foundation owns
 * the shape and the mapping to Magento's REST address envelope so the consumers
 * (the Vue forms, the checkout store) never re-declare it. Pure and Vue-free, so
 * the required-field rules are unit-tested without mounting a component.
 */

export interface RegionData {
    id: number;
    code: string;
    name: string;
}

export interface AddressData {
    prefix: string;
    firstname: string;
    middlename: string;
    lastname: string;
    suffix: string;
    company: string;
    /** Street lines; [0] is required, [1] optional. */
    street: string[];
    city: string;
    /** Free-text region name (mirrors the selected region or a typed one). */
    region: string;
    /** Directory region id when picked from the select; null for free text. */
    regionId: number | null;
    postcode: string;
    countryId: string;
    telephone: string;
    fax: string;
    vatId: string;
    customAttributes?: Record<string, string>;
}

export interface FieldRule {
    visible: boolean;
    required: boolean;
    options: string[];
}

export interface AddressRules {
    fields: Record<string, FieldRule>;
    streetLines: number;
    optionalZipCountries: string[];
}

const hiddenRule = (): FieldRule => ({ visible: false, required: false, options: [] });

const addressRulesConfig = shape({
    fields: map(shape({ visible: bool(false), required: bool(false), options: list(text(null)) })),
    streetLines: int(0),
    optionalZipCountries: list(text(null)),
});

export function defaultAddressRules(): AddressRules {
    return {
        fields: {
            prefix: hiddenRule(),
            middlename: hiddenRule(),
            suffix: hiddenRule(),
            company: { visible: true, required: false, options: [] },
            telephone: { visible: true, required: true, options: [] },
            fax: hiddenRule(),
            vat_id: hiddenRule(),
        },
        streetLines: 2,
        optionalZipCountries: [],
    };
}

export function normalizeAddressRules(raw: unknown): AddressRules {
    const base = defaultAddressRules();
    const source = addressRulesConfig(raw);
    const fields = { ...base.fields };
    for (const [code, rule] of Object.entries(source?.fields ?? {})) {
        fields[code] = {
            visible: rule.visible,
            required: rule.visible && rule.required,
            options: rule.options,
        };
    }
    const lines = source?.streetLines ?? 0;
    return {
        fields,
        streetLines: lines >= 1 ? Math.min(lines, 20) : base.streetLines,
        optionalZipCountries: source?.optionalZipCountries ?? [],
    };
}

export function postcodeRequired(countryId: string, rules: AddressRules): boolean {
    return !rules.optionalZipCountries.includes(countryId);
}

/**
 * Magento's REST address envelope (snake_case), as the quote endpoints expect it.
 * Only the fields the one-page flow sets are typed.
 */
export interface RestAddress {
    country_id: string;
    region: string;
    region_id: number | null;
    region_code?: string;
    street: string[];
    city: string;
    postcode: string;
    telephone: string;
    firstname: string;
    lastname: string;
    prefix?: string;
    middlename?: string;
    suffix?: string;
    fax?: string;
    vat_id?: string;
    company?: string;
    email?: string;
    save_in_address_book?: number;
    customer_address_id?: number;
    custom_attributes?: Array<{ attribute_code: string; value: string }>;
}

export function normalizeCustomAttributes(raw: unknown): Record<string, string> {
    const attributes: Record<string, string> = {};
    const add = (code: unknown, value: unknown): void => {
        if (typeof code !== 'string' || code.trim() === '') {
            return;
        }
        if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
            attributes[code.trim()] = String(value);
        }
    };
    if (Array.isArray(raw)) {
        for (const entry of raw) {
            if (typeof entry === 'object' && entry !== null) {
                const row = entry as Record<string, unknown>;
                add(row.attribute_code ?? row.attributeCode, row.value);
            }
        }
    } else if (typeof raw === 'object' && raw !== null) {
        for (const [code, value] of Object.entries(raw)) {
            add(code, value);
        }
    }

    return attributes;
}

export function customAttributesKey(address: Pick<AddressData, 'customAttributes'>): Array<[string, string]> {
    return Object.entries(normalizeCustomAttributes(address.customAttributes))
        .filter(([, value]) => value.trim() !== '')
        .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
        .map(([code, value]): [string, string] => [code, value.trim()]);
}

/** A blank address, optionally pre-seeded with the store's default country. */
export function emptyAddress(countryId = '', streetLines = 2): AddressData {
    return {
        prefix: '',
        firstname: '',
        middlename: '',
        lastname: '',
        suffix: '',
        company: '',
        street: Array.from({ length: Math.max(streetLines, 1) }, () => ''),
        city: '',
        region: '',
        regionId: null,
        postcode: '',
        countryId,
        telephone: '',
        fax: '',
        vatId: '',
    };
}

function isRequired(rules: AddressRules, code: string): boolean {
    const rule = rules.fields[code];
    return Boolean(rule?.visible && rule.required);
}

/**
 * The names of the required fields missing a value, in form order. `region` is
 * required only when the selected country mandates a state. Used by the form to
 * mark fields and by the store to gate REST submission.
 */
export function missingFields(
    address: AddressData,
    regionRequired: boolean,
    rules: AddressRules = defaultAddressRules(),
): string[] {
    const missing: string[] = [];
    if (!address.firstname.trim()) {
        missing.push('firstname');
    }
    if (!address.lastname.trim()) {
        missing.push('lastname');
    }
    if (!(address.street[0] ?? '').trim()) {
        missing.push('street0');
    }
    if (!address.city.trim()) {
        missing.push('city');
    }
    if (!address.postcode.trim() && postcodeRequired(address.countryId, rules)) {
        missing.push('postcode');
    }
    if (!address.countryId.trim()) {
        missing.push('countryId');
    }
    if (regionRequired && !address.region.trim() && !address.regionId) {
        missing.push('region');
    }
    if (!address.telephone.trim() && isRequired(rules, 'telephone')) {
        missing.push('telephone');
    }
    const optionalFields: Array<[string, string, string]> = [
        ['prefix', 'prefix', address.prefix],
        ['middlename', 'middlename', address.middlename],
        ['suffix', 'suffix', address.suffix],
        ['company', 'company', address.company],
        ['fax', 'fax', address.fax],
        ['vat_id', 'vatId', address.vatId],
    ];
    for (const [code, name, value] of optionalFields) {
        if (isRequired(rules, code) && !(value ?? '').trim()) {
            missing.push(name);
        }
    }
    return missing;
}

export const addressFieldDefaults = (): Record<string, string> => ({
    firstname: i18n.$t('First Name'),
    lastname: i18n.$t('Last Name'),
    prefix: i18n.$t('Prefix'),
    middlename: i18n.$t('Middle name'),
    suffix: i18n.$t('Suffix'),
    company: i18n.$t('Company'),
    fax: i18n.$t('Fax'),
    vatId: i18n.$t('VAT Number'),
    street: i18n.$t('Street Address'),
    city: i18n.$t('City'),
    country: i18n.$t('Country'),
    region: i18n.$t('State/Province'),
    postcode: i18n.$t('Zip/Postal Code'),
    telephone: i18n.$t('Phone Number'),
});

const LABEL_KEY_OF: Record<string, string> = { street0: 'street', countryId: 'country' };

export function addressFieldLabel(field: string, labels: Record<string, string> = {}): string {
    const key = LABEL_KEY_OF[field] ?? field;

    return labels[key] ?? addressFieldDefaults()[key] ?? key;
}

/**
 * Map the form address to Magento's REST envelope, dropping empty street lines
 * and omitting the region id/code when the region is free text. `extra` carries
 * the guest email and the save-in-book flag when the caller needs them.
 */
export function toRestAddress(
    address: AddressData,
    extra: { email?: string; regionCode?: string; saveInAddressBook?: boolean } = {},
): RestAddress {
    const street = address.street.map((line) => line.trim()).filter((line) => line !== '');
    const rest: RestAddress = {
        country_id: address.countryId,
        region: address.region,
        region_id: address.regionId,
        street: street.length > 0 ? street : [''],
        city: address.city,
        postcode: address.postcode,
        telephone: address.telephone,
        firstname: address.firstname,
        lastname: address.lastname,
    };
    if (address.company.trim() !== '') {
        rest.company = address.company;
    }
    const optionalFields: Array<['prefix' | 'middlename' | 'suffix' | 'fax' | 'vat_id', string]> = [
        ['prefix', address.prefix],
        ['middlename', address.middlename],
        ['suffix', address.suffix],
        ['fax', address.fax],
        ['vat_id', address.vatId],
    ];
    for (const [key, value] of optionalFields) {
        if ((value ?? '').trim() !== '') {
            rest[key] = value;
        }
    }
    const customAttributes = customAttributesKey(address);
    if (customAttributes.length > 0) {
        rest.custom_attributes = customAttributes.map(([attribute_code, value]) => ({ attribute_code, value }));
    }
    if (extra.regionCode) {
        rest.region_code = extra.regionCode;
    }
    if (extra.email) {
        rest.email = extra.email;
    }
    if (extra.saveInAddressBook !== undefined) {
        rest.save_in_address_book = extra.saveInAddressBook ? 1 : 0;
    }
    return rest;
}
