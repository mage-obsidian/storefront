// This file is part of the MageObsidian - InstantPurchase project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { beforeEach, describe, expect, it, vi, afterEach } from "vitest";
import { computed } from "vue";
import { flushPromises, mount } from "@vue/test-utils";
import InstantPurchaseButton from "./InstantPurchaseButton.vue";
import { i18n } from "mage-obsidian/runtime/i18nCore.ts";

const order = vi.hoisted(() => ({ settle: (_value: { ok: boolean; message: string }) => {} }));

vi.mock("MageObsidian_InstantPurchase::js/useInstantPurchase", () => ({
    createInstantPurchase: () => ({
        available: computed(() => true),
        data: computed(() => ({
            available: true,
            paymentToken: { publicHash: "hash-1", summary: "Visa ending 1111" },
            shippingAddress: null,
            billingAddress: null,
            shippingMethod: null,
        })),
        placeOrder: () => new Promise((resolve) => {
            order.settle = resolve;
        }),
    }),
}));

async function placing(labels: Record<string, string> = {}) {
    const wrapper = mount(InstantPurchaseButton, { props: { purchaseUrl: "/buy", labels } });
    await wrapper.find("button").trigger("click");
    await wrapper.findAll("button")[0].trigger("click");
    return wrapper;
}

afterEach(() => vi.restoreAllMocks());

describe("InstantPurchaseButton", () => {
    beforeEach(() => {
        order.settle = () => {};
    });

    it("says it is placing the order while the order is sent", async () => {
        const wrapper = await placing({ paying: "Paying with" });

        expect(wrapper.findAll("button")[0].text()).toBe("Placing order…");
        order.settle({ ok: true, message: "" });
        await flushPromises();
    });

    it("uses the placing label the theme passes", async () => {
        const wrapper = await placing({ paying: "Pagando con", placing: "Realizando el pedido…" });

        expect(wrapper.findAll("button")[0].text()).toBe("Realizando el pedido…");
        order.settle({ ok: true, message: "" });
        await flushPromises();
    });
});

describe("InstantPurchaseButton default label", () => {
    it("words the button through the translation layer when the theme passes none", () => {
        vi.spyOn(i18n, "$t").mockImplementation((phrase: string, ...args: unknown[]) =>
        args.reduce<string>((text, arg, index) => text.replace(`%${index + 1}`, String(arg)), `[es] ${phrase}`),
    );

        const wrapper = mount(InstantPurchaseButton, { props: { purchaseUrl: "/buy" } });

        expect(wrapper.find("button").text()).toBe("[es] Instant Purchase");
    });
});
