// This file is part of the MageObsidian - Checkout project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import { nextTick } from "vue";
import MiniCart from "./MiniCart.vue";
import { __setSection, __reset } from "MageObsidian_ModernFrontend::js/customer-data";
import { __calls, __reset as __resetCart, __setResult } from "MageObsidian_Storefront::js/useCart";
import events, { __reset as __resetEvents } from "MageObsidian_ModernFrontend::js/events";
import { NOTIFICATION_EVENT, NotificationTone } from "MageObsidian_Storefront::js/notifications";

const LABELS = {
    title: "Your bag",
    empty: "Your bag is empty",
    emptyHint: "Browse the collection.",
    viewBag: "View bag",
    checkout: "Checkout",
    subtotal: "Subtotal",
    remove: "Remove",
    quantity: "Quantity",
    decrease: "Decrease quantity",
    increase: "Increase quantity",
    close: "Close",
    open: "Open bag",
    items: "items in your bag",
    added: "Added to your bag",
    itemsOne: "%1 item in your bag",
    itemsOther: "%1 items in your bag",
};

const PROPS = {
    cartUrl: "/checkout/cart",
    checkoutUrl: "/checkout",
    updateUrl: "/checkout/sidebar/updateItemQty",
    removeUrl: "/checkout/sidebar/removeItem",
    labels: LABELS,
};

const ITEM = {
    item_id: "15",
    product_name: "Chaz Hoodie",
    product_url: "/chaz-hoodie.html",
    product_price: "$52.00",
    qty: 2,
    product_image: { src: "/media/chaz.jpg", alt: "Chaz" },
    options: [{ label: "Size", value: "M" }, { label: "Color", value: "Gray" }],
};

function addTrigger() {
    const trigger = document.createElement("a");
    trigger.setAttribute("data-minicart-trigger", "");
    trigger.setAttribute("href", "/checkout/cart");
    document.body.appendChild(trigger);
    return trigger;
}

beforeEach(() => {
    __reset();
    __resetCart();
});
afterEach(() => {
    document.body.innerHTML = "";
});

const DEV_LINE_PRICE =
    '\n\n    <span class="price-excluding-tax" data-label="Excl.&#x20;Tax">\n' +
    '            <span class="minicart-price">\n' +
    '            <span class="price">$45.00</span>        </span>\n\n        </span>\n\n';

const DEV_SUBTOTAL = '<span class="price">$45.00</span>';

async function openBag(section: Record<string, unknown>) {
    __setSection("cart", section);
    const trigger = addTrigger();
    mount(MiniCart, { props: PROPS, attachTo: document.body });
    trigger.dispatchEvent(new Event("click", { bubbles: true, cancelable: true }));
    await nextTick();
    return {
        line: document.querySelector(".minicart-line-price") as HTMLElement,
        subtotal: document.querySelector("footer .minicart-value") as HTMLElement,
    };
}

describe("MiniCart prices", () => {
    it("keeps the structure of the prices the platform renders", async () => {
        const { line, subtotal } = await openBag({
            summary_count: 1,
            subtotal: DEV_SUBTOTAL,
            items: [{ ...ITEM, qty: 1, product_price: DEV_LINE_PRICE }],
        });

        expect(
            line.querySelector('.price-excluding-tax[data-label="Excl. Tax"] > .minicart-price > .price')
                ?.textContent,
        ).toBe("$45.00");
        expect(subtotal.innerHTML).toBe(DEV_SUBTOTAL);
    });

    it("filters hostile markup in the line price and the subtotal", async () => {
        const { line, subtotal } = await openBag({
            summary_count: 1,
            subtotal: '<span class="price">$45.00</span><img src="x" onerror="alert(1)">',
            items: [
                {
                    ...ITEM,
                    qty: 1,
                    product_price:
                        '<span class="price" style="position:fixed" id="x">$45.00</span>' +
                        "<script>alert(2)</script>",
                },
            ],
        });

        expect(line.innerHTML).toBe('<span class="price">$45.00</span>');
        expect(subtotal.innerHTML).toBe('<span class="price">$45.00</span>');
    });
});

