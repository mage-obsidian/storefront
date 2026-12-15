// This file is part of the MageObsidian - Checkout project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mount } from "@vue/test-utils";
import { setActivePinia, createPinia } from "pinia";
import Checkout from "./Checkout.vue";
import { nextTick } from "vue";
import { useCheckout } from "../../js/useCheckout.ts";
import { reload, __reset, __setSection, __setStale } from "../../../../../Test/Js/stubs/customerData.ts";

// Live watchEffects on the stub's shared ref make an unmounted component react
// to a later test's __setSection.
const mounted: { unmount: () => void }[] = [];

const settle = async (): Promise<void> => {
    await Promise.resolve();
    await nextTick();
    await nextTick();
};

function track<T extends { unmount: () => void }>(wrapper: T): T {
    mounted.push(wrapper);

    return wrapper;
}

afterEach(() => {
    mounted.splice(0).forEach((wrapper) => wrapper.unmount());
});

const CONFIG = {
    isLoggedIn: false,
    customerEmail: "",
    quote: {
        items: [{ id: 1, name: "Joust Duffle Bag", qty: 2, rowTotal: "$68.00", image: "" }],
        subtotal: "$68.00",
        grandTotal: "$73.00",
    },
};

describe("Checkout.vue", () => {
    let pinia;

    beforeEach(() => {
        pinia = createPinia();
        setActivePinia(pinia);
        __reset();
    });

    function render(config = CONFIG, labels = {}, attached = false) {
        return track(mount(Checkout, {
            props: { config, labels },
            global: { plugins: [pinia] },
            ...(attached ? { attachTo: document.body } : {}),
        }));
    }

    it("renders the four-step rail with the current step marked", () => {
        const wrapper = render();
        const steps = wrapper.findAll("ol li");
        expect(steps).toHaveLength(4);

        const current = wrapper.findAll('[aria-current="step"]');
        expect(current).toHaveLength(1);
        expect(current[0].text()).toContain("Identification");
    });

    it("keeps a finished step marked and reachable after the shopper steps back", async () => {
        const wrapper = render();
        const checkout = useCheckout();
        checkout.goToStep("shipping");
        checkout.goToStep("payment");
        await nextTick();
        checkout.goToStep("shipping");
        await nextTick();

        const items = wrapper.findAll(".step-rail__item");
        expect(items[1].attributes("data-state")).toBe("active");
        expect(items[2].attributes("data-state")).toBe("done");
        expect(items[2].find("button").attributes("disabled")).toBeUndefined();
        expect(items[3].attributes("data-state")).toBe("pending");
    });


    it("makes the step heading a focus target", () => {
        const wrapper = render();

        expect(wrapper.get("#checkout-step-heading").attributes("tabindex")).toBe("-1");
    });

    it("moves focus to the new step's heading and announces it politely", async () => {
        const wrapper = render(CONFIG, { stepShipping: "Shipping" }, true);
        const checkout = useCheckout();
        const announcer = wrapper.get("[data-checkout-step-announcer]");
        expect(announcer.attributes("aria-live")).toBe("polite");
        expect(announcer.text()).toBe("");

        checkout.goToStep("shipping");
        await settle();

        expect(document.activeElement).toBe(wrapper.get("#checkout-step-heading").element);
        expect(announcer.text()).toBe("Step 2 of 4: Shipping");
    });

    it("does not announce or take focus on first paint", () => {
        const before = document.activeElement;
        const wrapper = render();

        expect(wrapper.get("[data-checkout-step-announcer]").text()).toBe("");
        expect(document.activeElement).toBe(before);
    });

    it("renders no error summary while nothing has failed", () => {
        expect(render().find("[data-checkout-error-summary]").exists()).toBe(false);
    });

    it("lists a failed order in an alert summary and focuses it", async () => {
        const wrapper = render(CONFIG, {}, true);
        const checkout = useCheckout();

        checkout.orderError = "The billing address is missing required details.";
        await settle();

        const summary = wrapper.get("[data-checkout-error-summary]");
        expect(summary.attributes("role")).toBe("alert");
        expect(summary.attributes("tabindex")).toBe("-1");
        expect(summary.text()).toContain("The billing address is missing required details.");
        expect(document.activeElement).toBe(summary.element);
    });

    it("lists each message once and links the fields still missing", async () => {
        const wrapper = render();
        const checkout = useCheckout();

        checkout.error = "Request failed";
        checkout.orderError = "Request failed";
        await settle();

        const summary = wrapper.get("[data-checkout-error-summary]");
        expect(summary.findAll("li").filter((li) => li.text() === "Request failed")).toHaveLength(1);
        expect(summary.find('[data-error-field="email"]').exists()).toBe(true);
        expect(summary.find('[data-error-field="firstname"]').exists()).toBe(true);
    });

    it("sends the shopper to the field behind the item they pick", async () => {
        const wrapper = render(CONFIG, {}, true);
        const checkout = useCheckout();
        const email = document.createElement("input");
        email.id = "checkout-email";
        document.body.append(email);

        checkout.orderError = "Something is missing.";
        await settle();
        await wrapper.get('[data-error-field="email"]').trigger("click");

        expect(document.activeElement).toBe(email);
        email.remove();
    });

    it("leaves the coupon error to its own field", async () => {
        const wrapper = render();
        const checkout = useCheckout();

        checkout.couponError = "The coupon code isn't valid.";
        await settle();

        expect(wrapper.find("[data-checkout-error-summary]").exists()).toBe(false);
    });

    it("keeps the total in front of the shopper on a phone, where the summary is below the fold", () => {
        const wrapper = render();
        const bar = wrapper.find("[data-total-bar]");

        expect(bar.exists()).toBe(true);
        expect(bar.classes()).toContain("checkout-total-bar");
        expect(bar.text()).toContain("$73.00");
    });

    it("drops the total bar once the bag is empty", async () => {
        const wrapper = render({ ...CONFIG, quote: { items: [], subtotal: "", grandTotal: "" } });
        await nextTick();

        expect(wrapper.find("[data-total-bar]").exists()).toBe(false);
    });

    it("prefers the recalculated grand total over the primed one", async () => {
        const wrapper = render();
        useCheckout().totalSegments = [{ code: "grand_total", title: "Grand Total", value: 91.5 }];
        await nextTick();

        expect(wrapper.find("[data-total-bar]").text()).toContain("91.50");
    });

    it("pins the order summary beside a long form", () => {
        expect(render().find("aside").classes()).toContain("lg:sticky");
    });

    it("lays the page out in a single bounded column until the summary gets its own", () => {
        const grid = render().find(".grid");

        expect(grid.classes()).toContain("grid-cols-1");
        expect(grid.classes()).toContain("lg:grid-cols-[minmax(0,1fr)_360px]");
    });

    it("docks the summary to the bottom of a phone instead of burying it below the form", () => {
        const wrapper = render();

        expect(wrapper.find("aside").attributes("data-docked")).toBe("");
        expect(wrapper.find("[data-total-bar]").element.closest("aside")).not.toBeNull();
    });

    it("leaves the summary in flow when there is nothing to total", async () => {
        const wrapper = render({ ...CONFIG, quote: { items: [], subtotal: "", grandTotal: "" } });
        await nextTick();

        expect(wrapper.find("aside").attributes("data-docked")).toBeUndefined();
    });

    it("expands the summary from the dock and folds it back", async () => {
        const wrapper = render();
        const bar = wrapper.find("[data-total-bar]");

        expect(bar.attributes("aria-expanded")).toBe("false");
        expect(wrapper.find("aside").attributes("data-open")).toBeUndefined();

        await bar.trigger("click");

        expect(bar.attributes("aria-expanded")).toBe("true");
        expect(wrapper.find("aside").attributes("data-open")).toBe("");

        await bar.trigger("click");

        expect(bar.attributes("aria-expanded")).toBe("false");
        expect(wrapper.find("aside").attributes("data-open")).toBeUndefined();
    });

    it("points the dock at the panel it opens", () => {
        const wrapper = render();

        expect(wrapper.find("[data-total-bar]").attributes("aria-controls")).toBe("checkout-summary-panel");
        expect(wrapper.find("#checkout-summary-panel").exists()).toBe(true);
    });

    it("paints the server-primed order summary without any fetch", () => {
        const wrapper = render();
        expect(wrapper.text()).toContain("Joust Duffle Bag");
        expect(wrapper.text()).toContain("× 2");
        expect(wrapper.text()).toContain("$68.00");
        expect(wrapper.text()).toContain("$73.00");
    });

    it("starts a logged-in customer on the shipping step", () => {
        const wrapper = render({ ...CONFIG, isLoggedIn: true, customerEmail: "ada@shop.test" });
        const current = wrapper.find('[aria-current="step"]');
        expect(current.text()).toContain("Shipping");
    });

    it("names the last step after the order review, not a product review", () => {
        const wrapper = render();
        expect(wrapper.findAll(".step-rail__item")[3].text()).toContain("Order Review");
    });

    it("uses provided i18n labels", () => {
        const wrapper = render(CONFIG, { stepShipping: "Envío", summary: "Resumen" });
        expect(wrapper.text()).toContain("Envío");
        expect(wrapper.text()).toContain("Resumen");
    });

    it("reconciles the cart section from the authoritative quote on mount", () => {
        render();
        expect(reload.calls).toContainEqual([["cart"]]);
    });
});

