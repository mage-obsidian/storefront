// This file is part of the MageObsidian - Checkout project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { describe, it, expect, beforeEach, vi } from "vitest";
import { mount } from "@vue/test-utils";
import { setActivePinia, createPinia } from "pinia";
import ShippingStep from "./ShippingStep.vue";
import AddressForm from "MageObsidian_Storefront::form/AddressForm";
import { useCheckout } from "MageObsidian_Checkout::js/useCheckout";

const CONFIG = {
    isLoggedIn: false,
    restBaseUrl: "https://shop.test/rest/default/V1/",
    maskedCartId: "mask42",
    currencyFormat: "$%s",
    defaultCountry: "US",
    quote: { items: [], subtotal: "", grandTotal: "" },
};

const DIRECTORY = {
    countries: [{ value: "US", label: "United States" }],
    regions: { US: [{ id: 12, code: "CA", name: "California" }] },
    statesRequired: ["US"],
    displayAllRegions: false,
    defaultCountry: "US",
};

const FLATRATE = { carrier_code: "flatrate", method_code: "flatrate", carrier_title: "Flat Rate", method_title: "Fixed", amount: 5, available: true };

function mockFetch(response: unknown, ok = true, status = 200) {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok, status, json: () => Promise.resolve(response) });
}

const flush = () => new Promise((r) => setTimeout(r));

describe("ShippingStep", () => {
    let pinia;

    beforeEach(() => {
        pinia = createPinia();
        setActivePinia(pinia);
        vi.restoreAllMocks();
        useCheckout().init(CONFIG);
    });

    function render() {
        return mount(ShippingStep, {
            props: { directory: DIRECTORY },
            global: { plugins: [pinia] },
        });
    }

    it("estimates rates and lists them with formatted prices", async () => {
        mockFetch([FLATRATE]);
        const wrapper = render();

        await wrapper.find("button").trigger("click");
        await flush();
        await wrapper.vm.$nextTick();

        expect(wrapper.text()).toContain("Flat Rate");
        expect(wrapper.text()).toContain("$5.00");
        expect(wrapper.find('[role="radiogroup"]').exists()).toBe(true);
    });

    it("gives the continue button the full width of a phone once rates are listed", async () => {
        mockFetch([FLATRATE]);
        const wrapper = render();

        await wrapper.find("button").trigger("click");
        await flush();
        await wrapper.vm.$nextTick();

        const button = wrapper.find(".checkout-cta");
        expect(button.exists()).toBe(true);
        expect(button.classes()).toContain("btn--block");
        expect(button.classes()).toContain("lg:w-fit");
    });

    it("advances to payment after saving the chosen method", async () => {
        mockFetch([FLATRATE]);
        const wrapper = render();
        await wrapper.find("button").trigger("click");
        await flush();
        await wrapper.vm.$nextTick();

        mockFetch({ payment_methods: [{ code: "checkmo", title: "Check" }], totals: { grand_total: 39 } });
        const buttons = wrapper.findAll("button");
        await buttons[buttons.length - 1].trigger("click");
        await flush();

        expect(useCheckout().step).toBe("payment");
        expect(useCheckout().paymentMethods).toEqual([{ code: "checkmo", title: "Check" }]);
    });

    it("shows free for a zero-amount rate", async () => {
        mockFetch([{ ...FLATRATE, carrier_title: "Free Shipping", amount: 0 }]);
        const wrapper = render();
        await wrapper.find("button").trigger("click");
        await flush();
        await wrapper.vm.$nextTick();

        expect(wrapper.text()).toContain("Free");
    });
});

