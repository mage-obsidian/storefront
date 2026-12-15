// This file is part of the MageObsidian - Checkout project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { afterEach, describe, it, expect } from "vitest";
import {
    descriptorFixture,
    expectDescriptorHonoursContractV2,
    mountPaymentRenderer,
    scriptFixture,
    settle,
    stubScriptLoading,
    type ScriptHost,
} from "../../../../Test/Kit/payment-contract.ts";

describe("the payment contract test kit", () => {
    let host: ScriptHost;

    afterEach(() => {
        host?.restore();
    });

    it("builds a descriptor that honours the v2 contract", () => {
        expectDescriptorHonoursContractV2(descriptorFixture());
    });

    it("builds a v1 descriptor that honours it too", () => {
        expectDescriptorHonoursContractV2({ component: "Acme_Gateway::payment/Gateway" });
    });

    it("tells a script with neither hash nor reason apart", () => {
        expect(() =>
            expectDescriptorHonoursContractV2(
                descriptorFixture({ scripts: [{ src: "https://js.gateway.test/sdk.js", required: true }] }),
            ),
        ).toThrow();
    });

    it("tells an insecure script apart", () => {
        expect(() =>
            expectDescriptorHonoursContractV2(
                descriptorFixture({ scripts: [scriptFixture({ src: "http://js.gateway.test/sdk.js" })] }),
            ),
        ).toThrow();
    });

    it("tells a malformed header name apart", () => {
        expect(() =>
            expectDescriptorHonoursContractV2(descriptorFixture({ placeOrderHeaders: ["bad header"] })),
        ).toThrow();
    });

    it("drives the renderer flow the integrator's gateway goes through", async () => {
        host = stubScriptLoading();
        const wrapper = mountPaymentRenderer(descriptorFixture());
        await settle();

        expect(host.requested).toHaveLength(1);
        expect(wrapper.find("[data-gateway-renderer]").exists()).toBe(true);
    });
});