describe("Checkout.vue — cacheable shell", () => {
    const PUBLIC_ONLY = { layoutMode: "stepped", maxSummaryItems: 10 };
    const PRIVATE_SECTION = {
        isLoggedIn: false,
        customerEmail: "",
        maskedCartId: "mask42",
        currencyFormat: "$%s",
        quote: {
            items: [{ id: 9, name: "Crown Summit Backpack", qty: 1, rowTotal: "$38.00", image: "" }],
            subtotal: "$38.00",
            grandTotal: "$38.00",
        },
        vault: [],
    };

    let pinia;

    beforeEach(() => {
        pinia = createPinia();
        setActivePinia(pinia);
        __reset();
    });

    function render(config) {
        return track(mount(Checkout, { props: { config, labels: {} }, global: { plugins: [pinia] } }));
    }

    it("takes the private half from the obsidian-checkout section", async () => {
        __setSection("obsidian-checkout", PRIVATE_SECTION);
        const wrapper = render(PUBLIC_ONLY);
        await settle();

        expect(useCheckout().ready).toBe(true);
        expect(wrapper.text()).toContain("Crown Summit Backpack");
        expect(wrapper.text()).toContain("$38.00");
    });

    it("stays unready while the section is missing", async () => {
        render(PUBLIC_ONLY);
        await nextTick();

        expect(useCheckout().ready).toBe(false);
    });

    // Measured: this reconcile serialises with the batch hydrate on the session lock.
    it("does not reconcile the cart section when the quote comes from the section", () => {
        __setSection("obsidian-checkout", PRIVATE_SECTION);
        render(PUBLIC_ONLY);

        expect(reload.calls).not.toContainEqual([["cart"]]);
    });

    it("still reconciles the cart section when the page inlined the quote", () => {
        render({ ...PUBLIC_ONLY, ...PRIVATE_SECTION });

        expect(reload.calls).toContainEqual([["cart"]]);
    });

    // The engine's batch hydrate waits for browser idle; the cart cannot.
    it("requests its own section immediately when it is not in the store yet", () => {
        render(PUBLIC_ONLY);

        expect(reload.calls).toContainEqual([["obsidian-checkout"]]);
    });

    it("refetches the section even when it already has one", () => {
        __setSection("obsidian-checkout", PRIVATE_SECTION);
        render(PUBLIC_ONLY);

        expect(reload.calls).toContainEqual([["obsidian-checkout"]]);
    });

    it("acts on nothing until that fetch comes back", () => {
        __setSection("obsidian-checkout", PRIVATE_SECTION);
        render(PUBLIC_ONLY);

        expect(useCheckout().ready).toBe(false);
    });

    it("applies a section that arrives after mount", async () => {
        const wrapper = render(PUBLIC_ONLY);
        await settle();

        __setSection("obsidian-checkout", PRIVATE_SECTION);
        await nextTick();

        expect(useCheckout().ready).toBe(true);
        expect(wrapper.text()).toContain("Crown Summit Backpack");
    });
});

