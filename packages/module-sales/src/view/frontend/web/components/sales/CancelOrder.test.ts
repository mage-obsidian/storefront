// This file is part of the MageObsidian - Sales project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { describe, it, expect, vi, beforeEach } from "vitest";
import { mount } from "@vue/test-utils";
import CancelOrder from "./CancelOrder.vue";
import { i18n } from "mage-obsidian/runtime/i18nCore.ts";
import { STUB_FORM_KEY } from "../../../../../Test/Js/stubs/form-key-provider";

const REASONS = { reason1: "No longer needed", reason2: "Placed by mistake" };
const CANCEL_URL = "https://shop.test/mageobsidian-sales/order/cancel/";

function mountCancel(urls: Record<string, string> = { cancelUrl: CANCEL_URL }, labels: Record<string, string> = {}) {
    return mount(CancelOrder, {
        props: {
            orderId: 42,
            realOrderId: "000000042",
            reasons: REASONS,
            ...urls,
            labels: { cancel: "Cancel Order", confirm: "Confirm", close: "Close", ...labels },
        },
        attachTo: document.body,
    });
}

const answer = (body: unknown, ok = true) => vi.fn().mockResolvedValue({ ok, json: async () => body });

async function confirm(wrapper: ReturnType<typeof mountCancel>): Promise<void> {
    await wrapper.find("button").trigger("click");
    await wrapper.findAll("dialog button").find((b) => b.text() === "Confirm")?.trigger("click");
    await new Promise((resolve) => setTimeout(resolve, 0));
}

describe("CancelOrder", () => {
    let reload: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        vi.restoreAllMocks();
        reload = vi.fn();
        Object.defineProperty(window, "location", { value: { reload }, writable: true });
    });

    it("declares a notice region inside the dialog, ahead of the inline error", () => {
        const wrapper = mountCancel();

        const region = wrapper.get("dialog [data-dialog-notices]");
        expect(region.attributes("role")).toBe("alert");
        wrapper.unmount();
    });

    it("normalizes the keyed reasons map into a selectable list", () => {
        const wrapper = mountCancel();
        const options = wrapper.findAll("option");

        expect(options).toHaveLength(2);
        expect(options[0].element.value).toBe("No longer needed");
        expect(wrapper.find("select").element.value).toBe("No longer needed");
    });

    it("posts the order, the chosen reason and the form key to the cancel action", async () => {
        const fetchMock = answer({ success: true });
        vi.stubGlobal("fetch", fetchMock);

        await confirm(mountCancel());

        expect(fetchMock).toHaveBeenCalledOnce();
        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe(CANCEL_URL);
        expect(init.method).toBe("POST");
        expect(init.credentials).toBe("same-origin");
        const body = init.body as FormData;
        expect(body.get("form_key")).toBe(STUB_FORM_KEY);
        expect(body.get("order_id")).toBe("42");
        expect(body.get("reason")).toBe("No longer needed");
        expect(reload).toHaveBeenCalledOnce();
    });

    it.each([
        ["https://shop.test/graphql", "https://shop.test/mageobsidian-sales/order/cancel"],
        ["https://shop.test/es/graphql", "https://shop.test/es/mageobsidian-sales/order/cancel"],
    ])("sends a theme that still passes %s to the cancel action instead", async (graphqlUrl, expected) => {
        const fetchMock = answer({ success: true });
        vi.stubGlobal("fetch", fetchMock);

        await confirm(mountCancel({ graphqlUrl }));

        expect(fetchMock.mock.calls[0][0]).toBe(expected);
        expect((fetchMock.mock.calls[0][1].body as FormData).get("form_key")).toBe(STUB_FORM_KEY);
    });

    it("prefers the cancel action over a graphql url passed alongside it", async () => {
        const fetchMock = answer({ success: true });
        vi.stubGlobal("fetch", fetchMock);

        await confirm(mountCancel({ cancelUrl: CANCEL_URL, graphqlUrl: "https://shop.test/graphql" }));

        expect(fetchMock.mock.calls[0][0]).toBe(CANCEL_URL);
    });

    it("surfaces the refusal the server explains instead of reloading", async () => {
        vi.stubGlobal("fetch", answer({ success: false, message: "Order already closed, complete, cancelled or on hold" }, false));

        const wrapper = mountCancel();
        await confirm(wrapper);

        expect(wrapper.find(".form-banner").text()).toBe("Order already closed, complete, cancelled or on hold");
        expect(reload).not.toHaveBeenCalled();
    });

    it("does not take a failed answer for a success because its body says so", async () => {
        vi.stubGlobal("fetch", answer({ success: true }, false));

        const wrapper = mountCancel();
        await confirm(wrapper);

        expect(wrapper.find(".form-banner").text()).toBe("Unable to cancel the order.");
        expect(reload).not.toHaveBeenCalled();
    });

    it("falls back to a generic message when the answer is not readable", async () => {
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, json: async () => { throw new SyntaxError("html"); } }));

        const wrapper = mountCancel();
        await confirm(wrapper);

        expect(wrapper.find(".form-banner").text()).toBe("Unable to cancel the order.");
        expect(reload).not.toHaveBeenCalled();
    });

    it("translates the generic failure message", async () => {
        vi.spyOn(i18n, "$t").mockImplementation((phrase: string) => `[es] ${phrase}`);
        vi.stubGlobal("fetch", answer({ success: false }, false));

        const wrapper = mountCancel();
        await confirm(wrapper);

        expect(wrapper.find(".form-banner").text()).toBe("[es] Unable to cancel the order.");
    });

    it("shows the failure label the theme passes", async () => {
        vi.stubGlobal("fetch", answer({ success: false }, false));

        const wrapper = mountCancel({ cancelUrl: CANCEL_URL }, { failure: "No se pudo cancelar el pedido." });
        await confirm(wrapper);

        expect(wrapper.find(".form-banner").text()).toBe("No se pudo cancelar el pedido.");
    });
});