describe("MiniCart", () => {
    it("wires dialog semantics onto the header trigger and opens on click", async () => {
        const trigger = addTrigger();
        mount(MiniCart, { props: PROPS, attachTo: document.body });

        expect(trigger.getAttribute("aria-haspopup")).toBe("dialog");
        expect(trigger.getAttribute("aria-expanded")).toBe("false");

        trigger.dispatchEvent(new Event("click", { bubbles: true, cancelable: true }));
        await nextTick();

        expect(trigger.getAttribute("aria-expanded")).toBe("true");
        expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    });

    it("renders the empty state when the cart section has no items", async () => {
        const trigger = addTrigger();
        mount(MiniCart, { props: PROPS, attachTo: document.body });
        trigger.dispatchEvent(new Event("click", { bubbles: true, cancelable: true }));
        await nextTick();

        expect(document.body.textContent).toContain("Your bag is empty");
    });

    it("renders line items, options and subtotal from the cart section", async () => {
        __setSection("cart", { summary_count: 2, subtotal: "$104.00", items: [ITEM] });
        const trigger = addTrigger();
        mount(MiniCart, { props: PROPS, attachTo: document.body });
        trigger.dispatchEvent(new Event("click", { bubbles: true, cancelable: true }));
        await nextTick();

        const text = document.body.textContent;
        expect(text).toContain("Chaz Hoodie");
        expect(text).toContain("Size:");
        expect(text).toContain("M");
        expect(text).toContain("$104.00");
    });

    it("flattens array option values and strips price markup (bundle/downloadable)", async () => {
        const bundle = {
            ...ITEM,
            item_id: "16",
            product_name: "Sprite Yoga Kit",
            options: [
                { label: "Sprite Stasis Ball", value: ['1 x Sprite Stasis Ball <span class="price">$27.00</span>'] },
                { label: "Downloads", value: ["Episode 1", "Episode 2"] },
            ],
        };
        __setSection("cart", { summary_count: 1, subtotal: "$65.00", items: [bundle] });
        const trigger = addTrigger();
        mount(MiniCart, { props: PROPS, attachTo: document.body });
        trigger.dispatchEvent(new Event("click", { bubbles: true, cancelable: true }));
        await nextTick();

        const text = document.body.textContent;
        expect(text).toContain("1 x Sprite Stasis Ball $27.00");
        expect(text).not.toContain("<span");
        expect(text).not.toContain('["');
        expect(text).toContain("Episode 1, Episode 2");
    });

    it("shows a quantity that arrives as decimal text as a whole number", async () => {
        __setSection("cart", { summary_count: 2, subtotal: "$104.00", items: [{ ...ITEM, qty: "2.0000" }] });
        const trigger = addTrigger();
        const wrapper = mount(MiniCart, { props: PROPS, attachTo: document.body });
        trigger.dispatchEvent(new Event("click", { bubbles: true, cancelable: true }));
        await nextTick();

        expect(wrapper.findAll("input")[0].element.value).toBe("2");
    });

    it("drops a line that is not an object and keeps the others", async () => {
        __setSection("cart", { summary_count: 2, subtotal: "$104.00", items: [null, ITEM, "oops"] });
        const trigger = addTrigger();
        mount(MiniCart, { props: PROPS, attachTo: document.body });
        trigger.dispatchEvent(new Event("click", { bubbles: true, cancelable: true }));
        await nextTick();

        expect(document.body.textContent).toContain("Chaz Hoodie");
        expect(document.querySelectorAll(".minicart-options")).toHaveLength(1);
    });

    it("increments quantity via useCart with the sidebar update URL", async () => {
        __setSection("cart", { summary_count: 2, subtotal: "$104.00", items: [ITEM] });
        const trigger = addTrigger();
        const wrapper = mount(MiniCart, { props: PROPS, attachTo: document.body });
        trigger.dispatchEvent(new Event("click", { bubbles: true, cancelable: true }));
        await nextTick();

        await wrapper.get(`[aria-label="${LABELS.increase}"]`).trigger("click");

        // Coalesced: the request trails the click by the stepper's debounce.
        await vi.waitFor(() =>
            expect(__calls.at(-1)).toEqual({
                type: "updateItemQty",
                itemId: "15",
                qty: 3,
                action: "/checkout/sidebar/updateItemQty",
            }),
        );
    });

    it("sends one request carrying the last value when the stepper is hammered", async () => {
        __setSection("cart", { summary_count: 2, subtotal: "$104.00", items: [ITEM] });
        const trigger = addTrigger();
        const wrapper = mount(MiniCart, { props: PROPS, attachTo: document.body });
        trigger.dispatchEvent(new Event("click", { bubbles: true, cancelable: true }));
        await nextTick();

        const increase = wrapper.get(`[aria-label="${LABELS.increase}"]`);
        for (let click = 0; click < 5; click += 1) {
            await increase.trigger("click");
        }

        await vi.waitFor(() => expect(__calls).toHaveLength(1));
        expect(__calls[0]).toMatchObject({ type: "updateItemQty", itemId: "15", qty: 7 });
        expect(wrapper.findAll("input")[0].element.value).toBe("7");
    });

    it("disables the decrement control at quantity 1", async () => {
        __setSection("cart", { summary_count: 1, subtotal: "$52.00", items: [{ ...ITEM, qty: 1 }] });
        const trigger = addTrigger();
        const wrapper = mount(MiniCart, { props: PROPS, attachTo: document.body });
        trigger.dispatchEvent(new Event("click", { bubbles: true, cancelable: true }));
        await nextTick();

        expect(wrapper.get(`[aria-label="${LABELS.decrease}"]`).attributes("disabled")).toBeDefined();
    });

    it("removes a line via useCart with the sidebar remove URL", async () => {
        __setSection("cart", { summary_count: 2, subtotal: "$104.00", items: [ITEM] });
        const trigger = addTrigger();
        const wrapper = mount(MiniCart, { props: PROPS, attachTo: document.body });
        trigger.dispatchEvent(new Event("click", { bubbles: true, cancelable: true }));
        await nextTick();

        await wrapper.get(`[aria-label="${LABELS.remove} — ${ITEM.product_name}"]`).trigger("click");

        expect(__calls.at(-1)).toEqual({
            type: "removeItem",
            itemId: "15",
            action: "/checkout/sidebar/removeItem",
        });
    });

    it("points the CTAs at the cart and checkout URLs", async () => {
        __setSection("cart", { summary_count: 2, subtotal: "$104.00", items: [ITEM] });
        const trigger = addTrigger();
        const wrapper = mount(MiniCart, { props: PROPS, attachTo: document.body });
        trigger.dispatchEvent(new Event("click", { bubbles: true, cancelable: true }));
        await nextTick();

        const hrefs = wrapper.findAll("a").map((a) => a.attributes("href"));
        expect(hrefs).toContain("/checkout");
        expect(hrefs).toContain("/checkout/cart");
    });

    it("points a guest at sign-in when the cart refuses guest checkout", async () => {
        __setSection("cart", { summary_count: 1, subtotal: "$14.00", items: [ITEM], isGuestCheckoutAllowed: false });
        const trigger = addTrigger();
        const wrapper = mount(MiniCart, {
            props: { ...PROPS, checkoutUrl: "https://shop.test/checkout/", signInUrl: "https://shop.test/customer/account/login/" },
            attachTo: document.body,
        });
        trigger.dispatchEvent(new Event("click", { bubbles: true, cancelable: true }));
        await nextTick();

        const hrefs = wrapper.findAll("a").map((a) => a.attributes("href"));
        expect(hrefs).toContain("https://shop.test/customer/account/login/referer/aHR0cHM6Ly9zaG9wLnRlc3QvY2hlY2tvdXQv/");
        expect(hrefs).not.toContain("https://shop.test/checkout/");
    });

    it("sends a signed-in customer straight to checkout", async () => {
        __setSection("cart", { summary_count: 1, subtotal: "$14.00", items: [ITEM], isGuestCheckoutAllowed: false });
        __setSection("customer", { firstname: "Ana" });
        const trigger = addTrigger();
        const wrapper = mount(MiniCart, {
            props: { ...PROPS, checkoutUrl: "https://shop.test/checkout/", signInUrl: "https://shop.test/customer/account/login/" },
            attachTo: document.body,
        });
        trigger.dispatchEvent(new Event("click", { bubbles: true, cancelable: true }));
        await nextTick();

        expect(wrapper.findAll("a").map((a) => a.attributes("href"))).toContain("https://shop.test/checkout/");
    });

    it("dresses the CTAs from the shared button contract, not a local recipe", async () => {
        __setSection("cart", { summary_count: 2, subtotal: "$104.00", items: [ITEM] });
        const trigger = addTrigger();
        const wrapper = mount(MiniCart, { props: PROPS, attachTo: document.body });
        trigger.dispatchEvent(new Event("click", { bubbles: true, cancelable: true }));
        await nextTick();

        const cta = wrapper.findAll("a").filter((a) => a.attributes("href") === "/checkout")[0];
        const secondary = wrapper.findAll("a").filter((a) => a.attributes("href") === "/checkout/cart")[0];

        expect(cta.classes()).toEqual(expect.arrayContaining(["btn", "btn--solid"]));
        expect(secondary.classes()).toEqual(expect.arrayContaining(["btn", "btn--outline"]));
        expect(cta.classes()).not.toContain("bg-ink");
    });
});