describe("ShippingStep — saved address picker", () => {
    const AUSTIN = {
        id: 20,
        label: "Ada Lovelace, 12 Baker Street, Austin, Texas 78701",
        isDefaultShipping: true,
        firstname: "Ada", lastname: "Lovelace", company: "Analytical Engines",
        street: ["12 Baker Street", "Flat 3"], city: "Austin",
        region: "Texas", regionId: 57, postcode: "78701",
        countryId: "US", telephone: "+1 512 555 0142",
    };
    const MIAMI = {
        ...AUSTIN, id: 21, isDefaultShipping: false,
        label: "Ada Lovelace, 440 Ocean Drive, Miami, Florida 33139",
        street: ["440 Ocean Drive"], city: "Miami", region: "Florida", regionId: 18,
    };

    let pinia;

    beforeEach(() => {
        pinia = createPinia();
        setActivePinia(pinia);
        vi.restoreAllMocks();
    });

    function render(addresses) {
        const checkout = useCheckout();
        checkout.initPublic({ ...CONFIG, layoutMode: "stepped" });
        checkout.applyPrivate({ ...CONFIG, isLoggedIn: true, customerEmail: "ada@shop.test", addresses });

        return mount(ShippingStep, { props: { directory: DIRECTORY }, global: { plugins: [pinia] } });
    }

    function cards(wrapper) {
        return wrapper.findAll('[data-saved-addresses] .field-radio-card');
    }

    function pick(wrapper, index) {
        return cards(wrapper)[index].find("input").trigger("change");
    }

    it("lists every saved address plus a new-address option", () => {
        const options = cards(render([AUSTIN, MIAMI]));

        expect(options).toHaveLength(3);
        expect(options[0].text()).toContain("Austin");
        expect(options[1].text()).toContain("Miami");
        expect(options[2].text()).toContain("new address");
    });

    it("offers the saved addresses as a radio group, not a dropdown", () => {
        const wrapper = render([AUSTIN, MIAMI]);

        expect(wrapper.find("[data-saved-addresses]").attributes("role")).toBe("radiogroup");
        expect(wrapper.find("[data-saved-addresses] select").exists()).toBe(false);
    });

    it("starts on the default shipping address", () => {
        const wrapper = render([MIAMI, AUSTIN]);

        expect(cards(wrapper)[1].find("input").element.checked).toBe(true);
        expect(useCheckout().selectedAddressId).toBe(20);
    });

    it("refills the form when another address is picked", async () => {
        const wrapper = render([AUSTIN, MIAMI]);
        await pick(wrapper, 1);

        expect(useCheckout().shippingAddress.city).toBe("Miami");
    });

    it("empties the form for a new address", async () => {
        const wrapper = render([AUSTIN, MIAMI]);
        await pick(wrapper, 2);

        expect(useCheckout().shippingAddress.city).toBe("");
        expect(useCheckout().selectedAddressId).toBeNull();
    });

    it("folds the address fields away while a saved address is in use", async () => {
        const wrapper = render([AUSTIN, MIAMI]);
        expect(wrapper.find("[data-address-fields]").exists()).toBe(false);

        await pick(wrapper, 2);

        expect(wrapper.find("[data-address-fields]").exists()).toBe(true);
    });

    it("offers to file a new address, but never one already in the book", async () => {
        const wrapper = render([AUSTIN, MIAMI]);
        await pick(wrapper, 2);
        expect(wrapper.find("[data-save-address]").exists()).toBe(true);

        await pick(wrapper, 0);
        expect(wrapper.find("[data-save-address]").exists()).toBe(false);
    });

    it("is absent when there is nothing saved", () => {
        const wrapper = render([]);

        expect(wrapper.find("[data-saved-addresses]").exists()).toBe(false);
    });

    it("keeps the shipping method section on screen and says what is missing", () => {
        const wrapper = render();
        const status = wrapper.find("[data-rates-status]");

        expect(wrapper.find("#shipping-methods-heading").exists()).toBe(true);
        expect(status.attributes("aria-live")).toBe("polite");
        expect(status.text()).toContain("Complete your address");
    });

    it("shows a spinner in the status while the rates are in flight", async () => {
        globalThis.fetch = vi.fn().mockReturnValue(new Promise(() => {}));
        const wrapper = render();

        await wrapper.find("button").trigger("click");
        await flush();
        await wrapper.vm.$nextTick();

        const status = wrapper.find("[data-rates-status]");
        expect(status.find(".btn__spinner").exists()).toBe(true);
        expect(status.text()).toContain("Looking for shipping options");
    });

    it("says so when the address returns no options at all", async () => {
        mockFetch([]);
        const wrapper = render();

        await wrapper.find("button").trigger("click");
        await flush();
        await wrapper.vm.$nextTick();

        expect(wrapper.find("[data-rates-status]").text()).toContain("No shipping options");
        expect(wrapper.find('[role="radiogroup"]').exists()).toBe(false);
    });

    it("announces the option count to assistive tech once they land", async () => {
        mockFetch([FLATRATE]);
        const wrapper = render();

        await wrapper.find("button").trigger("click");
        await flush();
        await wrapper.vm.$nextTick();

        expect(wrapper.find("[data-rates-status] .sr-only").text()).toContain("1 shipping options");
    });

    it("hides the advance button until there is something to advance with", async () => {
        const wrapper = render();
        expect(wrapper.findAll("button")).toHaveLength(1);

        mockFetch([FLATRATE]);
        await wrapper.find("button").trigger("click");
        await flush();
        await wrapper.vm.$nextTick();

        expect(wrapper.findAll("button")).toHaveLength(2);
    });
});

