// This file is part of the MageObsidian - InventoryInStorePickup project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { emptyAddress } from "MageObsidian_Storefront::js/address";
import type { CarrierDestination } from "MageObsidian_Checkout::js/useCheckout";

export interface PickupLocation {
    pickup_location_code: string;
    name: string;
    street?: string;
    city?: string;
    region?: string;
    region_id?: number;
    postcode?: string;
    country_id?: string;
    phone?: string;
    latitude?: number;
    longitude?: number;
}

export interface PickupSettings {
    restBaseUrl: string;
    scopeCode: string;
    delimiter: string;
    radius: number;
    pageSize: number;
    defaultCountry: string;
}

export interface SearchRequest {
    searchRequest: {
        scopeCode: string;
        pageSize: number;
        extensionAttributes: { productsInfo: Array<{ sku: string }> };
        area?: { radius: number; searchTerm: string };
    };
}

export const PAGE_SIZE = 50;

const ENDPOINT = "inventory/in-store-pickup/pickup-locations/";

export class PickupRequestError extends Error {
    readonly status: number;
    readonly remote: boolean;

    constructor(message: string, status: number, remote: boolean) {
        super(message);
        this.name = "PickupRequestError";
        this.status = status;
        this.remote = remote;
    }
}

interface RestError {
    message?: unknown;
    parameters?: unknown;
}

export function searchTermFor(query: string, country: string, delimiter: string): string {
    const trimmed = query.trim();
    return trimmed === "" ? "" : `${trimmed}${delimiter}${country}`;
}

export function buildSearchRequest(
    settings: PickupSettings,
    query: string,
    country: string,
    skus: string[],
): SearchRequest {
    const term = searchTermFor(query, country || settings.defaultCountry, settings.delimiter);
    const request: SearchRequest = {
        searchRequest: {
            scopeCode: settings.scopeCode,
            pageSize: settings.pageSize > 0 ? settings.pageSize : PAGE_SIZE,
            extensionAttributes: { productsInfo: skus.map((sku) => ({ sku })) },
        },
    };
    if (term !== "") {
        request.searchRequest.area = { radius: settings.radius, searchTerm: term };
    }
    return request;
}

export function searchQueryFor(request: SearchRequest): string {
    const params = new URLSearchParams();
    const { scopeCode, pageSize, area, extensionAttributes } = request.searchRequest;
    params.set("searchRequest[scopeCode]", scopeCode);
    params.set("searchRequest[pageSize]", String(pageSize));
    if (area) {
        params.set("searchRequest[area][radius]", String(area.radius));
        params.set("searchRequest[area][searchTerm]", area.searchTerm);
    }
    extensionAttributes.productsInfo.forEach((product, index) => {
        params.set(`searchRequest[extensionAttributes][productsInfo][${index}][sku]`, product.sku);
    });
    return params.toString();
}

export function interpolateMessage(message: string, parameters: unknown): string {
    if (Array.isArray(parameters)) {
        return message.replace(/%(\d+)/g, (match, position: string) => {
            const value = parameters[Number(position) - 1];
            return value === undefined || value === null ? match : String(value);
        });
    }
    if (parameters !== null && typeof parameters === "object") {
        const named = parameters as Record<string, unknown>;
        return message.replace(/%([A-Za-z_][A-Za-z0-9_]*)/g, (match, key: string) => {
            const value = named[key];
            return value === undefined || value === null ? match : String(value);
        });
    }
    return message;
}

export function errorFor(payload: unknown, status: number): PickupRequestError {
    const error = (payload ?? {}) as RestError;
    if (typeof error.message === "string" && error.message.trim() !== "") {
        return new PickupRequestError(interpolateMessage(error.message, error.parameters), status, true);
    }
    return new PickupRequestError(`Pickup locations request failed (${status})`, status, false);
}

export async function findPickupLocations(
    settings: PickupSettings,
    query: string,
    country: string,
    skus: string[],
    fetcher: typeof fetch = fetch,
): Promise<PickupLocation[]> {
    const search = searchQueryFor(buildSearchRequest(settings, query, country, skus));
    const response = await fetcher(`${settings.restBaseUrl}${ENDPOINT}?${search}`, {
        method: "GET",
        credentials: "same-origin",
        headers: { Accept: "application/json", "X-Requested-With": "XMLHttpRequest" },
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
        throw errorFor(payload, response.status);
    }
    return Array.isArray(payload?.items) ? (payload.items as PickupLocation[]) : [];
}

export function destinationFor(carrierCode: string, location: PickupLocation, streetLines = 2): CarrierDestination {
    const address = emptyAddress(location.country_id ?? "", streetLines);
    address.firstname = location.name;
    address.lastname = "Store";
    address.street[0] = location.street ?? "";
    address.city = location.city ?? "";
    address.region = location.region ?? "";
    address.regionId = location.region_id ?? null;
    address.postcode = location.postcode ?? "";
    address.telephone = location.phone ?? "";
    return {
        carrierCode,
        address,
        extensionAttributes: { pickup_location_code: location.pickup_location_code },
    };
}
