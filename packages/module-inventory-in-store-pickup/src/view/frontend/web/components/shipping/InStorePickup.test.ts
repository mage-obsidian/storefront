// This file is part of the MageObsidian - InventoryInStorePickup project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import InStorePickup from "./InStorePickup.vue";
import { i18n } from "mage-obsidian/runtime/i18nCore.ts";

const PICKUP = { carrier_code: "instore", method_code: "pickup", carrier_title: "Pick in Store" };
const AUSTIN = {
    pickup_location_code: "austin", name: "Austin Studio", street: "144 Obsidian Row", city: "Austin",
    region: "Texas", region_id: 57, postcode: "78701", country_id: "US", phone: "5125550143",
    latitude: 30.27, longitude: -97.74,
};
const HOUSTON = { ...AUSTIN, pickup_location_code: "houston", name: "Houston Depot", city: "Houston", postcode: "77002", latitude: 29.76, longitude: -95.37 };

const CONFIG = {
    restBaseUrl: "https://shop.test/rest/default/V1/",
    scopeCode: "base",
    delimiter: ":",
    radius: 200,
    pageSize: 50,
    defaultCountry: "US",
    labels: { pickup: "Pick up in store", ship: "Ship to my address" },
};

const ADDRESS = { countryId: "US", postcode: "75201" };

function answer(items: unknown[]) {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: () => Promise.resolve({ items }) });
    return globalThis.fetch as ReturnType<typeof vi.fn>;
}

function render(selected: boolean, config: Record<string, unknown> = CONFIG, address: Record<string, unknown> = ADDRESS) {
    return mount(InStorePickup, {
        props: { code: "instore", methods: [PICKUP], selected, config, address: address as never, skus: ["24-MB01"] },
    });
}

function paramsOf(fetcher: ReturnType<typeof vi.fn>, call = 0): URLSearchParams {
    return new URL(fetcher.mock.calls[call][0]).searchParams;
}

