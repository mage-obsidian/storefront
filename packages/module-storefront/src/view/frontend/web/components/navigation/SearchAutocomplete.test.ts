// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { describe, it, expect, afterEach, vi } from "vitest";
import { mount } from "@vue/test-utils";
import SearchAutocomplete from "./SearchAutocomplete.vue";

// Header quick-search. The icon button toggles a panel with a real GET <form>
// (works without JS) plus an accessible combobox over Magento's native suggest
// endpoint ({title, num_results}). Keyboard: ArrowDown/Up move the active option,
// Enter on an active option runs that search, otherwise the form submits.
const props = {
    actionUrl: "https://shop.test/catalogsearch/result/",
    queryParam: "q",
    suggestUrl: "https://shop.test/search/ajax/suggest/",
    minLength: 3,
    maxLength: 128,
    suggestionsEnabled: true,
};

const mountSearch = () => mount(SearchAutocomplete, { props, attachTo: document.body });

const suggestResponse = (items: Array<{ title: string; num_results?: number }>) => {
    global.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => items }) as unknown as typeof fetch;
};

afterEach(() => {
    document.body.innerHTML = "";
    vi.restoreAllMocks();
});

describe("SearchAutocomplete", () => {
    it("renders a collapsed trigger with no input until opened", () => {
        const wrapper = mountSearch();

        const trigger = wrapper.get("button");
        expect(trigger.attributes("aria-expanded")).toBe("false");
        expect(wrapper.find("input").exists()).toBe(false);

        wrapper.unmount();
    });

    it("points the trigger at the panel it toggles", async () => {
        const wrapper = mountSearch();

        const trigger = wrapper.get("button");
        const controls = trigger.attributes("aria-controls");
        expect(controls).toBeTruthy();

        await trigger.trigger("click");

        const panel = wrapper.get("form").element.parentElement;
        expect(panel?.id).toBe(controls);
        expect(trigger.attributes("aria-expanded")).toBe("true");

        wrapper.unmount();
    });

    it("opens a GET form combobox bound to the native result URL", async () => {
        const wrapper = mountSearch();

        await wrapper.get("button").trigger("click");

        const form = wrapper.get("form");
        expect(form.attributes("method")).toBe("get");
        expect(form.attributes("action")).toBe(props.actionUrl);

        const input = wrapper.get("input");
        expect(input.attributes("role")).toBe("combobox");
        expect(input.attributes("name")).toBe("q");
        expect(input.attributes("aria-autocomplete")).toBe("list");
        expect(wrapper.get("button[type='submit']").exists()).toBe(true);

        wrapper.unmount();
    });

    it("lists suggestions whose counts arrive as text and skips entries that are not objects", async () => {
        suggestResponse([null, { title: "jacket", num_results: "12" }] as never);
        const wrapper = mountSearch();
        await wrapper.get("button").trigger("click");

        await wrapper.vm.fetchSuggestions("jac");
        await wrapper.vm.$nextTick();

        const options = wrapper.findAll("[role='option']");
        expect(options).toHaveLength(1);
        expect(options[0].text()).toContain("12");

        wrapper.unmount();
    });

    it("fetches and lists native term suggestions once opened", async () => {
        suggestResponse([
            { title: "jacket", num_results: 12 },
            { title: "jeans", num_results: 8 },
        ]);
        const wrapper = mountSearch();
        await wrapper.get("button").trigger("click");

        await wrapper.vm.fetchSuggestions("jac");
        await wrapper.vm.$nextTick();

        const options = wrapper.findAll("[role='option']");
        expect(options).toHaveLength(2);
        expect(options[0].text()).toContain("jacket");
        expect(options[0].text()).toContain("12");
        expect(wrapper.get("[role='listbox']").exists()).toBe(true);

        wrapper.unmount();
    });

    it("does not suggest below the minimum query length", async () => {
        suggestResponse([{ title: "jacket" }]);
        const wrapper = mountSearch();
        await wrapper.get("button").trigger("click");

        await wrapper.vm.fetchSuggestions("ja");

        expect(global.fetch).not.toHaveBeenCalled();
        expect(wrapper.findAll("[role='option']")).toHaveLength(0);

        wrapper.unmount();
    });

    it("moves the active option with the down arrow and reflects it in ARIA", async () => {
        suggestResponse([{ title: "jacket" }, { title: "jeans" }]);
        const wrapper = mountSearch();
        await wrapper.get("button").trigger("click");
        await wrapper.vm.fetchSuggestions("jac");
        await wrapper.vm.$nextTick();

        const input = wrapper.get("input");
        await input.trigger("keydown", { key: "ArrowDown" });

        const active = wrapper.get("[aria-selected='true']");
        expect(active.text()).toContain("jacket");
        expect(input.attributes("aria-activedescendant")).toBe(active.attributes("id"));

        wrapper.unmount();
    });

    it("skips the suggest fetch entirely when suggestions are disabled", async () => {
        suggestResponse([{ title: "jacket" }]);
        const wrapper = mount(SearchAutocomplete, {
            props: { ...props, suggestionsEnabled: false },
            attachTo: document.body,
        });
        await wrapper.get("button").trigger("click");

        await wrapper.vm.fetchSuggestions("jacket");

        expect(global.fetch).not.toHaveBeenCalled();

        wrapper.unmount();
    });
});

