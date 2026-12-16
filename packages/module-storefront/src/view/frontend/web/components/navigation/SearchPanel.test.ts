// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSSRApp, nextTick } from "vue";
import { flushPromises, mount } from "@vue/test-utils";
import SearchPanel from "./SearchPanel.vue";
import { __reset } from "MageObsidian_ModernFrontend::js/events";

const props = {
    actionUrl: "https://shop.test/catalogsearch/result/",
    queryParam: "q",
    suggestUrl: "https://shop.test/search/ajax/suggest/",
    minLength: 3,
    maxLength: 128,
    suggestionsEnabled: true,
};

const suggestResponse = (items: Array<{ title: string; num_results?: number }>) => {
    global.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => items }) as unknown as typeof fetch;
};

const wait = async (ms = 230) => {
    vi.advanceTimersByTime(ms);
    await flushPromises();
};

beforeEach(() => {
    __reset();
    vi.useFakeTimers();
});

afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
    vi.restoreAllMocks();
});

describe("SearchPanel", () => {
    it("renders a real GET form bound to the result URL", () => {
        const wrapper = mount(SearchPanel, { props, attachTo: document.body });

        const form = wrapper.get("form");
        expect(form.attributes("method")).toBe("get");
        expect(form.attributes("action")).toBe(props.actionUrl);
        expect(wrapper.get("input").attributes("role")).toBe("combobox");
        expect(wrapper.get("input").attributes("name")).toBe("q");

        wrapper.unmount();
    });

    it("fetches suggestions once the term passes the minimum length", async () => {
        suggestResponse([{ title: "boots", num_results: 4 }]);
        const wrapper = mount(SearchPanel, { props, attachTo: document.body });

        await wrapper.get("input").setValue("boo");
        await wait();

        expect(global.fetch).toHaveBeenCalledTimes(1);
        expect(String((global.fetch as ReturnType<typeof vi.fn>).mock.calls[0][0])).toContain("q=boo");
        expect(wrapper.findAll("[role='option']")).toHaveLength(1);
        expect(wrapper.get("[data-search-status]").text()).toBe("1 suggestions available");

        wrapper.unmount();
    });

    it("does not fetch below the minimum length", async () => {
        suggestResponse([]);
        const wrapper = mount(SearchPanel, { props, attachTo: document.body });

        await wrapper.get("input").setValue("bo");
        await wait();

        expect(global.fetch).not.toHaveBeenCalled();

        wrapper.unmount();
    });

    it("cancels the request in flight when the term changes", async () => {
        const signals: AbortSignal[] = [];
        global.fetch = vi.fn((_url: string, init: RequestInit) => {
            signals.push(init.signal as AbortSignal);
            return new Promise(() => undefined);
        }) as unknown as typeof fetch;
        const wrapper = mount(SearchPanel, { props, attachTo: document.body });

        await wrapper.get("input").setValue("boots");
        await wait();
        await wrapper.get("input").setValue("boots red");
        await wait();

        expect(signals).toHaveLength(2);
        expect(signals[0].aborted).toBe(true);
        expect(signals[1].aborted).toBe(false);

        wrapper.unmount();
    });

    it("moves through options with the arrows and opens the active one with Enter", async () => {
        suggestResponse([{ title: "boots" }, { title: "boxes" }]);
        const wrapper = mount(SearchPanel, { props, attachTo: document.body });
        await wrapper.get("input").setValue("box");
        await wait();

        await wrapper.get("input").trigger("keydown", { key: "ArrowDown" });
        await wrapper.get("input").trigger("keydown", { key: "ArrowDown" });
        const enter = new KeyboardEvent("keydown", { key: "Enter", cancelable: true, bubbles: true });
        wrapper.get("input").element.dispatchEvent(enter);

        expect(wrapper.get("input").attributes("aria-activedescendant")).toContain("opt-1");
        expect(enter.defaultPrevented).toBe(true);

        wrapper.unmount();
    });

    it("lets Enter submit the form natively when no option is active", async () => {
        suggestResponse([{ title: "boots" }]);
        const wrapper = mount(SearchPanel, { props, attachTo: document.body });
        await wrapper.get("input").setValue("boo");
        await wait();

        const enter = new KeyboardEvent("keydown", { key: "Enter", cancelable: true, bubbles: true });
        wrapper.get("input").element.dispatchEvent(enter);

        expect(enter.defaultPrevented).toBe(false);

        wrapper.unmount();
    });

    it("adopts the server form and keeps the typed text, the focus and the caret", async () => {
        suggestResponse([{ title: "boots" }]);
        const host = document.createElement("div");
        host.innerHTML =
            '<div class="p-3"><form action="https://shop.test/catalogsearch/result/" method="get" role="search" class="flex items-center gap-2"><input type="text" name="q" maxlength="128" placeholder="Search the store" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-label="Search" class="w-full"><button type="submit" aria-label="Search"></button></form></div>';
        document.body.append(host);
        const typed = host.querySelector("input") as HTMLInputElement;
        const originalForm = host.querySelector("form");
        typed.focus();
        typed.value = "boots";
        typed.setSelectionRange(2, 4);

        const app = createSSRApp(SearchPanel, props);
        app.mount(host.firstElementChild?.parentElement as HTMLElement);
        await nextTick();

        const input = host.querySelector("input") as HTMLInputElement;
        expect(host.querySelector("form")).toBe(originalForm);
        expect(input).toBe(typed);
        expect(input.value).toBe("boots");
        expect(document.activeElement).toBe(input);
        expect([input.selectionStart, input.selectionEnd]).toEqual([2, 4]);

        app.unmount();
    });

    it("fetches suggestions on mount when the server form already carries a query", async () => {
        suggestResponse([{ title: "boots" }]);
        const wrapper = mount(SearchPanel, { props: { ...props, queryValue: "boots" }, attachTo: document.body });

        await wait();

        expect(global.fetch).toHaveBeenCalledTimes(1);

        wrapper.unmount();
    });
});