describe("InStorePickup", () => {
    beforeEach(() => {
        vi.restoreAllMocks();
        sessionStorage.clear();
    });

    it("offers shipping and pickup, with shipping checked until pickup is selected", () => {
        const wrapper = render(false);

        expect(wrapper.find('[data-delivery-method="ship"] input').element.checked).toBe(true);
        expect(wrapper.find('[data-delivery-method="pickup"] input').element.checked).toBe(false);
        expect(wrapper.find("[data-pickup-search]").exists()).toBe(false);
    });

    it("keeps its own wording when a label is not text", () => {
        const wrapper = mount(InStorePickup, {
            props: {
                code: "instore",
                methods: [PICKUP],
                selected: false,
                config: { ...CONFIG, labels: { pickup: ["x"], ship: "Ship to my address" } },
                address: ADDRESS as never,
                skus: ["24-MB01"],
            },
        });

        expect(wrapper.find('[data-delivery-method="pickup"]').text()).toContain("Pick up in store");
    });

    it("selects the carrier's method when pickup is chosen", async () => {
        const wrapper = render(false);

        await wrapper.find('[data-delivery-method="pickup"] input').setValue(true);

        expect(wrapper.emitted("select")?.[0]).toEqual([PICKUP]);
    });

    it("hands the choice back to the checkout when shipping is chosen again", async () => {
        answer([AUSTIN]);
        const wrapper = render(true);
        await flushPromises();

        await wrapper.find('[data-delivery-method="ship"] input').setValue(true);

        expect(wrapper.emitted("deselect")).toHaveLength(1);
    });

    it("starts the search from the shopper's postal code when pickup is already selected", async () => {
        const fetcher = answer([AUSTIN]);
        const wrapper = render(true);
        await flushPromises();

        const params = paramsOf(fetcher);
        expect(fetcher.mock.calls[0][1].method).toBe("GET");
        expect(params.get("searchRequest[area][searchTerm]")).toBe("75201:US");
        expect(params.get("searchRequest[extensionAttributes][productsInfo][0][sku]")).toBe("24-MB01");
        expect(wrapper.find('[data-pickup-location="austin"]').exists()).toBe(true);
    });

    it("searches for what the shopper typed and lists only what comes back", async () => {
        answer([AUSTIN]);
        const wrapper = render(true);
        await flushPromises();

        const fetcher = answer([HOUSTON]);
        await wrapper.find("[data-pickup-search] input").setValue("77002");
        await wrapper.find("[data-pickup-find]").trigger("click");
        await flushPromises();

        expect(paramsOf(fetcher).get("searchRequest[area][searchTerm]")).toBe("77002:US");
        expect(wrapper.find('[data-pickup-location="houston"]').exists()).toBe(true);
        expect(wrapper.find('[data-pickup-location="austin"]').exists()).toBe(false);
    });

    it("names the pickup location it was given as the destination", async () => {
        answer([AUSTIN, HOUSTON]);
        const wrapper = render(true);
        await flushPromises();

        await wrapper.find('[data-pickup-location="houston"] input').setValue(true);

        const [destination] = wrapper.emitted("destination")![0] as [{ carrierCode: string; extensionAttributes: unknown; address: { postcode: string } }];
        expect(destination.carrierCode).toBe("instore");
        expect(destination.extensionAttributes).toEqual({ pickup_location_code: "houston" });
        expect(destination.address.postcode).toBe("77002");
    });

    it("says so when nothing is found", async () => {
        answer([]);
        const wrapper = render(true);
        await flushPromises();

        expect(wrapper.find("[data-pickup-status]").text()).toContain("No pickup locations");
    });

    it("says so when the search fails", async () => {
        globalThis.fetch = vi.fn().mockResolvedValue({ ok: false, status: 500, json: () => Promise.resolve({}) });
        const wrapper = render(true);
        await flushPromises();

        expect(wrapper.find("[data-pickup-status] [role=alert]").exists()).toBe(true);
        expect(wrapper.find("[data-pickup-location]").exists()).toBe(false);
    });

    it("shows what Magento said when the search is refused", async () => {
        globalThis.fetch = vi.fn().mockResolvedValue({
            ok: false,
            status: 400,
            json: () => Promise.resolve({ message: 'The search term "%1" is invalid.', parameters: ["x:US"] }),
        });
        const wrapper = render(true);
        await flushPromises();

        expect(wrapper.find("[data-pickup-error]").text()).toBe('The search term "x:US" is invalid.');
    });

    it("keeps its own wording when the answer carries no message", async () => {
        globalThis.fetch = vi.fn().mockResolvedValue({ ok: false, status: 500, json: () => Promise.resolve({}) });
        const wrapper = render(true);
        await flushPromises();

        expect(wrapper.find("[data-pickup-error]").exists()).toBe(false);
        expect(wrapper.find("[data-pickup-status]").text()).toContain("We could not load the pickup locations");
    });
});

describe("InStorePickup without a personal address", () => {
    beforeEach(() => {
        vi.restoreAllMocks();
        sessionStorage.clear();
    });

    it("looks for the stores that can serve the cart without an area when no postcode is known", async () => {
        const fetcher = answer([AUSTIN, HOUSTON]);
        const wrapper = render(true, CONFIG, { countryId: "US", postcode: "" });
        await flushPromises();

        const params = paramsOf(fetcher);
        expect(params.has("searchRequest[area][searchTerm]")).toBe(false);
        expect(params.get("searchRequest[pageSize]")).toBe("50");
        expect(params.get("searchRequest[extensionAttributes][productsInfo][0][sku]")).toBe("24-MB01");
        expect(wrapper.findAll("[data-pickup-location]")).toHaveLength(2);
    });

    it("looks for stores even when the address object has no postcode at all", async () => {
        const fetcher = answer([AUSTIN]);
        render(true, CONFIG, { countryId: "US" });
        await flushPromises();

        expect(fetcher).toHaveBeenCalledTimes(1);
        expect(paramsOf(fetcher).has("searchRequest[area][searchTerm]")).toBe(false);
    });

    it("names a store as the destination before any address exists", async () => {
        answer([AUSTIN]);
        const wrapper = render(true, CONFIG, { countryId: "US", postcode: "" });
        await flushPromises();

        await wrapper.find('[data-pickup-location="austin"] input').setValue(true);

        const [destination] = wrapper.emitted("destination")![0] as [{ extensionAttributes: unknown }];
        expect(destination.extensionAttributes).toEqual({ pickup_location_code: "austin" });
    });
});