describe("SearchAutocomplete — dismissing the panel", () => {
    const elsewhere = (): HTMLElement => {
        const node = document.createElement("a");
        node.href = "/elsewhere";
        document.body.appendChild(node);
        return node;
    };

    const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

    const openPanel = async () => {
        const wrapper = mountSearch();
        await wrapper.get("button").trigger("click");
        await settle();
        expect(wrapper.find("input").exists()).toBe(true);
        return wrapper;
    };

    it("closes when the click lands outside", async () => {
        const wrapper = await openPanel();

        elsewhere().dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
        await settle();
        await wrapper.vm.$nextTick();

        expect(wrapper.find("input").exists()).toBe(false);

        wrapper.unmount();
    });

    it("stays open when the click lands inside the panel", async () => {
        const wrapper = await openPanel();

        wrapper.get("input").element.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
        await settle();
        await wrapper.vm.$nextTick();

        expect(wrapper.find("input").exists()).toBe(true);

        wrapper.unmount();
    });

    it("keeps the typed query when a text selection drag releases outside the panel", async () => {
        const wrapper = await openPanel();
        await wrapper.get("input").setValue("chaqueta");

        wrapper.get("input").element.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
        elsewhere().dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
        await settle();
        await wrapper.vm.$nextTick();

        expect(wrapper.find("input").exists()).toBe(true);
        expect(wrapper.get("input").element.value).toBe("chaqueta");

        wrapper.unmount();
    });
});

describe("SearchAutocomplete — live status", () => {
    it("ships a polite status region inside the panel", async () => {
        const wrapper = mountSearch();
        await wrapper.get("button").trigger("click");

        const status = wrapper.get("[role='status']");
        expect(status.attributes("aria-live")).toBe("polite");
        expect(status.classes()).toContain("sr-only");
        expect(status.text()).toBe("");

        wrapper.unmount();
    });

    it("announces how many suggestions arrived", async () => {
        suggestResponse([{ title: "jacket" }, { title: "jeans" }]);
        const wrapper = mountSearch();
        await wrapper.get("button").trigger("click");

        await wrapper.vm.fetchSuggestions("jac");
        await wrapper.vm.$nextTick();

        expect(wrapper.get("[role='status']").text()).toBe("2 suggestions available");

        wrapper.unmount();
    });

    it("announces that there is nothing to suggest", async () => {
        suggestResponse([]);
        const wrapper = mountSearch();
        await wrapper.get("button").trigger("click");

        await wrapper.vm.fetchSuggestions("zzz");
        await wrapper.vm.$nextTick();

        expect(wrapper.get("[role='status']").text()).toBe("No suggestions");

        wrapper.unmount();
    });

    it("uses the translated phrases passed from the template", async () => {
        suggestResponse([{ title: "chaqueta" }]);
        const wrapper = mount(SearchAutocomplete, {
            props: { ...props, labels: { suggestionCount: "{count} sugerencias", noSuggestions: "Sin sugerencias" } },
            attachTo: document.body,
        });
        await wrapper.get("button").trigger("click");

        await wrapper.vm.fetchSuggestions("cha");
        await wrapper.vm.$nextTick();
        expect(wrapper.get("[role='status']").text()).toBe("1 sugerencias");

        suggestResponse([]);
        await wrapper.vm.fetchSuggestions("xyz");
        await wrapper.vm.$nextTick();
        expect(wrapper.get("[role='status']").text()).toBe("Sin sugerencias");

        wrapper.unmount();
    });

    it("says nothing once the query falls below the minimum length", async () => {
        suggestResponse([{ title: "jacket" }]);
        const wrapper = mountSearch();
        await wrapper.get("button").trigger("click");
        await wrapper.vm.fetchSuggestions("jac");
        await wrapper.vm.$nextTick();

        await wrapper.vm.fetchSuggestions("ja");
        await wrapper.vm.$nextTick();

        expect(wrapper.get("[role='status']").text()).toBe("");

        wrapper.unmount();
    });

    it("says nothing when the suggest request fails", async () => {
        global.fetch = vi.fn().mockRejectedValue(new Error("offline")) as unknown as typeof fetch;
        const wrapper = mountSearch();
        await wrapper.get("button").trigger("click");

        await wrapper.vm.fetchSuggestions("jac");
        await wrapper.vm.$nextTick();

        expect(wrapper.get("[role='status']").text()).toBe("");

        wrapper.unmount();
    });
});