describe("ShippingStep — sending the shopper to a field the checkout is waiting on", () => {
    const AUSTIN = {
        id: 20,
        label: "Ada Lovelace, 12 Baker Street, Austin, Texas 78701",
        isDefaultShipping: true,
        firstname: "Ada", lastname: "Lovelace", company: "",
        street: ["12 Baker Street"], city: "Austin",
        region: "Texas", regionId: 57, postcode: "78701",
        countryId: "US", telephone: "+1 512 555 0142",
    };

    let pinia;

    beforeEach(() => {
        pinia = createPinia();
        setActivePinia(pinia);
        vi.restoreAllMocks();
    });

    function render(addresses = []) {
        const checkout = useCheckout();
        checkout.initPublic({ ...CONFIG, layoutMode: "onepage" });
        checkout.applyPrivate({ ...CONFIG, isLoggedIn: addresses.length > 0, customerEmail: "", addresses });
        const wrapper = mount(ShippingStep, {
            props: { directory: DIRECTORY, hideAdvance: true },
            global: { plugins: [pinia] },
        });

        return { wrapper, checkout, form: () => wrapper.find("[data-address-form-stub]") };
    }

    it("marks the field and hands the focus to the address form", async () => {
        const { wrapper, form } = render();

        wrapper.vm.focusMissingField("firstname");
        await wrapper.vm.$nextTick();

        expect(form().attributes("data-invalid-fields")).toBe("firstname");
        expect(wrapper.findComponent({ ref: "addressForm" }).vm.focused).toContain("firstname");
    });

    it("drops the mark by itself once the field stops being missing", async () => {
        const { wrapper, checkout, form } = render();

        wrapper.vm.focusMissingField("firstname");
        await wrapper.vm.$nextTick();
        expect(form().attributes("data-invalid-fields")).toBe("firstname");

        checkout.shippingAddress.firstname = "Grace";
        await wrapper.vm.$nextTick();

        expect(form().attributes("data-invalid-fields")).toBe("");
    });

    it("stays put when a saved address is in charge and there is no form to focus", async () => {
        const { wrapper } = render([AUSTIN]);
        expect(wrapper.find("[data-address-form-stub]").exists()).toBe(false);

        expect(() => wrapper.vm.focusMissingField("firstname")).not.toThrow();
    });

    it("hands the store's address rules to the address form", () => {
        const pinia2 = createPinia();
        setActivePinia(pinia2);
        useCheckout().init({ ...CONFIG, addressFields: { optionalZipCountries: ["IE"], streetLines: 3 } });

        const wrapper = mount(ShippingStep, { props: { directory: DIRECTORY }, global: { plugins: [pinia2] } });
        const rules = wrapper.findComponent(AddressForm).props("rules");

        expect(rules.optionalZipCountries).toEqual(["IE"]);
        expect(rules.streetLines).toBe(3);
    });
});

