// This file is part of the MageObsidian - InventoryInStorePickup project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { describe, it, expect, vi } from "vitest";
import {
    buildSearchRequest,
    destinationFor,
    errorFor,
    findPickupLocations,
    interpolateMessage,
    PAGE_SIZE,
    PickupRequestError,
    searchQueryFor,
    searchTermFor,
    type PickupLocation,
    type PickupSettings,
} from "./pickup-locations.ts";

const SETTINGS: PickupSettings = {
    restBaseUrl: "https://shop.test/rest/default/V1/",
    scopeCode: "base",
    delimiter: ":",
    radius: 200,
    pageSize: 50,
    defaultCountry: "US",
};

const AUSTIN: PickupLocation = {
    pickup_location_code: "austin",
    name: "Austin Studio",
    street: "144 Obsidian Row",
    city: "Austin",
    region: "Texas",
    region_id: 57,
    postcode: "78701",
    country_id: "US",
    phone: "5125550143",
    latitude: 30.27,
    longitude: -97.74,
};

describe("searchTermFor", () => {
    it("joins the query and the country with the delimiter the store uses", () => {
        expect(searchTermFor("78701", "US", ":")).toBe("78701:US");
        expect(searchTermFor("  Houston ", "US", "|")).toBe("Houston|US");
    });

    it("is empty when there is nothing to search for", () => {
        expect(searchTermFor("   ", "US", ":")).toBe("");
    });
});

describe("buildSearchRequest", () => {
    it("asks for the locations that can serve every product in the cart", () => {
        const request = buildSearchRequest(SETTINGS, "78701", "US", ["24-MB01", "24-WB03"]);

        expect(request.searchRequest.scopeCode).toBe("base");
        expect(request.searchRequest.pageSize).toBe(50);
        expect(request.searchRequest.extensionAttributes.productsInfo).toEqual([
            { sku: "24-MB01" },
            { sku: "24-WB03" },
        ]);
        expect(request.searchRequest.area).toEqual({ radius: 200, searchTerm: "78701:US" });
    });

    it("leaves the area out when nothing was typed", () => {
        const request = buildSearchRequest(SETTINGS, "", "US", ["24-MB01"]);

        expect(request.searchRequest.area).toBeUndefined();
    });

    it("falls back to the store's default country", () => {
        expect(buildSearchRequest(SETTINGS, "78701", "", []).searchRequest.area?.searchTerm).toBe("78701:US");
    });

    it("pages by 50 unless the store says otherwise", () => {
        expect(PAGE_SIZE).toBe(50);
        expect(buildSearchRequest({ ...SETTINGS, pageSize: 0 }, "", "US", []).searchRequest.pageSize).toBe(50);
        expect(buildSearchRequest({ ...SETTINGS, pageSize: 25 }, "", "US", []).searchRequest.pageSize).toBe(25);
    });
});

describe("searchQueryFor", () => {
    function parsed(query: string): Record<string, string> {
        return Object.fromEntries(new URLSearchParams(query).entries());
    }

    it("spells every field the way Magento's WebAPI reads a nested searchRequest", () => {
        const query = searchQueryFor(buildSearchRequest(SETTINGS, "78701", "US", ["24-MB01", "24-WB03"]));

        expect(parsed(query)).toEqual({
            "searchRequest[scopeCode]": "base",
            "searchRequest[pageSize]": "50",
            "searchRequest[area][radius]": "200",
            "searchRequest[area][searchTerm]": "78701:US",
            "searchRequest[extensionAttributes][productsInfo][0][sku]": "24-MB01",
            "searchRequest[extensionAttributes][productsInfo][1][sku]": "24-WB03",
        });
    });

    it("leaves the area out when nothing was typed", () => {
        const query = searchQueryFor(buildSearchRequest(SETTINGS, "", "US", ["24-MB01"]));

        expect(query).not.toContain("area");
        expect(parsed(query)["searchRequest[extensionAttributes][productsInfo][0][sku]"]).toBe("24-MB01");
    });

    it("keeps every product when the cart has none", () => {
        expect(searchQueryFor(buildSearchRequest(SETTINGS, "", "US", []))).not.toContain("productsInfo");
    });

    it("percent-encodes values that would break a query string", () => {
        const query = searchQueryFor(buildSearchRequest(SETTINGS, "São Paulo & co", "BR", ["A&B=1 2"]));

        expect(query).not.toContain(" ");
        expect(query).toContain("%26");
        expect(parsed(query)["searchRequest[area][searchTerm]"]).toBe("São Paulo & co:BR");
        expect(parsed(query)["searchRequest[extensionAttributes][productsInfo][0][sku]"]).toBe("A&B=1 2");
    });
});

describe("interpolateMessage", () => {
    it("fills positional parameters", () => {
        expect(interpolateMessage("Scope %1 has no %2.", ["base", "stock"])).toBe("Scope base has no stock.");
    });

    it("fills named parameters", () => {
        expect(interpolateMessage('"%fieldName" is invalid.', { fieldName: "searchTerm" })).toBe(
            '"searchTerm" is invalid.',
        );
    });

    it("leaves a placeholder alone when its value is missing", () => {
        expect(interpolateMessage("Value %1 and %2", ["a"])).toBe("Value a and %2");
        expect(interpolateMessage("Value %name", {})).toBe("Value %name");
        expect(interpolateMessage("Value %1", [null])).toBe("Value %1");
    });

    it("returns the message untouched without parameters", () => {
        expect(interpolateMessage("Plain 100%", undefined)).toBe("Plain 100%");
    });
});