describe("SearchAutocomplete — superseded requests", () => {
    const hangingFetch = () => {
        const signals: AbortSignal[] = [];
        global.fetch = vi.fn((_url: string, init?: RequestInit) => {
            const signal = init?.signal as AbortSignal;
            signals.push(signal);
            return new Promise((_resolve, reject) => {
                signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
            });
        }) as unknown as typeof fetch;

        return signals;
    };

    it("hands every request an abort signal", async () => {
        suggestResponse([{ title: "jacket" }]);
        const wrapper = mountSearch();
        await wrapper.get("button").trigger("click");

        await wrapper.vm.fetchSuggestions("jac");

        const init = (global.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0][1];
        expect(init.signal).toBeInstanceOf(AbortSignal);

        wrapper.unmount();
    });

    it("aborts the request a newer keystroke supersedes", async () => {
        const signals = hangingFetch();
        const wrapper = mountSearch();
        await wrapper.get("button").trigger("click");

        const first = wrapper.vm.fetchSuggestions("jac");
        await vi.waitFor(() => expect(signals).toHaveLength(1));
        const second = wrapper.vm.fetchSuggestions("jack");
        await vi.waitFor(() => expect(signals).toHaveLength(2));

        expect(signals[0].aborted).toBe(true);
        expect(signals[1].aborted).toBe(false);

        await first;
        signals[1].dispatchEvent(new Event("abort"));
        await second;
        wrapper.unmount();
    });

    it("treats the abort as silence, not as a failed search", async () => {
        const signals = hangingFetch();
        const wrapper = mountSearch();
        await wrapper.get("button").trigger("click");
        const failed = vi.fn();
        const events = (await import("MageObsidian_ModernFrontend::js/events")).default;
        const { MutationPhase } = await import("mage-obsidian/runtime/mutationEvent.ts");
        const { searchEvent } = await import("MageObsidian_Storefront::js/search-events");
        const release = events.observe(searchEvent(MutationPhase.Failed), failed);

        const first = wrapper.vm.fetchSuggestions("jac");
        await vi.waitFor(() => expect(signals).toHaveLength(1));
        wrapper.vm.fetchSuggestions("jack");
        await first;

        expect(failed).not.toHaveBeenCalled();
        expect(wrapper.vm.suggestions).toEqual([]);
        release();
        wrapper.unmount();
    });

    it("never lets a slow older response overwrite a newer one", async () => {
        let resolveOld: (value: unknown) => void = () => undefined;
        global.fetch = vi
            .fn()
            .mockImplementationOnce(
                () => new Promise((resolve) => {
                    resolveOld = resolve;
                }),
            )
            .mockResolvedValueOnce({ ok: true, json: async () => [{ title: "jackets" }] }) as unknown as typeof fetch;
        const wrapper = mountSearch();
        await wrapper.get("button").trigger("click");

        const first = wrapper.vm.fetchSuggestions("jac");
        await vi.waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1));
        await wrapper.vm.fetchSuggestions("jack");
        resolveOld({ ok: true, json: async () => [{ title: "stale" }] });
        await first;

        expect(wrapper.vm.suggestions.map((item: { title: string }) => item.title)).toEqual(["jackets"]);

        wrapper.unmount();
    });

    it("aborts the request in flight when the panel closes", async () => {
        const signals = hangingFetch();
        const wrapper = mountSearch();
        await wrapper.get("button").trigger("click");

        const pending = wrapper.vm.fetchSuggestions("jac");
        await vi.waitFor(() => expect(signals).toHaveLength(1));
        await wrapper.get("button").trigger("click");
        await pending;

        expect(signals[0].aborted).toBe(true);

        wrapper.unmount();
    });

    it("aborts the request in flight when unmounted", async () => {
        const signals = hangingFetch();
        const wrapper = mountSearch();
        await wrapper.get("button").trigger("click");

        const pending = wrapper.vm.fetchSuggestions("jac");
        await vi.waitFor(() => expect(signals).toHaveLength(1));
        wrapper.unmount();
        await pending;

        expect(signals[0].aborted).toBe(true);
    });

    it("aborts the request in flight when the query drops below the minimum", async () => {
        const signals = hangingFetch();
        const wrapper = mountSearch();
        await wrapper.get("button").trigger("click");

        const pending = wrapper.vm.fetchSuggestions("jac");
        await vi.waitFor(() => expect(signals).toHaveLength(1));
        await wrapper.vm.fetchSuggestions("ja");
        await pending;

        expect(signals[0].aborted).toBe(true);

        wrapper.unmount();
    });
});