describe("Checkout.vue — configurable and custom options in the summary", () => {
    const WITH_OPTIONS = {
        ...CONFIG,
        quote: {
            items: [
                {
                    id: 7,
                    name: "Chaz Kangeroo Hoodie",
                    qty: 1,
                    rowTotal: "$59.00",
                    image: "",
                    options: [
                        { label: "Color", value: "Black" },
                        { label: "Size", value: "XS" },
                        { label: "Monogram", value: "JMJ" },
                    ],
                },
            ],
            subtotal: "$59.00",
            grandTotal: "$59.00",
        },
    };

    let pinia;

    beforeEach(() => {
        pinia = createPinia();
        setActivePinia(pinia);
        __reset();
    });

    function render(config) {
        return track(mount(Checkout, { props: { config, labels: {} }, global: { plugins: [pinia] } }));
    }

    it("lists each selected option under its line", () => {
        const wrapper = render(WITH_OPTIONS);
        const options = wrapper.findAll("[data-item-options] li");

        expect(options).toHaveLength(3);
        expect(options[0].text()).toBe("Color: Black");
        expect(options[2].text()).toBe("Monogram: JMJ");
    });

    it("draws nothing for a simple product", () => {
        const wrapper = render(CONFIG);

        expect(wrapper.find("[data-item-options]").exists()).toBe(false);
    });
});

