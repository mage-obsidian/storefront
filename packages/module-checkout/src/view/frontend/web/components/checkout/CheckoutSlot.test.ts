// This file is part of the MageObsidian - Checkout project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { describe, it, expect, beforeEach, vi } from "vitest";
import { defineComponent, h } from "vue";
import { mount } from "@vue/test-utils";
import CheckoutSlot from "./CheckoutSlot.vue";
import { CHECKOUT_SLOT_REVIEW, registerCheckoutSlot, resetCheckoutSlots } from "../../js/checkout-slots.ts";

const Healthy = defineComponent({ render: () => h("p", { "data-healthy": "" }, "healthy") });
const Other = defineComponent({ render: () => h("p", { "data-other": "" }, "other") });
const Broken = defineComponent({
    setup() {
        throw new Error("this slot cannot mount");
    },
    render: () => h("p"),
});
const Late = defineComponent({
    render: () => h("p", { "data-late": "" }, "late"),
});

describe("CheckoutSlot", () => {
    beforeEach(() => {
        resetCheckoutSlots();
        vi.restoreAllMocks();
        vi.spyOn(console, "warn").mockImplementation(() => undefined);
    });

    it("renders what was registered for its name", () => {
        registerCheckoutSlot(CHECKOUT_SLOT_REVIEW, Healthy);
        const wrapper = mount(CheckoutSlot, { props: { name: CHECKOUT_SLOT_REVIEW } });

        expect(wrapper.attributes("data-checkout-slot")).toBe(CHECKOUT_SLOT_REVIEW);
        expect(wrapper.find("[data-healthy]").exists()).toBe(true);
    });

    it("renders nothing for a slot nobody registered for", () => {
        const wrapper = mount(CheckoutSlot, { props: { name: "checkout.slot.unused" } });

        expect(wrapper.text()).toBe("");
    });

    it("keeps the slots apart", () => {
        registerCheckoutSlot(CHECKOUT_SLOT_REVIEW, Healthy);
        registerCheckoutSlot("checkout.slot.other", Other);
        const wrapper = mount(CheckoutSlot, { props: { name: CHECKOUT_SLOT_REVIEW } });

        expect(wrapper.find("[data-other]").exists()).toBe(false);
    });

    it("isolates a failing extension from the ones beside it", () => {
        registerCheckoutSlot(CHECKOUT_SLOT_REVIEW, Broken);
        registerCheckoutSlot(CHECKOUT_SLOT_REVIEW, Healthy);
        const wrapper = mount(CheckoutSlot, { props: { name: CHECKOUT_SLOT_REVIEW } });

        expect(wrapper.find("[data-healthy]").exists()).toBe(true);
    });

    it("reports the failure to its owner instead of throwing", () => {
        registerCheckoutSlot(CHECKOUT_SLOT_REVIEW, Broken);
        const wrapper = mount(CheckoutSlot, { props: { name: CHECKOUT_SLOT_REVIEW } });

        const [name, error] = wrapper.emitted("failed")![0] as [string, Error];
        expect(name).toBe(CHECKOUT_SLOT_REVIEW);
        expect(error.message).toBe("this slot cannot mount");
    });

    it("does not let a failure reach the parent's error handler", () => {
        registerCheckoutSlot(CHECKOUT_SLOT_REVIEW, Broken);
        const parentCaptured = vi.fn(() => false);
        const Parent = defineComponent({
            components: { CheckoutSlot },
            errorCaptured: parentCaptured,
            template: `<CheckoutSlot name="${CHECKOUT_SLOT_REVIEW}" />`,
        });

        mount(Parent);

        expect(parentCaptured).not.toHaveBeenCalled();
    });

    it("isolates a failure in the content the integrator slotted in", () => {
        const wrapper = mount(CheckoutSlot, {
            props: { name: CHECKOUT_SLOT_REVIEW },
            slots: { default: () => h(Broken) },
        });

        expect(wrapper.emitted("failed")).toHaveLength(1);
    });

    it("renders the content slotted in", () => {
        const wrapper = mount(CheckoutSlot, {
            props: { name: CHECKOUT_SLOT_REVIEW },
            slots: { default: () => h(Healthy) },
        });

        expect(wrapper.find("[data-healthy]").exists()).toBe(true);
    });

    it("picks up an extension registered after it mounted, and drops it when unregistered", async () => {
        const wrapper = mount(CheckoutSlot, { props: { name: CHECKOUT_SLOT_REVIEW } });
        expect(wrapper.find("[data-late]").exists()).toBe(false);

        const unregister = registerCheckoutSlot(CHECKOUT_SLOT_REVIEW, Late);
        await wrapper.vm.$nextTick();
        expect(wrapper.find("[data-late]").exists()).toBe(true);

        unregister();
        await wrapper.vm.$nextTick();
        expect(wrapper.find("[data-late]").exists()).toBe(false);
    });
});