describe("MiniCart optimistic mutations", () => {
    const OTHER = { ...ITEM, item_id: "16", product_name: "Aero Pant", qty: 1 };

    beforeEach(() => {
        __reset();
        __resetCart();
        __resetEvents();
        delete window.__MAGE_OBSIDIAN_UX__;
    });

    async function openBag(items = [ITEM, OTHER], summary = 3) {
        __setSection("cart", { items, summary_count: summary, subtotal: "$104.00" });
        const trigger = addTrigger();
        const wrapper = mount(MiniCart, { props: PROPS, attachTo: document.body });
        await nextTick();
        trigger.click();
        await nextTick();
        return wrapper;
    }

    it("drops the row and the count before the server answers", async () => {
        const wrapper = await openBag();

        await wrapper.findAll(".minicart-remove")[0].trigger("click");
        await nextTick();

        expect(wrapper.findAll("li.minicart-item")).toHaveLength(1);
        expect(wrapper.text()).not.toContain("Chaz Hoodie");
        expect(wrapper.get("h2").text()).toContain("(1)");
        expect(__calls).toEqual([
            { type: "removeItem", itemId: "15", action: PROPS.removeUrl },
        ]);
    });

    it("brings the row back with a warning when the server refuses", async () => {
        const toasts = [];
        events.observe(NOTIFICATION_EVENT, (data) => toasts.push(data));
        __setResult(false, "Item could not be removed");
        const wrapper = await openBag();

        await wrapper.findAll(".minicart-remove")[0].trigger("click");
        await flushPromises();

        expect(wrapper.findAll("li.minicart-item")).toHaveLength(2);
        expect(wrapper.text()).toContain("Chaz Hoodie");
        expect(toasts).toEqual([
            { message: "Item could not be removed", tone: NotificationTone.Warning },
        ]);
    });

    it("waits for the server when the merchant turned optimistic UI off", async () => {
        window.__MAGE_OBSIDIAN_UX__ = { optimistic: false, summaryCountsQty: true };
        const wrapper = await openBag();

        await wrapper.findAll(".minicart-remove")[0].trigger("click");
        await nextTick();

        expect(wrapper.findAll("li.minicart-item")).toHaveLength(2);
        expect(__calls).toHaveLength(1);
    });

    it("moves the quantity and the count by the delta right away", async () => {
        const wrapper = await openBag();

        await wrapper.findAll('[aria-label^="Increase"]')[0].trigger("click");
        await nextTick();

        expect(wrapper.findAll("input")[0].element.value).toBe("3");
        expect(wrapper.get("h2").text()).toContain("(4)");
        await vi.waitFor(() =>
            expect(__calls).toEqual([
                { type: "updateItemQty", itemId: "15", qty: 3, action: PROPS.updateUrl },
            ]),
        );
    });

    it("counts a removed line as one when the badge counts lines", async () => {
        window.__MAGE_OBSIDIAN_UX__ = { optimistic: true, summaryCountsQty: false };
        const wrapper = await openBag();

        await wrapper.findAll(".minicart-remove")[0].trigger("click");
        await nextTick();

        expect(wrapper.get("h2").text()).toContain("(2)");
    });

    it("marks the subtotal as syncing while a mutation is in flight", async () => {
        const wrapper = await openBag();

        wrapper.findAll(".minicart-remove")[0].trigger("click");
        await nextTick();

        expect(wrapper.get("footer .minicart-value").classes()).toContain("is-syncing");

        await flushPromises();
        await nextTick();
        expect(wrapper.get("footer .minicart-value").classes()).not.toContain("is-syncing");
    });

    it("removes with a trash icon rather than an inline svg path", async () => {
        const wrapper = await openBag();

        expect(wrapper.get(".minicart-remove svg").attributes("data-icon")).toBe("trash");
    });
});

