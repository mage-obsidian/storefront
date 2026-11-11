// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { describe, it, expect, beforeEach } from "vitest";
import { mount } from "@vue/test-utils";
import WishlistCount from "./WishlistCount.vue";
import { __setSection, __reset } from "MageObsidian_ModernFrontend::js/customer-data";

beforeEach(() => __reset());

describe("WishlistCount", () => {
    it("renders the saved-product count and an sr-only live region", () => {
        __setSection("wishlist", { saved: { "12": "/r/5", "34": "/r/9" } });

        const wrapper = mount(WishlistCount, { props: { label: "in your wish list" } });

        expect(wrapper.text()).toContain("2");
        const live = wrapper.get('[role="status"]');
        expect(live.attributes("aria-live")).toBe("polite");
        expect(live.text()).toContain("2 in your wish list");
    });

    it("counts nothing when the platform sends an empty map as a list", () => {
        __setSection("wishlist", { saved: [] });

        const wrapper = mount(WishlistCount);

        expect(wrapper.get('[role="status"]').text()).toContain("0 in your wish list");
    });

    it("hides the badge when the wish list is empty", () => {
        const wrapper = mount(WishlistCount);
        expect(wrapper.find(".bg-accent").exists()).toBe(false);
        expect(wrapper.get('[role="status"]').text()).toContain("0");
    });
});

describe("WishlistCount — hydration contract", () => {
    it("marks its children as legitimately differing from the server markup", () => {
        __setSection("wishlist", { saved: { "12": "/r/5" } });

        const wrapper = mount(WishlistCount);

        expect(wrapper.get(".wishlist-count").attributes("data-allow-mismatch")).toBe("children");
    });
});
