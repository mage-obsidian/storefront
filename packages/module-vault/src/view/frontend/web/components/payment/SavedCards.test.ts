// This file is part of the MageObsidian - Vault project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { afterEach, describe, expect, it, vi } from "vitest";
import { mount } from "@vue/test-utils";
import SavedCards from "./SavedCards.vue";
import { i18n } from "mage-obsidian/runtime/i18nCore.ts";

function mountCards(config: Record<string, unknown> = {}, tokens: unknown[] = []) {
    return mount(SavedCards, {
        props: { code: "vault", title: "Saved cards", selected: true, config, customerData: { tokens } },
    });
}

const visa = { publicHash: "h1", methodCode: "braintree", last4: "4242", type: "VI", typeLabel: "Visa", expiration: "12/30" };

function lastReady(wrapper: ReturnType<typeof mountCards>): unknown[] {
    const events = wrapper.emitted("ready") ?? [];
    return events[events.length - 1] ?? [];
}

afterEach(() => vi.restoreAllMocks());

describe("SavedCards", () => {
    it("asks for a saved card through the translation layer when there is none to choose", () => {
        vi.spyOn(i18n, "$t").mockImplementation((phrase: string) => `[es] ${phrase}`);

        expect(lastReady(mountCards())).toEqual([false, "[es] Choose a saved card."]);
    });

    it("falls back to the English reason without a dictionary", () => {
        expect(lastReady(mountCards())).toEqual([false, "Choose a saved card."]);
    });

    it("uses the label the theme passes", () => {
        expect(lastReady(mountCards({ chooseCard: "Elige una tarjeta guardada." }))).toEqual([
            false,
            "Elige una tarjeta guardada.",
        ]);
    });

    it("is ready without a reason once a card is chosen", () => {
        expect(lastReady(mountCards({}, [visa]))).toEqual([true, ""]);
    });

    it("words the card label through the translation layer", () => {
        vi.spyOn(i18n, "$t").mockImplementation((phrase: string) => `[es] ${phrase}`);

        expect(mountCards({}, [visa]).find(".field-radio__label").text()).toBe("Visa [es] ending in 4242");
    });

    it("keeps the English card label without a dictionary", () => {
        expect(mountCards({}, [visa]).find(".field-radio__label").text()).toBe("Visa ending in 4242");
    });

    it("uses the card label the theme passes", () => {
        expect(mountCards({ endingIn: "terminada en" }, [visa]).find(".field-radio__label").text()).toBe(
            "Visa terminada en 4242",
        );
    });

    it("ignores tokens that are not complete saved cards instead of rendering them", () => {
        const card = { publicHash: "h1", methodCode: "braintree", last4: "4242", type: "VI", typeLabel: "Visa", expiration: "12/30" };
        const incomplete = { publicHash: "h2", last4: "1111" };
        const wrapper = mountCards({}, [null, "h3", 42, incomplete, { ...card, last4: 4242 }, card]);

        expect(wrapper.findAll("input[type=radio]")).toHaveLength(1);
        expect(wrapper.find("input[type=radio]").attributes("value")).toBe("vault:h1");
    });

    it("shows nothing and stays not ready when no token is a complete saved card", () => {
        const wrapper = mountCards({}, [null, { publicHash: "h2" }]);

        expect(wrapper.find("[data-saved-cards]").exists()).toBe(false);
        expect(lastReady(wrapper)).toEqual([false, "Choose a saved card."]);
    });
});