describe("MiniCart add-to-cart flow", () => {
    const ADD_BEFORE = "cart_add_before";
    const ADD_AFTER = "cart_add_after";

    beforeEach(() => {
        __reset();
        __resetCart();
        __resetEvents();
        delete window.__MAGE_OBSIDIAN_UX__;
    });

    function mountBag(items = [ITEM], summary = 2) {
        __setSection("cart", { items, summary_count: summary, subtotal: "$104.00" });
        addTrigger();
        return mount(MiniCart, { props: PROPS, attachTo: document.body });
    }

    async function add(result: Record<string, unknown>, grow?: () => void) {
        await events.dispatch(ADD_BEFORE, { operation: "add" });
        grow?.();
        await events.dispatch(ADD_AFTER, { operation: "add", result });
        await nextTick();
    }

    it("opens the bag when an add succeeds", async () => {
        mountBag();
        await nextTick();

        await add({ ok: true });

        expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    });

    it("leaves the bag closed when the add fails", async () => {
        mountBag();
        await nextTick();

        await add({ ok: false, message: "Not enough items for sale" });

        expect(document.querySelector('[role="dialog"]')).toBeNull();
    });

    it("claims the announcement so the caller drops its success toast", async () => {
        mountBag();
        await nextTick();
        const result: Record<string, unknown> = { ok: true };

        await add(result);

        expect(result.announced).toBe(true);
    });

    it("leaves a failed add unclaimed so it still reaches a toast", async () => {
        mountBag();
        await nextTick();
        const result: Record<string, unknown> = { ok: false, message: "Out of stock" };

        await add(result);

        expect(result.announced).toBeUndefined();
    });

    it("marks the line whose quantity grew, and only that one", async () => {
        const other = { ...ITEM, item_id: "16", product_name: "Aero Pant", qty: 1 };
        mountBag([ITEM, other], 3);
        await nextTick();

        await add({ ok: true }, () =>
            __setSection("cart", {
                items: [{ ...ITEM, qty: 3 }, other],
                summary_count: 4,
                subtotal: "$156.00",
            }),
        );

        const rows = document.querySelectorAll("li.minicart-item");
        expect(rows[0].classList.contains("is-added")).toBe(true);
        expect(rows[1].classList.contains("is-added")).toBe(false);
    });

    it("marks a line that was not in the bag before", async () => {
        mountBag([], 0);
        await nextTick();

        await add({ ok: true }, () =>
            __setSection("cart", { items: [ITEM], summary_count: 2, subtotal: "$104.00" }),
        );

        expect(document.querySelector("li.minicart-item")?.classList.contains("is-added")).toBe(true);
    });

    it("clears the mark once the highlight window closes", async () => {
        vi.useFakeTimers();
        try {
            mountBag([], 0);
            await nextTick();

            await add({ ok: true }, () =>
                __setSection("cart", { items: [ITEM], summary_count: 2, subtotal: "$104.00" }),
            );
            expect(document.querySelector("li.minicart-item")?.classList.contains("is-added")).toBe(true);

            vi.advanceTimersByTime(1800);
            await nextTick();

            expect(document.querySelector("li.minicart-item")?.classList.contains("is-added")).toBe(false);
        } finally {
            vi.useRealTimers();
        }
    });

    it("announces the add in a live region that outlives the drawer", async () => {
        mountBag();
        await nextTick();
        const live = document.querySelector("[data-minicart-live]");
        expect(live).not.toBeNull();
        expect(live?.textContent).toBe("");

        await add({ ok: true });
        await nextTick();

        expect(document.querySelector("[data-minicart-live]")?.textContent).toBe("Added to your bag");
    });

    it("says nothing in the live region when the add failed", async () => {
        mountBag();
        await nextTick();

        await add({ ok: false, message: "Out of stock" });
        await nextTick();

        expect(document.querySelector("[data-minicart-live]")?.textContent).toBe("");
    });

    function setQty(qty: number) {
        __setSection("cart", {
            items: [{ ...ITEM, qty }],
            summary_count: qty,
            subtotal: "$52.00",
        });
    }

    it("settles a landing add against the snapshot taken before it, not the newest", async () => {
        mountBag([ITEM], 2);
        await nextTick();

        await events.dispatch(ADD_BEFORE, { operation: "add" });
        setQty(3);
        await events.dispatch(ADD_BEFORE, { operation: "add" });
        await events.dispatch(ADD_AFTER, { operation: "add", result: { ok: true } });
        await nextTick();

        expect(document.querySelector("li.minicart-item")?.classList.contains("is-added")).toBe(true);
    });

    it("keeps no snapshot for an add a before observer cancelled", async () => {
        mountBag([ITEM], 2);
        await nextTick();

        await events.dispatch(ADD_BEFORE, { operation: "add", cancelled: true });
        setQty(3);
        await events.dispatch(ADD_BEFORE, { operation: "add" });
        await events.dispatch(ADD_AFTER, { operation: "add", result: { ok: true } });
        await nextTick();

        expect(document.querySelector("li.minicart-item")?.classList.contains("is-added")).toBe(false);
    });

    it("counts one bag item without saying items", async () => {
        __setSection("cart", { items: [{ ...ITEM, qty: 1 }], summary_count: 1, subtotal: "$52.00" });
        const trigger = addTrigger();
        mount(MiniCart, { props: PROPS, attachTo: document.body });
        await nextTick();
        trigger.click();
        await nextTick();

        const inDrawer = document.querySelector('[role="dialog"] [role="status"]');
        expect(inDrawer?.textContent?.trim()).toBe("1 item in your bag");
    });

    it("leaves the drawer out of it when the bag page is already showing", async () => {
        const bagPage = document.createElement("div");
        bagPage.setAttribute("data-cart-root", "");
        document.body.appendChild(bagPage);
        mountBag();
        await nextTick();
        const result: Record<string, unknown> = { ok: true };

        await add(result, () => setQty(3));

        expect(document.querySelector('[role="dialog"]')).toBeNull();
        expect(result.announced).toBeUndefined();
        expect(document.querySelector("[data-minicart-live]")?.textContent).toBe("");
    });

    it("still opens on a successful add away from the bag page", async () => {
        mountBag();
        await nextTick();
        const result: Record<string, unknown> = { ok: true };

        await add(result);

        expect(document.querySelector('[role="dialog"]')).not.toBeNull();
        expect(result.announced).toBe(true);
    });

    it("stops reacting to adds once unmounted", async () => {
        const wrapper = mountBag();
        await nextTick();
        wrapper.unmount();

        const result: Record<string, unknown> = { ok: true };
        await add(result);

        expect(result.announced).toBeUndefined();
        expect(document.querySelector('[role="dialog"]')).toBeNull();
    });
});