describe("errorFor", () => {
    it("carries Magento's own message", () => {
        const error = errorFor({ message: "Not allowed: %1", parameters: ["x"] }, 400);

        expect(error).toBeInstanceOf(PickupRequestError);
        expect(error.message).toBe("Not allowed: x");
        expect(error.status).toBe(400);
        expect(error.remote).toBe(true);
    });

    it("falls back to the status when the payload says nothing useful", () => {
        for (const payload of [null, {}, { message: "   " }, { message: 12 }]) {
            const error = errorFor(payload, 502);

            expect(error.message).toBe("Pickup locations request failed (502)");
            expect(error.remote).toBe(false);
        }
    });
});

describe("findPickupLocations", () => {
    function fetching(payload: unknown, ok = true, status = ok ? 200 : 500) {
        return vi.fn().mockResolvedValue({ ok, status, json: () => Promise.resolve(payload) });
    }

    it("asks the core endpoint with a GET and returns the items", async () => {
        const fetcher = fetching({ items: [AUSTIN], total_count: 1 });

        const found = await findPickupLocations(SETTINGS, "78701", "US", ["24-MB01"], fetcher);

        expect(found).toEqual([AUSTIN]);
        const [url, init] = fetcher.mock.calls[0];
        const target = new URL(url);
        expect(`${target.origin}${target.pathname}`).toBe(
            "https://shop.test/rest/default/V1/inventory/in-store-pickup/pickup-locations/",
        );
        expect(init.method).toBe("GET");
        expect(init.body).toBeUndefined();
        expect(init.headers["Content-Type"]).toBeUndefined();
        expect(init.headers.Accept).toBe("application/json");
        expect(target.searchParams.get("searchRequest[area][searchTerm]")).toBe("78701:US");
    });

    it("sends the page size, the scope and the products the cart holds", async () => {
        const fetcher = fetching({ items: [] });

        await findPickupLocations(SETTINGS, "78701", "US", ["24-MB01", "24-WB03"], fetcher);

        const params = new URL(fetcher.mock.calls[0][0]).searchParams;
        expect(params.get("searchRequest[pageSize]")).toBe("50");
        expect(params.get("searchRequest[scopeCode]")).toBe("base");
        expect(params.get("searchRequest[area][radius]")).toBe("200");
        expect(params.get("searchRequest[extensionAttributes][productsInfo][0][sku]")).toBe("24-MB01");
        expect(params.get("searchRequest[extensionAttributes][productsInfo][1][sku]")).toBe("24-WB03");
    });

    it("keeps its url free of anything that is not part of the search", async () => {
        const fetcher = fetching({ items: [] });

        await findPickupLocations(SETTINGS, "", "US", [], fetcher);

        const url = new URL(fetcher.mock.calls[0][0]);
        expect([...url.searchParams.keys()].sort()).toEqual([
            "searchRequest[pageSize]",
            "searchRequest[scopeCode]",
        ]);
    });

    it("returns an empty list when the endpoint has nothing", async () => {
        expect(await findPickupLocations(SETTINGS, "00000", "US", [], fetching({ items: [] }))).toEqual([]);
        expect(await findPickupLocations(SETTINGS, "00000", "US", [], fetching({}))).toEqual([]);
    });

    it("throws the message Magento answered with", async () => {
        const failing = fetching({ message: 'The search term "%1" is invalid.', parameters: ["x:US"] }, false, 400);

        const failure = await findPickupLocations(SETTINGS, "x", "US", [], failing).catch((error) => error);

        expect(failure).toBeInstanceOf(PickupRequestError);
        expect(failure.message).toBe('The search term "x:US" is invalid.');
        expect(failure.status).toBe(400);
        expect(failure.remote).toBe(true);
    });

    it("names the status when the answer carries no message", async () => {
        await expect(findPickupLocations(SETTINGS, "78701", "US", [], fetching({}, false, 503))).rejects.toThrow(
            "Pickup locations request failed (503)",
        );
    });

    it("names the status when the answer is not json", async () => {
        const broken = vi.fn().mockResolvedValue({ ok: false, status: 502, json: () => Promise.reject(new Error("html")) });

        await expect(findPickupLocations(SETTINGS, "78701", "US", [], broken)).rejects.toThrow(
            "Pickup locations request failed (502)",
        );
    });
});

describe("destinationFor", () => {
    it("turns a location into the shipping address that carries its code", () => {
        const destination = destinationFor("instore", AUSTIN, 2);

        expect(destination.carrierCode).toBe("instore");
        expect(destination.extensionAttributes).toEqual({ pickup_location_code: "austin" });
        expect(destination.address).toMatchObject({
            firstname: "Austin Studio",
            lastname: "Store",
            street: ["144 Obsidian Row", ""],
            city: "Austin",
            region: "Texas",
            regionId: 57,
            postcode: "78701",
            countryId: "US",
            telephone: "5125550143",
        });
    });
});