describe("ShippingStep — tax display", () => {
    let pinia;

    beforeEach(() => {
        pinia = createPinia();
        setActivePinia(pinia);
        vi.restoreAllMocks();
    });

    function render() {
        return mount(ShippingStep, {
            props: { directory: DIRECTORY },
            global: { plugins: [pinia] },
        });
    }

    const TAXED_RATE = { ...FLATRATE, price_excl_tax: 5, price_incl_tax: 5.4 };

    async function listRates(taxDisplay: Record<string, unknown>) {
        useCheckout().init({ ...CONFIG, taxDisplay });
        mockFetch([TAXED_RATE]);
        const wrapper = render();
        await wrapper.find("button").trigger("click");
        await flush();
        await wrapper.vm.$nextTick();
        return wrapper;
    }

    const amounts = (wrapper: ReturnType<typeof mount>) =>
        wrapper.findAll("[data-rate-price] [data-basis]").map((node) => [node.attributes("data-basis"), node.text()]);

    it("lists the rate without tax by default", async () => {
        expect(amounts(await listRates({}))).toEqual([["excl", "$5.00"]]);
    });

    it("lists the rate with tax when the store includes it", async () => {
        expect(amounts(await listRates({ shipping: "incl" }))).toEqual([["incl", "$5.40"]]);
    });

    it("lists both amounts when the store asks for both", async () => {
        const wrapper = await listRates({ shipping: "both" });

        expect(amounts(wrapper)).toEqual([
            ["excl", "$5.00"],
            ["incl", "$5.40"],
        ]);
        expect(wrapper.get("[data-rate-price]").text()).toContain("Incl. Tax");
    });

    it("still calls a rate of zero free", async () => {
        useCheckout().init({ ...CONFIG, taxDisplay: { shipping: "both" } });
        mockFetch([{ ...FLATRATE, amount: 0, price_excl_tax: 0, price_incl_tax: 0 }]);
        const wrapper = render();
        await wrapper.find("button").trigger("click");
        await flush();
        await wrapper.vm.$nextTick();

        expect(wrapper.get("[data-rate-price]").text()).toBe("Free");
    });
});

describe("ShippingStep — carrier renderers", () => {
    const PICKUP = { carrier_code: "instore", method_code: "pickup", carrier_title: "Pick in Store", method_title: "Pick in Store", amount: 0, available: true };
    const COMPLETE = {
        firstname: "Ada", lastname: "Lovelace", company: "", street: ["1 Rue", ""],
        city: "Paris", region: "", regionId: null, postcode: "75001", countryId: "FR",
        telephone: "0102030405",
    };
    let pinia;

    beforeEach(() => {
        pinia = createPinia();
        setActivePinia(pinia);
        vi.restoreAllMocks();
    });

    async function renderWithRenderer(rates: unknown[]) {
        const checkout = useCheckout();
        checkout.init({
            ...CONFIG,
            quote: { items: [{ id: 1, name: "Bag", sku: "24-MB01" }], subtotal: "", grandTotal: "" },
            shippingRenderers: { instore: { component: "https://shop.test/finder.js", config: {} } },
        });
        Object.assign(checkout.shippingAddress, COMPLETE);
        mockFetch(rates);
        await checkout.estimateShipping();
        const wrapper = mount(ShippingStep, {
            props: { directory: DIRECTORY },
            global: {
                plugins: [pinia],
                stubs: { ShippingCarrierRenderer: { template: "<div data-carrier-stub><slot /></div>", props: ["code"] } },
            },
        });
        return { wrapper, checkout };
    }

    it("keeps a renderer-owned carrier out of the plain method list", async () => {
        const { wrapper } = await renderWithRenderer([PICKUP, FLATRATE]);

        const radios = wrapper.findAll('input[name="shipping-method"]');
        expect(radios).toHaveLength(1);
        expect(radios[0].element.value).toBe("flatrate_flatrate");
    });

    it("draws the carrier renderer when the rates include that carrier", async () => {
        const { wrapper } = await renderWithRenderer([PICKUP, FLATRATE]);

        expect(wrapper.find("[data-carrier-stub]").exists()).toBe(true);
    });

    it("draws no carrier renderer when the rates leave that carrier out", async () => {
        const { wrapper } = await renderWithRenderer([FLATRATE]);

        expect(wrapper.find("[data-carrier-stub]").exists()).toBe(false);
    });

    it("hides the plain methods while the carrier owns the selection", async () => {
        const { wrapper, checkout } = await renderWithRenderer([PICKUP, FLATRATE]);

        checkout.selectMethod(PICKUP);
        await wrapper.vm.$nextTick();

        expect(wrapper.find('[role="radiogroup"]').exists()).toBe(false);
    });

    it("blocks the continue button until the carrier names its destination", async () => {
        const { wrapper, checkout } = await renderWithRenderer([PICKUP, FLATRATE]);
        checkout.selectMethod(PICKUP);
        await wrapper.vm.$nextTick();

        expect(wrapper.find(".checkout-cta").attributes("disabled")).toBeDefined();
    });
});

