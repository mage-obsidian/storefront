// This file is part of the MageObsidian - Checkout project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { mount } from "@vue/test-utils";
import { setActivePinia, createPinia } from "pinia";
import Agreements from "./Agreements.vue";
import { useCheckout } from "../../js/useCheckout.ts";
import { i18n } from "mage-obsidian/runtime/i18nCore.ts";

function render(agreements: unknown) {
    const pinia = createPinia();
    setActivePinia(pinia);
    const checkout = useCheckout();
    checkout.init({ agreements });
    const wrapper = mount(Agreements, { global: { plugins: [pinia] } });
    return { wrapper, checkout };
}

afterEach(() => vi.restoreAllMocks());

describe("Agreements.vue", () => {
    beforeEach(() => {
        setActivePinia(createPinia());
        (window as unknown as { happyDOM: { setURL: (url: string) => void } }).happyDOM.setURL(
            "https://shop.test/checkout/",
        );
    });

    it("shows formatted terms with their headings, lists and links", () => {
        const content =
            '<h2>Terms</h2><ul><li>Returns within 30 days</li></ul><p>See the <a href="/privacy">privacy policy</a>.</p>';
        const { wrapper } = render({
            enabled: true,
            items: [{ agreementId: 3, mode: 1, content, checkboxText: "I agree" }],
        });

        expect(wrapper.get(".overflow-y-auto").element.innerHTML).toBe(content);
    });

    it("filters hostile markup in the terms and in both kinds of agreement text", () => {
        const { wrapper } = render({
            enabled: true,
            items: [
                {
                    agreementId: 4,
                    mode: 1,
                    content:
                        '<p id="terms" style="color:red">Terms</p><img src="x" onerror="alert(1)">' +
                        "<script>alert(2)</script>",
                    checkboxText: 'I agree to the <a href="javascript:alert(3)">terms</a>',
                },
                { agreementId: 5, mode: 0, content: "", checkboxText: '<b onclick="alert(4)">By ordering</b> you agree' },
            ],
        });

        expect(wrapper.get(".overflow-y-auto").element.innerHTML).toBe("<p>Terms</p>");
        expect(wrapper.get("label a").attributes()).toEqual({});
        expect(wrapper.get("p b").attributes()).toEqual({});
        expect(wrapper.text()).not.toContain("alert");
    });

    it("renders nothing when agreements are disabled", () => {
        const { wrapper } = render({ enabled: false, items: [] });
        expect(wrapper.find("section").exists()).toBe(false);
    });

    it("renders a manual agreement as a checkbox and records acceptance", async () => {
        const { wrapper, checkout } = render({
            enabled: true,
            items: [{ agreementId: 7, mode: 1, content: "Full terms", checkboxText: "I agree" }],
        });

        const checkbox = wrapper.find('input[type="checkbox"]');
        expect(checkbox.exists()).toBe(true);
        expect(wrapper.text()).toContain("I agree");

        await checkbox.setValue(true);
        expect(checkout.acceptedAgreements).toContain(7);
    });

    it("renders an auto agreement as text without a checkbox", () => {
        const { wrapper } = render({
            enabled: true,
            items: [{ agreementId: 9, mode: 0, content: "", checkboxText: "By ordering you agree" }],
        });

        expect(wrapper.find('input[type="checkbox"]').exists()).toBe(false);
        expect(wrapper.text()).toContain("By ordering you agree");
    });
});

describe("Agreements.vue default heading", () => {
    it("words the heading through the translation layer when the theme passes none", () => {
        vi.spyOn(i18n, "$t").mockImplementation((phrase: string, ...args: unknown[]) =>
        args.reduce<string>((text, arg, index) => text.replace(`%${index + 1}`, String(arg)), `[es] ${phrase}`),
    );

        const { wrapper } = render({ enabled: true, items: [{ agreementId: 3, mode: 1, content: "<p>Terms</p>", checkboxText: "I agree" }] });

        expect(wrapper.text()).toContain("[es] Terms & Conditions");
    });
});