describe("InStorePickup remembers the store per cart", () => {
    const WITH_CART = { ...CONFIG, cartKey: "11,12" };

    beforeEach(() => {
        vi.restoreAllMocks();
        sessionStorage.clear();
    });

    it("saves the store the shopper chose under a key of this cart", async () => {
        answer([AUSTIN, HOUSTON]);
        const wrapper = render(true, WITH_CART);
        await flushPromises();

        await wrapper.find('[data-pickup-location="houston"] input').setValue(true);

        expect(JSON.parse(sessionStorage.getItem("obsidian:pickup:11,12")!)).toMatchObject({ pickup_location_code: "houston" });
    });

    it("saves nothing when the cart has no key", async () => {
        answer([AUSTIN]);
        const wrapper = render(true);
        await flushPromises();

        await wrapper.find('[data-pickup-location="austin"] input').setValue(true);

        expect(sessionStorage.length).toBe(0);
    });

    it("restores the store, selects pickup and names the destination on arrival", async () => {
        sessionStorage.setItem("obsidian:pickup:11,12", JSON.stringify(HOUSTON));
        answer([AUSTIN]);

        const wrapper = render(false, WITH_CART);
        await flushPromises();

        expect(wrapper.emitted("select")?.[0]).toEqual([PICKUP]);
        const [destination] = wrapper.emitted("destination")![0] as [{ carrierCode: string; extensionAttributes: unknown }];
        expect(destination.carrierCode).toBe("instore");
        expect(destination.extensionAttributes).toEqual({ pickup_location_code: "houston" });
    });

    it("restores the store when the cart key arrives after mount", async () => {
        sessionStorage.setItem("obsidian:pickup:11,12", JSON.stringify(HOUSTON));
        answer([AUSTIN]);

        const wrapper = render(false, { ...CONFIG, cartKey: "" });
        await flushPromises();
        expect(wrapper.emitted("select")).toBeUndefined();

        await wrapper.setProps({ config: WITH_CART });
        await flushPromises();

        expect(wrapper.emitted("select")?.[0]).toEqual([PICKUP]);
        const [destination] = wrapper.emitted("destination")![0] as [{ carrierCode: string; extensionAttributes: unknown }];
        expect(destination.carrierCode).toBe("instore");
        expect(destination.extensionAttributes).toEqual({ pickup_location_code: "houston" });
    });

    it("keeps the restored store checked and listed when the parent marks pickup selected", async () => {
        sessionStorage.setItem("obsidian:pickup:11,12", JSON.stringify(HOUSTON));
        answer([AUSTIN]);
        const wrapper = render(false, WITH_CART);

        await wrapper.setProps({ selected: true });
        await flushPromises();

        expect(wrapper.find('[data-pickup-location="houston"] input').element.checked).toBe(true);
        expect(wrapper.find('[data-pickup-location="austin"] input').element.checked).toBe(false);
    });

    it("lists the restored store even when the next search does not return it", async () => {
        sessionStorage.setItem("obsidian:pickup:11,12", JSON.stringify(HOUSTON));
        answer([AUSTIN]);
        const wrapper = render(true, WITH_CART);
        await flushPromises();

        const codes = wrapper.findAll("[data-pickup-location]").map((card) => card.attributes("data-pickup-location"));
        expect(codes).toEqual(["houston", "austin"]);
    });

    it("does not restore a store another cart chose, and forgets it", async () => {
        sessionStorage.setItem("obsidian:pickup:99", JSON.stringify(HOUSTON));
        answer([AUSTIN]);

        const wrapper = render(false, WITH_CART);
        await flushPromises();

        expect(wrapper.emitted("select")).toBeUndefined();
        expect(wrapper.emitted("destination")).toBeUndefined();
        expect(sessionStorage.getItem("obsidian:pickup:99")).toBeNull();
    });

    it("forgets the store when the shopper goes back to shipping", async () => {
        sessionStorage.setItem("obsidian:pickup:11,12", JSON.stringify(HOUSTON));
        answer([AUSTIN]);
        const wrapper = render(false, WITH_CART);
        await wrapper.setProps({ selected: true });
        await flushPromises();

        await wrapper.find('[data-delivery-method="ship"] input').setValue(true);

        expect(sessionStorage.getItem("obsidian:pickup:11,12")).toBeNull();
        expect(wrapper.emitted("deselect")).toHaveLength(1);
    });

    it("lets go of the checked store when the parent drops the selection", async () => {
        answer([AUSTIN]);
        const wrapper = render(true, WITH_CART);
        await flushPromises();
        await wrapper.find('[data-pickup-location="austin"] input').setValue(true);

        await wrapper.setProps({ selected: false });

        expect(wrapper.find("[data-pickup-search]").exists()).toBe(false);
        await wrapper.setProps({ selected: true });
        await flushPromises();
        expect(wrapper.find('[data-pickup-location="austin"] input').element.checked).toBe(false);
    });

    it("ignores an entry in storage that is not a store", async () => {
        sessionStorage.setItem("obsidian:pickup:11,12", "{broken");
        answer([AUSTIN]);

        const wrapper = render(false, WITH_CART);
        await flushPromises();

        expect(wrapper.emitted("select")).toBeUndefined();
    });
});