describe("MiniCart settings", () => {
    const ADD_BEFORE = "cart_add_before";
    const ADD_AFTER = "cart_add_after";
    const SETTING_LABELS = { ...LABELS, showing: "%1 of %2", edit: "Edit" };
    const lineOf = (id: number) => ({
        ...ITEM,
        item_id: id,
        product_name: `Product ${id}`,
        configure_url: `/checkout/cart/configure/id/${id}/`,
    });
    const opened = () => document.querySelector('[role="dialog"]');

    async function addWith(props: Record<string, unknown>, items = [lineOf(1)], result: Record<string, unknown> = { ok: true }) {
        __setSection("cart", { items, summary_count: items.length, subtotal: "$10.00" });
        const trigger = addTrigger();
        mount(MiniCart, { props: { ...PROPS, labels: SETTING_LABELS, ...props }, attachTo: document.body });
        await nextTick();
        await events.dispatch(ADD_BEFORE, { operation: "add" });
        await events.dispatch(ADD_AFTER, { operation: "add", result });
        await nextTick();
        return { trigger, result };
    }

    async function openFromTrigger(props: Record<string, unknown>, items: unknown[]) {
        __setSection("cart", { items, summary_count: items.length, subtotal: "$10.00" });
        const trigger = addTrigger();
        mount(MiniCart, { props: { ...PROPS, labels: SETTING_LABELS, ...props }, attachTo: document.body });
        const click = new Event("click", { bubbles: true, cancelable: true });
        trigger.dispatchEvent(click);
        await nextTick();
        return click;
    }

    it("stays shut after an add and leaves the confirmation to the caller when it is switched off", async () => {
        const { result } = await addWith({ enabled: false });

        expect(opened()).toBeNull();
        expect(result.announced).toBeUndefined();
    });

    it("lets the header trigger navigate to the cart page when it is switched off", async () => {
        const click = await openFromTrigger({ enabled: false }, [lineOf(1)]);

        expect(click.defaultPrevented).toBe(false);
        expect(opened()).toBeNull();
    });

    it("lists no more lines than the configured maximum and says how many there are", async () => {
        const items = [1, 2, 3, 4, 5].map(lineOf);
        await openFromTrigger({ maxItems: 3 }, items);

        expect(document.querySelectorAll(".minicart-item")).toHaveLength(3);
        expect(document.body.textContent).toContain("3 of 5");
        expect(document.querySelector("[data-minicart-more]")?.getAttribute("href")).toBe(PROPS.cartUrl);
    });

    it("shows every line and no counter when they fit within the maximum", async () => {
        await openFromTrigger({ maxItems: 3 }, [1, 2, 3].map(lineOf));

        expect(document.querySelectorAll(".minicart-item")).toHaveLength(3);
        expect(document.querySelector("[data-minicart-more]")).toBeNull();
    });

    it("offers to edit the options of a line that has them", async () => {
        const plain = { ...lineOf(2), options: [] };
        await openFromTrigger({}, [lineOf(1), plain]);

        const edits = document.querySelectorAll(".minicart-item a[data-minicart-edit]");
        expect(edits).toHaveLength(1);
        expect(edits[0].getAttribute("href")).toBe("/checkout/cart/configure/id/1/");
    });
});

