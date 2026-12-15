// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import Icon from "../../../../../../../theme-base/MageObsidian_ModernFrontend/web/components/elements/Icon.vue";

function setIconConfig(payload: Record<string, unknown>): void {
    (window as unknown as Record<string, unknown>).__MAGE_OBSIDIAN_ICONS__ = payload;
}

beforeEach(() => {
    window.happyDOM?.setURL("https://shop.test/men/tops.html");
    delete (window as unknown as Record<string, unknown>).__MAGE_OBSIDIAN_ICONS__;
    document.head.innerHTML = "";
    document.body.innerHTML = "";
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe("Icon cross-origin CDN and same-origin rendering", () => {
    it("preserves lightweight <use href> when static assets share the storefront origin", () => {
        const fetchSpy = vi.spyOn(globalThis, "fetch");
        setIconConfig({ baseUrl: "https://shop.test/static/version1/frontend/MageObsidian/default/en_US/icons/" });

        const wrapper = mount(Icon, { props: { name: "shopping-bag", set: "outline", size: 24 } });

        expect(fetchSpy).not.toHaveBeenCalled();
        expect(wrapper.find("use").exists()).toBe(true);
        expect(wrapper.find("use").attributes("href")).toBe(
            "https://shop.test/static/version1/frontend/MageObsidian/default/en_US/icons/24/outline/shopping-bag.svg#icon",
        );
    });

    it("fetches, sanitizes, and inlines SVG vector nodes when static assets live on a cross-origin CDN", async () => {
        const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
            new Response(
                '<svg xmlns="http://www.w3.org/2000/svg"><symbol id="icon">'
                    + '<script>alert(1)</script>'
                    + '<path d="M5 12h14" stroke-linecap="round" onload="alert(2)" />'
                    + '</symbol></svg>',
                { status: 200, headers: { "Content-Type": "image/svg+xml" } },
            ),
        );
        setIconConfig({ baseUrl: "https://static.cdn.example/icons/" });

        const wrapper = mount(Icon, { props: { name: "arrow-right", set: "outline", size: 20 } });
        await flushPromises();

        expect(fetchSpy).toHaveBeenCalledWith("https://static.cdn.example/icons/20/outline/arrow-right.svg", {
            mode: "cors",
            credentials: "omit",
        });
        expect(wrapper.find("use").exists()).toBe(false);
        expect(wrapper.find("script").exists()).toBe(false);
        const path = wrapper.find("path");
        expect(path.exists()).toBe(true);
        expect(path.attributes("d")).toBe("M5 12h14");
        expect(path.attributes("onload")).toBeUndefined();

        const second = mount(Icon, { props: { name: "arrow-right", set: "outline", size: 20 } });
        await flushPromises();
        expect(fetchSpy).toHaveBeenCalledTimes(1);
        expect(second.find("path").attributes("d")).toBe("M5 12h14");
    });

    it("falls back to a same-origin /static/ sprite href without emitting a cross-origin <use> when CDN CORS fetch fails", async () => {
        vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("CORS blocked"));
        setIconConfig({
            baseUrl: "https://static.cdn.example/static/version9/frontend/MageObsidian/default/en_US/icons/",
        });

        const wrapper = mount(Icon, { props: { name: "user", set: "solid", size: 24 } });
        await flushPromises();

        const useEl = wrapper.find("use");
        expect(useEl.exists()).toBe(true);
        expect(useEl.attributes("href")).toBe(
            "/static/version9/frontend/MageObsidian/default/en_US/icons/24/solid/user.svg#icon",
        );
    });
});