describe("InStorePickup map", () => {
    beforeEach(() => {
        vi.restoreAllMocks();
        sessionStorage.clear();
    });

    const pins = (wrapper: ReturnType<typeof render>) => wrapper.findAll("[data-map-pin]");

    it("pins every store that has coordinates", async () => {
        answer([AUSTIN, HOUSTON]);
        const wrapper = render(true);
        await flushPromises();

        expect(wrapper.find("[data-pickup-map]").exists()).toBe(true);
        expect(pins(wrapper).map((pin) => pin.attributes("data-pin-id"))).toEqual(["austin", "houston"]);
        expect(wrapper.find("[data-pickup-map]").attributes("data-map-state")).toBe("pins");
    });

    it("draws no map for stores without coordinates", async () => {
        answer([{ ...AUSTIN, latitude: undefined, longitude: undefined }]);
        const wrapper = render(true);
        await flushPromises();

        expect(wrapper.find("[data-pickup-map]").exists()).toBe(false);
        expect(wrapper.find('[data-pickup-location="austin"]').exists()).toBe(true);
    });

    it("draws no map when nothing was found", async () => {
        answer([]);
        const wrapper = render(true);
        await flushPromises();

        expect(wrapper.find("[data-pickup-map]").exists()).toBe(false);
    });

    it("names the map for assistive technology with the store's own words", async () => {
        answer([AUSTIN]);
        const wrapper = render(true, { ...CONFIG, labels: { ...CONFIG.labels, map: "Mapa de tiendas" } });
        await flushPromises();

        expect(wrapper.find("[data-pickup-map] svg").attributes("aria-label")).toBe("Mapa de tiendas");
    });

    it("writes no inline style anywhere in the picker", async () => {
        answer([AUSTIN, HOUSTON]);
        const wrapper = render(true);
        await flushPromises();
        await wrapper.find('[data-pickup-location="austin"] input').setValue(true);

        expect(wrapper.element.querySelectorAll("[style]")).toHaveLength(0);
    });

    it("chooses the store whose pin was clicked", async () => {
        answer([AUSTIN, HOUSTON]);
        const wrapper = render(true);
        await flushPromises();

        await wrapper.find('[data-map-pin][data-pin-id="houston"]').trigger("click");

        const [destination] = wrapper.emitted("destination")![0] as [{ extensionAttributes: unknown }];
        expect(destination.extensionAttributes).toEqual({ pickup_location_code: "houston" });
        expect(wrapper.find('[data-pickup-location="houston"] input').element.checked).toBe(true);
        expect(wrapper.find('[data-pickup-location="austin"] input').element.checked).toBe(false);
    });

    it("marks the pin of the store whose card was chosen", async () => {
        answer([AUSTIN, HOUSTON]);
        const wrapper = render(true);
        await flushPromises();

        await wrapper.find('[data-pickup-location="austin"] input').setValue(true);

        expect(wrapper.find('[data-pin-id="austin"]').attributes("aria-pressed")).toBe("true");
        expect(wrapper.find('[data-pin-id="houston"]').attributes("aria-pressed")).toBe("false");
        expect(wrapper.find("[data-pickup-map]").attributes("data-map-selected")).toBe("austin");
    });

    it("follows the shopper from card to pin and back", async () => {
        answer([AUSTIN, HOUSTON]);
        const wrapper = render(true);
        await flushPromises();

        await wrapper.find('[data-pickup-location="austin"] input').setValue(true);
        await wrapper.find('[data-map-pin][data-pin-id="houston"]').trigger("click");
        expect(wrapper.find("[data-pickup-map]").attributes("data-map-selected")).toBe("houston");

        await wrapper.find('[data-pickup-location="austin"] input').setValue(true);
        expect(wrapper.find("[data-pickup-map]").attributes("data-map-selected")).toBe("austin");
        expect(wrapper.emitted("destination")).toHaveLength(3);
    });

    it("does not announce the same store twice when its pin is clicked again", async () => {
        answer([AUSTIN, HOUSTON]);
        const wrapper = render(true);
        await flushPromises();

        await wrapper.find('[data-map-pin][data-pin-id="austin"]').trigger("click");
        await wrapper.find('[data-map-pin][data-pin-id="austin"]').trigger("click");

        expect(wrapper.emitted("destination")).toHaveLength(1);
    });

    it("pins the store restored from the cart", async () => {
        sessionStorage.setItem("obsidian:pickup:11,12", JSON.stringify(HOUSTON));
        answer([AUSTIN]);
        const wrapper = render(true, { ...CONFIG, cartKey: "11,12" });
        await flushPromises();

        expect(wrapper.find("[data-pickup-map]").attributes("data-map-selected")).toBe("houston");
    });

    it("redraws the pins for a new search", async () => {
        answer([AUSTIN]);
        const wrapper = render(true);
        await flushPromises();

        answer([HOUSTON]);
        await wrapper.find("[data-pickup-find]").trigger("click");
        await flushPromises();

        expect(pins(wrapper).map((pin) => pin.attributes("data-pin-id"))).toEqual(["houston"]);
    });

    it("takes the map away with the picker when the shopper goes back to shipping", async () => {
        answer([AUSTIN]);
        const wrapper = render(true);
        await flushPromises();

        await wrapper.setProps({ selected: false });

        expect(wrapper.find("[data-pickup-map]").exists()).toBe(false);
    });

    it("lets go of the map when it is unmounted", async () => {
        answer([AUSTIN]);
        const wrapper = render(true);
        await flushPromises();
        const root = wrapper.find("[data-pickup-map]").element;

        wrapper.unmount();

        expect(root.querySelector("svg")).toBeNull();
    });
});

describe("InStorePickup default labels", () => {
    it("words the delivery choices through the translation layer when the theme passes none", () => {
        vi.spyOn(i18n, "$t").mockImplementation((phrase: string, ...args: unknown[]) =>
        args.reduce<string>((text, arg, index) => text.replace(`%${index + 1}`, String(arg)), `[es] ${phrase}`),
    );
        answer([AUSTIN]);

        const wrapper = render(true, { ...CONFIG, labels: {} });

        expect(wrapper.get("[role=radiogroup]").attributes("aria-label")).toBe("[es] Delivery method");
        expect(wrapper.text()).toContain("[es] Ship to my address");
        expect(wrapper.text()).toContain("[es] Pick up in store");
    });
});
