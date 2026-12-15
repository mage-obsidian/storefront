// This file is part of the MageObsidian - Checkout project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { afterEach, describe, it, expect } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import PaymentMethodRenderer from "./PaymentMethodRenderer.vue";
import {
    descriptorFixture,
    mountPaymentRenderer,
    rendererStub,
    scriptFixture,
    settle as settleKit,
    stubScriptLoading,
    type ScriptHost,
} from "../../../../../Test/Kit/payment-contract.ts";

const settle = async (): Promise<void> => {
    for (let pass = 0; pass < 10; pass += 1) {
        await new Promise((resolve) => setTimeout(resolve, 10));
        await flushPromises();
    }
};
const PROBE = "../../../../../Test/Js/stubs/ProbeRenderer.vue";
const BROKEN = "../../../../../Test/Js/stubs/BrokenRenderer.vue";

const render = (component: string) =>
    mount(PaymentMethodRenderer, {
        props: {
            code: "verification_probe",
            title: "Verification probe card",
            component,
            selected: true,
            config: { payableTo: "The Store" },
        },
    });

describe("PaymentMethodRenderer", () => {
    it("mounts the component the descriptor named", async () => {
        const wrapper = render(PROBE);
        await settle();

        expect(wrapper.find("[data-probe-renderer=verification_probe]").exists()).toBe(true);
        expect(wrapper.text()).toContain("Verification probe card");
    });

    it("hands the renderer its method and its native config", async () => {
        const wrapper = render(PROBE);
        await settle();

        expect(wrapper.find("[data-probe-renderer]").attributes("data-selected")).toBe("");
    });

    it("relays the renderer's own selection", async () => {
        const wrapper = render(PROBE);
        await settle();
        await wrapper.find("[data-probe-renderer]").trigger("click");

        expect(wrapper.emitted("select")).toHaveLength(1);
    });

    it("reports the method as failed when its component cannot mount", async () => {
        const wrapper = render(BROKEN);
        await settle();

        expect(wrapper.emitted("failed")?.[0]).toEqual(["verification_probe"]);
        expect(wrapper.html()).not.toContain("data-probe-renderer");
    });

    it("reports the method as failed when its component cannot be fetched", async () => {
        const wrapper = render("/no/such/renderer.js");
        await settle();

        expect(wrapper.emitted("failed")?.[0]).toEqual(["verification_probe"]);
    });

    it("refuses a component served from outside the static base", async () => {
        const wrapper = render("data:text/javascript,export default { render: () => null }");
        await settle();

        expect(wrapper.emitted("failed")?.[0]).toEqual(["verification_probe"]);
    });
});

describe("PaymentMethodRenderer — the scripts a method requires", () => {
    let host: ScriptHost;

    afterEach(() => {
        host?.restore();
    });

    it("loads the scripts before it mounts the renderer", async () => {
        host = stubScriptLoading();
        const wrapper = mountPaymentRenderer(descriptorFixture());
        await settleKit();

        expect(host.requested.map((element) => element.src)).toEqual(["https://js.gateway.test/sdk.js"]);
        expect(wrapper.find("[data-gateway-renderer]").exists()).toBe(true);
    });

    it("mounts a renderer that declared no scripts without touching the page", async () => {
        host = stubScriptLoading();
        const wrapper = mountPaymentRenderer(descriptorFixture({ scripts: [] }));
        await settleKit();

        expect(host.requested).toHaveLength(0);
        expect(wrapper.find("[data-gateway-renderer]").exists()).toBe(true);
    });

    it("withdraws the method when a required script fails to load", async () => {
        host = stubScriptLoading({ "https://js.gateway.test/sdk.js": "error" });
        const wrapper = mountPaymentRenderer(descriptorFixture());
        await settleKit();

        expect(wrapper.emitted("failed")?.[0]).toEqual(["gateway"]);
        expect(wrapper.find("[data-gateway-renderer]").exists()).toBe(false);
    });

    it("withdraws the method when a required script breaks the policy", async () => {
        host = stubScriptLoading();
        const wrapper = mountPaymentRenderer(
            descriptorFixture({ scripts: [scriptFixture({ src: "http://js.gateway.test/sdk.js" })] }),
        );
        await settleKit();

        expect(wrapper.emitted("failed")?.[0]).toEqual(["gateway"]);
        expect(host.requested).toHaveLength(0);
    });

    it("keeps the method when only an optional script fails", async () => {
        host = stubScriptLoading({ "https://js.gateway.test/extra.js": "error" });
        const wrapper = mountPaymentRenderer(
            descriptorFixture({
                scripts: [scriptFixture(), scriptFixture({ src: "https://js.gateway.test/extra.js", required: false })],
            }),
        );
        await settleKit();

        expect(wrapper.emitted("failed")).toBeUndefined();
        expect(wrapper.find("[data-gateway-renderer]").exists()).toBe(true);
    });

    it("never fetches the renderer itself while a required script is missing", async () => {
        host = stubScriptLoading({ "https://js.gateway.test/sdk.js": "error" });
        const wrapper = mountPaymentRenderer(descriptorFixture({ component: "/no/such/renderer.js" }));
        await settleKit();

        expect(wrapper.emitted("failed")).toHaveLength(1);
    });
});

describe("PaymentMethodRenderer — what the renderer reports", () => {
    let host: ScriptHost;

    afterEach(() => {
        host?.restore();
    });

    it("relays readiness, the headers it wants on the order and its takeover as state", async () => {
        host = stubScriptLoading();
        const wrapper = mountPaymentRenderer(descriptorFixture({ component: rendererStub("GatewayRenderer") }));
        await settleKit();

        const patches = (wrapper.emitted("state") ?? []).map(([patch]) => patch);
        expect(patches).toContainEqual({ ready: false, reason: "Confirm in the gateway" });
        expect(patches).toContainEqual({ headers: { "X-Idempotency-Key": "key-1" } });
        expect(patches).toContainEqual({ takesOver: true });
    });
});