// Magento rotates `private_content_version` on POST only; a currency switch is a GET.
describe("Checkout.vue — a section from another currency or store", () => {
    const PUBLIC_ONLY = {
        layoutMode: "stepped",
        maxSummaryItems: 10,
        storeCode: "default",
        currencyCode: "EUR",
    };
    const STALE = {
        isLoggedIn: false,
        customerEmail: "",
        maskedCartId: "mask42",
        currencyFormat: "$%s",
        quote: {
            items: [{ id: 9, name: "Crown Summit Backpack", qty: 1, rowTotal: "$38.00", image: "" }],
            subtotal: "$38.00",
            grandTotal: "$38.00",
        },
        vault: [],
        context: { storeCode: "default", currencyCode: "USD" },
    };
    const FRESH = { ...STALE, context: { storeCode: "default", currencyCode: "EUR" } };

    let pinia;

    beforeEach(() => {
        pinia = createPinia();
        setActivePinia(pinia);
        __reset();
    });

    function render(config) {
        return track(mount(Checkout, { props: { config, labels: {} }, global: { plugins: [pinia] } }));
    }

    it("refetches instead of painting a stale currency", async () => {
        __setSection("obsidian-checkout", STALE);
        render(PUBLIC_ONLY);
        await nextTick();

        expect(reload.calls).toContainEqual([["obsidian-checkout"]]);
        expect(useCheckout().ready).toBe(false);
    });

    it("applies the section once it comes back in the page's currency", async () => {
        __setSection("obsidian-checkout", STALE);
        const wrapper = render(PUBLIC_ONLY);
        await settle();

        __setSection("obsidian-checkout", FRESH);
        await nextTick();

        expect(useCheckout().ready).toBe(true);
        expect(wrapper.text()).toContain("Crown Summit Backpack");
    });

    it("revalidates at most once, so a wrong shell cannot spin", async () => {
        __setSection("obsidian-checkout", STALE);
        render(PUBLIC_ONLY);
        await settle();

        __setSection("obsidian-checkout", { ...STALE, quote: { ...STALE.quote, subtotal: "$39.00" } });
        await nextTick();

        expect(reload.calls.filter((c) => c[0]?.[0] === "obsidian-checkout")).toHaveLength(2);
        expect(useCheckout().ready).toBe(true);
    });

    it("does not revalidate a section without a stamp", async () => {
        __setSection("obsidian-checkout", { ...STALE, context: undefined });
        render(PUBLIC_ONLY);
        await settle();

        expect(reload.calls.filter((c) => c[0]?.[0] === "obsidian-checkout")).toHaveLength(1);
        expect(useCheckout().ready).toBe(true);
    });

    it("catches a store switch as well as a currency switch", async () => {
        __setSection("obsidian-checkout", { ...FRESH, context: { storeCode: "es", currencyCode: "EUR" } });
        render(PUBLIC_ONLY);
        await nextTick();

        expect(reload.calls).toContainEqual([["obsidian-checkout"]]);
        expect(useCheckout().ready).toBe(false);
    });
});