describe("MiniCart footer contributions", () => {
    async function openWith(footerItems: unknown) {
        __setSection("cart", { items: [ITEM], summary_count: 1, subtotal: "$10.00" });
        const trigger = addTrigger();
        mount(MiniCart, { props: { ...PROPS, footerItems } as never, attachTo: document.body });
        trigger.dispatchEvent(new Event("click", { bubbles: true, cancelable: true }));
        await nextTick();
    }

    const footerItems = () => Array.from(document.querySelectorAll("[data-minicart-footer-item]"));

    it("renders nothing when no module contributes", async () => {
        await openWith(undefined);

        expect(document.querySelector("[data-minicart-footer]")).toBeNull();
    });

    it("lists every contribution inside the footer, plain text without a link", async () => {
        await openWith([
            { id: "shipping", label: "Free shipping over $50" },
            { id: "returns", label: "Free returns", url: "/returns" },
        ]);

        const items = footerItems();
        expect(items.map((item) => item.getAttribute("data-minicart-footer-item"))).toEqual(["shipping", "returns"]);
        expect(items[0].querySelector("a")).toBeNull();
        expect(items[0].textContent?.trim()).toBe("Free shipping over $50");
        expect(items[1].querySelector("a")?.getAttribute("href")).toBe("/returns");
        expect(document.querySelector("footer [data-minicart-footer]")).not.toBeNull();
    });

    it("never turns a script or protocol-relative URL into a link", async () => {
        await openWith([
            { id: "a", label: "A", url: "javascript:alert(1)" },
            { id: "b", label: "B", url: "//evil.test/x" },
            { id: "c", label: "C", url: "https://shop.test/c" },
        ]);

        const links = footerItems().map((item) => item.querySelector("a")?.getAttribute("href") ?? null);
        expect(links).toEqual([null, null, "https://shop.test/c"]);
    });

    it("escapes a label instead of rendering it as markup", async () => {
        await openWith([{ id: "x", label: "<img src=x onerror=alert(1)>" }]);

        expect(document.querySelector("[data-minicart-footer] img")).toBeNull();
        expect(footerItems()[0].textContent).toContain("<img src=x");
    });

    it("drops entries without a label and keeps the rest", async () => {
        await openWith([{ id: "blank", label: "  " }, { id: "none" }, null, { id: "ok", label: "Kept" }]);

        expect(footerItems().map((item) => item.getAttribute("data-minicart-footer-item"))).toEqual(["ok"]);
    });

    it("ignores a payload that is not a list", async () => {
        await openWith({ label: "nope" });

        expect(document.querySelector("[data-minicart-footer]")).toBeNull();
    });
});