describe("ShippingStep — in-store pickup without a personal address", () => {
    const PICKUP = { carrier_code: "instore", method_code: "pickup", carrier_title: "Pick in Store", method_title: "Pick in Store", amount: 0, available: true };
    const STORE_ADDRESS = {
        prefix: "", firstname: "Austin Studio", middlename: "", lastname: "Store", suffix: "", company: "",
        street: ["144 Obsidian Row", ""], city: "Austin", region: "Texas", regionId: 57, postcode: "78701",
        countryId: "US", telephone: "5125550143", fax: "", vatId: "",
    };
    const DESTINATION = { carrierCode: "instore", address: STORE_ADDRESS, extensionAttributes: { pickup_location_code: "austin" } };
    const CARRIER_STUB = {
        props: ["code", "methods", "selected", "config", "address", "skus"],
        emits: ["select", "deselect", "destination", "failed"],
        template: "<div data-carrier-stub />",
    };
    let pinia;

    beforeEach(() => {
        pinia = createPinia();
        setActivePinia(pinia);
        vi.restoreAllMocks();
    });

    function renderPickup(options: { hideAdvance?: boolean } = {}) {
        const checkout = useCheckout();
        checkout.init({
            ...CONFIG,
            quote: { items: [{ id: 11, name: "Bag", sku: "24-MB01" }, { id: 12, name: "Tee", sku: "24-WB03" }], subtotal: "", grandTotal: "" },
            shippingRenderers: { instore: { component: "https://shop.test/finder.js", config: { radius: 200 } } },
        });
        const wrapper = mount(ShippingStep, {
            props: { directory: DIRECTORY, ...options },
            global: { plugins: [pinia], stubs: { ShippingCarrierRenderer: CARRIER_STUB } },
        });
        return { wrapper, checkout, carrier: () => wrapper.findComponent(CARRIER_STUB) };
    }

    it("offers pickup before any address was typed or any rate was estimated", () => {
        const { wrapper, carrier } = renderPickup();

        expect(wrapper.find("[data-carrier-stub]").exists()).toBe(true);
        expect(carrier().props("methods")).toEqual([expect.objectContaining({ carrier_code: "instore", method_code: "pickup" })]);
        expect(carrier().props("selected")).toBe(false);
    });

    it("hands the renderer a key for this cart next to its own settings", () => {
        const { carrier } = renderPickup();

        expect(carrier().props("config")).toEqual({ radius: 200, cartKey: "11,12" });
        expect(carrier().props("skus")).toEqual(["24-MB01", "24-WB03"]);
    });

    it("stops offering pickup once the rates leave it out", async () => {
        const { wrapper, checkout } = renderPickup();
        mockFetch([FLATRATE]);
        Object.assign(checkout.shippingAddress, { firstname: "Ada", lastname: "Lovelace", street: ["1 Rue", ""], city: "Paris", postcode: "75001", countryId: "FR", telephone: "0102030405" });

        await checkout.estimateShipping();
        await wrapper.vm.$nextTick();

        expect(wrapper.find("[data-carrier-stub]").exists()).toBe(false);
    });

    it("keeps offering pickup while the rates are on their way", async () => {
        const { wrapper, checkout } = renderPickup();
        let release: (value: unknown) => void = () => undefined;
        globalThis.fetch = vi.fn().mockReturnValue(new Promise((resolve) => { release = resolve; }));
        Object.assign(checkout.shippingAddress, { firstname: "Ada", lastname: "Lovelace", street: ["1 Rue", ""], city: "Paris", postcode: "75001", countryId: "FR", telephone: "0102030405" });

        const estimating = checkout.estimateShipping();
        await wrapper.vm.$nextTick();
        expect(wrapper.find("[data-carrier-stub]").exists()).toBe(true);

        release({ ok: true, status: 200, json: () => Promise.resolve([FLATRATE]) });
        await estimating;
    });

    it("folds the address away and marks the carrier selected once pickup is chosen", async () => {
        const { wrapper, carrier } = renderPickup();

        carrier().vm.$emit("select", PICKUP);
        await wrapper.vm.$nextTick();

        expect(carrier().props("selected")).toBe(true);
        expect(wrapper.find("[data-shipping-address]").exists()).toBe(false);
        expect(wrapper.text()).not.toContain("Complete your address");
    });

    it("keeps billing apart from shipping while pickup is chosen", async () => {
        const { wrapper, checkout, carrier } = renderPickup();
        expect(checkout.sameAsShipping).toBe(true);

        carrier().vm.$emit("select", PICKUP);
        await wrapper.vm.$nextTick();
        expect(checkout.sameAsShipping).toBe(false);

        carrier().vm.$emit("deselect");
        await wrapper.vm.$nextTick();
        expect(checkout.sameAsShipping).toBe(true);
        expect(wrapper.find("[data-shipping-address]").exists()).toBe(true);
    });

    it("lets the shopper leave pickup when it is the only carrier", async () => {
        const { wrapper, checkout, carrier } = renderPickup();
        mockFetch([PICKUP]);
        Object.assign(checkout.shippingAddress, { firstname: "Ada", lastname: "Lovelace", street: ["1 Rue", ""], city: "Paris", postcode: "75001", countryId: "FR", telephone: "0102030405" });
        await checkout.estimateShipping();
        carrier().vm.$emit("select", PICKUP);
        carrier().vm.$emit("destination", DESTINATION);
        await wrapper.vm.$nextTick();
        expect(carrier().props("selected")).toBe(true);

        carrier().vm.$emit("deselect");
        await wrapper.vm.$nextTick();

        expect(checkout.selectedMethod).toBeNull();
        expect(checkout.carrierDestination).toBeNull();
        expect(carrier().props("selected")).toBe(false);
        expect(wrapper.find("[data-carrier-stub]").exists()).toBe(true);
        expect(wrapper.find("[data-shipping-address]").exists()).toBe(true);
    });

    it("lets the shopper pick pickup again after leaving it", async () => {
        const { wrapper, carrier } = renderPickup();

        carrier().vm.$emit("select", PICKUP);
        carrier().vm.$emit("deselect");
        carrier().vm.$emit("select", PICKUP);
        await wrapper.vm.$nextTick();

        expect(carrier().props("selected")).toBe(true);
    });

    it("moves to the plain list when another carrier exists", async () => {
        const { wrapper, checkout, carrier } = renderPickup();
        mockFetch([PICKUP, FLATRATE]);
        Object.assign(checkout.shippingAddress, { firstname: "Ada", lastname: "Lovelace", street: ["1 Rue", ""], city: "Paris", postcode: "75001", countryId: "FR", telephone: "0102030405" });
        await checkout.estimateShipping();
        carrier().vm.$emit("select", PICKUP);
        await wrapper.vm.$nextTick();

        carrier().vm.$emit("deselect");
        await wrapper.vm.$nextTick();

        expect(checkout.selectedMethod?.carrier_code).toBe("flatrate");
        expect(wrapper.find('input[name="shipping-method"]').exists()).toBe(true);
    });

    it("continues to payment with the store alone, without validating a personal address", async () => {
        const { wrapper, checkout, carrier } = renderPickup();
        mockFetch({ payment_methods: [], totals: {} });
        carrier().vm.$emit("select", PICKUP);
        carrier().vm.$emit("destination", DESTINATION);
        await wrapper.vm.$nextTick();

        const button = wrapper.find(".checkout-cta");
        expect(button.exists()).toBe(true);
        expect(button.attributes("disabled")).toBeUndefined();
        await button.trigger("click");
        await flush();

        const [, init] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
        const body = JSON.parse(init.body).addressInformation;
        expect(body.shipping_carrier_code).toBe("instore");
        expect(body.shipping_address.extension_attributes).toEqual({ pickup_location_code: "austin" });
        expect(body.shipping_address.city).toBe("Austin");
        expect(checkout.error).toBe("");
    });

    it("holds the continue button back until a store is named", async () => {
        const { wrapper, carrier } = renderPickup();

        carrier().vm.$emit("select", PICKUP);
        await wrapper.vm.$nextTick();

        expect(wrapper.find(".checkout-cta").exists()).toBe(false);
    });

    it("gives the personal address back after leaving pickup", async () => {
        const { wrapper, checkout, carrier } = renderPickup();
        Object.assign(checkout.shippingAddress, { firstname: "Ada", lastname: "Lovelace", street: ["1 Rue", ""], city: "Paris", postcode: "75001", countryId: "FR", telephone: "0102030405" });

        carrier().vm.$emit("select", PICKUP);
        carrier().vm.$emit("destination", DESTINATION);
        await wrapper.vm.$nextTick();
        expect(checkout.shippingAddress.city).toBe("Austin");

        carrier().vm.$emit("deselect");
        await wrapper.vm.$nextTick();
        expect(checkout.shippingAddress.city).toBe("Paris");
    });
});