describe("Checkout.vue — all-or-nothing while the private half is missing", () => {
    const PUBLIC_ONLY = { layoutMode: "stepped", maxSummaryItems: 10 };
    let pinia;

    beforeEach(() => {
        pinia = createPinia();
        setActivePinia(pinia);
        __reset();
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    function render(config, search = "") {
        vi.stubGlobal("location", {
            search,
            href: `https://shop.test/checkout/${search}`,
            assign: vi.fn(),
        });
        return track(mount(Checkout, { props: { config, labels: {} }, global: { plugins: [pinia] } }));
    }

    // An unready checkout has itemCount 0, which is indistinguishable from a real
    // empty cart. Telling a shopper their bag is empty when it is not is the worst
    // failure this page has.
    it("never claims the bag is empty before the quote is known", async () => {
        const wrapper = render(PUBLIC_ONLY);
        await nextTick();

        expect(useCheckout().ready).toBe(false);
        expect(wrapper.text()).not.toContain("Your bag is empty.");
    });

    it("falls back to the uncached page when the section never arrives", async () => {
        render(PUBLIC_ONLY);
        await nextTick();

        vi.advanceTimersByTime(10000);

        expect(window.location.assign).toHaveBeenCalledTimes(1);
        expect(window.location.assign.mock.calls[0][0]).toContain("obsidian_shell=0");
    });

    it("does not fall back twice — the bypass page must not bounce", async () => {
        render(PUBLIC_ONLY, "?obsidian_shell=0");
        await nextTick();

        vi.advanceTimersByTime(10000);

        expect(window.location.assign).not.toHaveBeenCalled();
    });

    it("does not fall back once the section has landed", async () => {
        // A cart with items: an empty one legitimately navigates to the bag page,
        // which would muddy what this test is actually about.
        __setSection("obsidian-checkout", {
            isLoggedIn: false, customerEmail: "", maskedCartId: "m", currencyFormat: "$%s",
            quote: {
                items: [{ id: 1, name: "X", qty: 1, rowTotal: "$1.00" }],
                subtotal: "$1.00", grandTotal: "$1.00",
            },
            vault: [],
        });
        render(PUBLIC_ONLY);
        await settle();

        vi.advanceTimersByTime(10000);

        expect(window.location.assign).not.toHaveBeenCalled();
    });
});

describe("Checkout.vue — empty cart on a cached shell", () => {
    const PUBLIC_ONLY = { layoutMode: "stepped", maxSummaryItems: 10, baseUrl: "https://shop.test/" };
    const EMPTY_SECTION = {
        isLoggedIn: false, customerEmail: "", maskedCartId: "m", currencyFormat: "$%s",
        quote: { items: [], subtotal: "$0.00", grandTotal: "$0.00" }, vault: [],
    };

    let pinia;

    beforeEach(() => {
        pinia = createPinia();
        setActivePinia(pinia);
        __reset();
        vi.stubGlobal("location", { search: "", href: "https://shop.test/checkout/", assign: vi.fn() });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    // Magento redirects an empty cart to the bag page from the controller. A
    // cached shell is shared, so that guard cannot run server-side any more —
    // measured: with the shell on, an empty-cart visitor gets 200 instead of 302.
    it("sends an empty cart to the bag page, restoring the native redirect", async () => {
        __setSection("obsidian-checkout", EMPTY_SECTION);
        track(mount(Checkout, { props: { config: PUBLIC_ONLY, labels: {} }, global: { plugins: [pinia] } }));
        await settle();

        expect(window.location.assign).toHaveBeenCalledWith("https://shop.test/checkout/cart/");
    });

    it("does not redirect while the quote is still unknown", async () => {
        track(mount(Checkout, { props: { config: PUBLIC_ONLY, labels: {} }, global: { plugins: [pinia] } }));
        await nextTick();

        expect(window.location.assign).not.toHaveBeenCalled();
    });

    it("does not redirect a cart that has items", async () => {
        __setSection("obsidian-checkout", {
            ...EMPTY_SECTION,
            quote: { items: [{ id: 1, name: "X", qty: 1, rowTotal: "$1.00" }], subtotal: "$1.00", grandTotal: "$1.00" },
        });
        track(mount(Checkout, { props: { config: PUBLIC_ONLY, labels: {} }, global: { plugins: [pinia] } }));
        await nextTick();

        expect(window.location.assign).not.toHaveBeenCalled();
    });
});

// Adding to the cart reloads `cart,messages` only, so the stored checkout section
// keeps the pre-add empty quote while the store has not synced the new version.
// Trusting it sends a shopper who just added an item back to the bag page.
describe("Checkout.vue — an unsynced snapshot cannot decide the cart is empty", () => {
    const PUBLIC_ONLY = { layoutMode: "stepped", maxSummaryItems: 10, baseUrl: "https://shop.test/" };
    const EMPTY_SECTION = {
        isLoggedIn: false, customerEmail: "", maskedCartId: "m", currencyFormat: "$%s",
        quote: { items: [], subtotal: "$0.00", grandTotal: "$0.00" }, vault: [],
    };
    const FILLED_SECTION = {
        ...EMPTY_SECTION,
        quote: {
            items: [{ id: 1, name: "Joust Duffle Bag", qty: 1, rowTotal: "$34.00" }],
            subtotal: "$34.00", grandTotal: "$34.00",
        },
    };

    let pinia;

    beforeEach(() => {
        pinia = createPinia();
        setActivePinia(pinia);
        __reset();
        vi.stubGlobal("location", { search: "", href: "https://shop.test/checkout/", assign: vi.fn() });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    function render() {
        return track(mount(Checkout, {
            props: { config: PUBLIC_ONLY, labels: {} },
            global: { plugins: [pinia] },
        }));
    }

    it("does not redirect on an empty quote the store has not synced", async () => {
        __setStale(true);
        __setSection("obsidian-checkout", EMPTY_SECTION);
        render();
        await nextTick();

        expect(window.location.assign).not.toHaveBeenCalled();
    });

    it("stays unready rather than trusting the unsynced copy", async () => {
        __setStale(true);
        __setSection("obsidian-checkout", EMPTY_SECTION);
        render();
        await nextTick();

        expect(useCheckout().ready).toBe(false);
    });

    // The store's own hydrate already has a full reload in flight, and a partial
    // one would not stamp the version marker anyway — so the snapshot would stay
    // unsynced forever and the page would never become ready.
    it("does not chase the staleness with a second partial reload", async () => {
        __setStale(true);
        __setSection("obsidian-checkout", EMPTY_SECTION);
        render();
        await settle();

        expect(reload.calls.filter((c) => c[0]?.[0] === "obsidian-checkout")).toHaveLength(1);
    });

    it("paints the cart once the synced section arrives", async () => {
        __setStale(true);
        __setSection("obsidian-checkout", EMPTY_SECTION);
        const wrapper = render();
        await nextTick();

        __setStale(false);
        __setSection("obsidian-checkout", FILLED_SECTION);
        await nextTick();

        expect(window.location.assign).not.toHaveBeenCalled();
        expect(useCheckout().ready).toBe(true);
        expect(wrapper.text()).toContain("Joust Duffle Bag");
    });

    it("still redirects once a synced section confirms the cart is empty", async () => {
        __setStale(true);
        __setSection("obsidian-checkout", EMPTY_SECTION);
        render();
        await nextTick();

        __setStale(false);
        __setSection("obsidian-checkout", { ...EMPTY_SECTION });
        await nextTick();

        expect(window.location.assign).toHaveBeenCalledWith("https://shop.test/checkout/cart/");
    });

    it("hydrates cold-start obsidian-checkout immediately when partial reload completes while global store remains stale", async () => {
        __setStale(true);
        reload.impl = async (names?: unknown) => {
            if (Array.isArray(names) && names.includes("obsidian-checkout")) {
                __setSection("obsidian-checkout", FILLED_SECTION);
            }
        };

        const wrapper = render();
        await settle();

        expect(useCheckout().ready).toBe(true);
        expect(wrapper.text()).toContain("Joust Duffle Bag");
        expect(window.location.assign).not.toHaveBeenCalled();
    });

    it("evicts sessionStorage obsidian-checkout and revalidates when another tab invalidates the session", async () => {
        const UPDATED_SECTION = {
            ...FILLED_SECTION,
            isLoggedIn: true,
            customerEmail: "ada@shop.test",
            quote: {
                items: [{ id: 2, name: "Wayfarer Messenger", qty: 1, rowTotal: "$45.00" }],
                subtotal: "$45.00",
                grandTotal: "$45.00",
            },
        };

        sessionStorage.setItem(
            "mage-cache-storage",
            JSON.stringify({ "obsidian-checkout": FILLED_SECTION }),
        );
        __setSection("obsidian-checkout", FILLED_SECTION);

        const wrapper = render();
        await settle();
        expect(useCheckout().ready).toBe(true);
        expect(wrapper.text()).toContain("Joust Duffle Bag");

        reload.impl = async (names?: unknown) => {
            if (Array.isArray(names) && names.includes("obsidian-checkout")) {
                __setSection("obsidian-checkout", UPDATED_SECTION);
            }
        };

        window.dispatchEvent(
            new StorageEvent("storage", {
                key: "mage-cache-storage-session",
                oldValue: "session-a",
                newValue: "session-b",
            }),
        );
        await settle();

        const storedAfterEvent = JSON.parse(sessionStorage.getItem("mage-cache-storage") ?? "{}");
        expect(storedAfterEvent["obsidian-checkout"]).toBeUndefined();
        expect(reload.calls.filter((c) => Array.isArray(c[0]) && c[0].includes("obsidian-checkout"))).toHaveLength(2);
        expect(wrapper.text()).toContain("Wayfarer Messenger");
    });
});

describe("Checkout.vue — tax display in the order summary", () => {
    let pinia;

    const TOTALS = {
        subtotal: 32,
        subtotal_incl_tax: 34.56,
        shipping_amount: 5,
        shipping_incl_tax: 5.4,
        total_segments: [
            { code: "subtotal", title: "Subtotal", value: 34.56 },
            { code: "shipping", title: "Shipping & Handling (Flat Rate - Fixed)", value: 5 },
            {
                code: "tax",
                title: "Tax",
                value: 2.96,
                extension_attributes: {
                    tax_grandtotal_details: [
                        { amount: 2.96, rates: [{ percent: "6", title: "State" }, { percent: "2", title: "County" }] },
                    ],
                },
            },
            { code: "grand_total", title: "Grand Total", value: 39.96 },
        ],
    };

    beforeEach(() => {
        pinia = createPinia();
        setActivePinia(pinia);
        __reset();
    });

    function render(taxDisplay: Record<string, unknown>, rowTotals?: Record<string, string>) {
        const item = { id: 1, name: "Strive Pack", qty: 1, rowTotal: "$32.00", image: "", ...(rowTotals ? { rowTotals } : {}) };
        return track(mount(Checkout, {
            props: { config: { ...CONFIG, taxDisplay, quote: { ...CONFIG.quote, items: [item] } }, labels: {} },
            global: { plugins: [pinia] },
        }));
    }

    const rows = (wrapper: ReturnType<typeof mount>) => wrapper.findAll("[data-total-row]").map((row) => row.attributes("data-total-row"));

    const withTotals = async (taxDisplay: Record<string, unknown>) => {
        const wrapper = render(taxDisplay);
        useCheckout().quoteTotals = TOTALS;
        await nextTick();
        return wrapper;
    };

    it("states the subtotal and the shipping without tax by default", async () => {
        const wrapper = await withTotals({});

        expect(rows(wrapper)).toEqual(["subtotal", "shipping", "tax", "grand_total"]);
        expect(wrapper.get('[data-total-row="subtotal"] dd').text()).toBe("32.00");
        expect(wrapper.get('[data-total-row="shipping"] dd').text()).toBe("5.00");
    });

    it("states them with tax when the store includes it", async () => {
        const wrapper = await withTotals({ subtotal: "incl", shipping: "incl" });

        expect(wrapper.get('[data-total-row="subtotal"] dd').text()).toBe("34.56");
        expect(wrapper.get('[data-total-row="shipping"] dd').text()).toBe("5.40");
    });

    it("states both amounts of the subtotal and the shipping when the store asks for both", async () => {
        const wrapper = await withTotals({ subtotal: "both", shipping: "both" });

        expect(rows(wrapper)).toEqual([
            "subtotal_excl_tax",
            "subtotal_incl_tax",
            "shipping_excl_tax",
            "shipping_incl_tax",
            "tax",
            "grand_total",
        ]);
    });

    it("itemises each tax with the full summary", async () => {
        const wrapper = await withTotals({ fullSummary: true });

        expect(rows(wrapper)).toEqual(["subtotal", "shipping", "tax", "tax_detail", "tax_detail", "grand_total"]);
        expect(wrapper.findAll('[data-total-row="tax_detail"] dt').map((node) => node.text())).toEqual([
            "State (6%)",
            "County (2%)",
        ]);
    });

    it("labels each basis of a line when the store asks for both", () => {
        const wrapper = render({ price: "both" }, { excl: "$32.00", incl: "$34.56" });

        const basis = wrapper.findAll("[data-summary-line-total] [data-basis]").map((node) => [node.attributes("data-basis"), node.text()]);
        expect(basis).toEqual([
            ["excl", "$32.00"],
            ["incl", "$34.56"],
        ]);
        expect(wrapper.get("[data-summary-line-total]").text()).toContain("Incl. Tax");
    });

    it("shows a single amount per line otherwise", () => {
        const wrapper = render({ price: "excl" });

        expect(wrapper.findAll("[data-summary-line-total] [data-basis]")).toHaveLength(1);
        expect(wrapper.get("[data-summary-line-total]").text()).toBe("$32.00");
    });
});
