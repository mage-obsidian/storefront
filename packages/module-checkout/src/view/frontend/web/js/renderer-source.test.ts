// This file is part of the MageObsidian - Checkout project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { afterEach, describe, expect, it } from "vitest";
import { loadRendererScript, loadRendererScripts, rendererSource } from "./renderer-source.ts";
import { stubScriptLoading, type ScriptHost } from "../../../../Test/Kit/payment-contract.ts";

const BASE = "https://cdn.shop.test/static/version1/frontend/Vendor/theme/en_US/vite/components/checkout/Renderer.js";

describe("rendererSource", () => {
    it.each([
        "https://cdn.shop.test/static/version1/frontend/Vendor/theme/en_US/vite/components/payment/Card.js",
        "/static/version1/frontend/Vendor/theme/en_US/vite/components/payment/Card.js",
        "../payment/Card.js",
    ])("accepts %s, served from the static base", (component) => {
        expect(rendererSource(component, BASE)).toBe(component);
    });

    it.each([
        "https://shop.test/static/frontend/Card.js",
        "https://evil.test/Card.js",
        "//evil.test/Card.js",
        "http://cdn.shop.test/static/Card.js",
        "data:text/javascript,export default {}",
        "blob:https://cdn.shop.test/1234",
        "javascript:alert(1)",
    ])("refuses %s", (component) => {
        expect(rendererSource(component, BASE)).toBeNull();
    });

    it("refuses anything when the static base is not a url", () => {
        expect(rendererSource("/Card.js", "not a url")).toBeNull();
    });
});

describe("loading the scripts of a payment renderer", () => {
    const SRI = "sha384-oqVuAfXRKap7fdgcCY5uykM6+R9GqQ8K/uxy9rx7HNQlGYl1kPzQho1wx4JwY8wC";
    const sdk = (overrides = {}) => ({ src: "https://js.gateway.test/sdk.js", required: true, integrity: SRI, ...overrides });

    let host: ScriptHost;

    afterEach(() => {
        host?.restore();
    });

    it("adds a script with its integrity hash and an anonymous cross-origin request", async () => {
        host = stubScriptLoading();

        await loadRendererScript(sdk());

        expect(host.requested).toHaveLength(1);
        expect(host.requested[0].src).toBe("https://js.gateway.test/sdk.js");
        expect(host.requested[0].integrity).toBe(SRI);
        expect(host.requested[0].crossOrigin).toBe("anonymous");
    });

    it("adds a script that carries a reason instead of a hash, with no integrity attribute", async () => {
        host = stubScriptLoading();

        await loadRendererScript({ src: "https://js.gateway.test/live.js", required: false, reason: "Dynamic SDK" });

        expect(host.requested[0].integrity).toBe("");
    });

    it("loads a script only once however many methods ask for it", async () => {
        host = stubScriptLoading();

        await Promise.all([loadRendererScript(sdk()), loadRendererScript(sdk())]);

        expect(host.requested).toHaveLength(1);
    });

    it("tries again after a failed load", async () => {
        host = stubScriptLoading({ "https://js.gateway.test/sdk.js": "error" });
        await expect(loadRendererScript(sdk())).rejects.toThrow("failed to load");
        host.restore();

        host = stubScriptLoading();
        await loadRendererScript(sdk());

        expect(host.requested).toHaveLength(1);
    });

    it.each([
        ["a plain http script", sdk({ src: "http://js.gateway.test/sdk.js" })],
        ["a relative script", sdk({ src: "/sdk.js" })],
        ["a script with credentials", sdk({ src: "https://user:pw@js.gateway.test/sdk.js" })],
        ["a script with neither hash nor reason", { src: "https://js.gateway.test/sdk.js", required: true }],
        ["a script with a blank reason", { src: "https://js.gateway.test/sdk.js", required: true, reason: " " }],
    ])("refuses %s without touching the page", async (_label, script) => {
        host = stubScriptLoading();

        await expect(loadRendererScript(script)).rejects.toThrow("Refusing");
        expect(host.requested).toHaveLength(0);
    });

    it("reports a required script that failed to load", async () => {
        host = stubScriptLoading({ "https://js.gateway.test/sdk.js": "error" });

        const outcome = await loadRendererScripts([sdk()]);

        expect(outcome).toEqual({ failedRequired: true, failed: ["https://js.gateway.test/sdk.js"] });
    });

    it("tolerates an optional script that failed to load", async () => {
        host = stubScriptLoading({ "https://js.gateway.test/extra.js": "error" });

        const outcome = await loadRendererScripts([
            sdk(),
            sdk({ src: "https://js.gateway.test/extra.js", required: false }),
        ]);

        expect(outcome.failedRequired).toBe(false);
        expect(outcome.failed).toEqual(["https://js.gateway.test/extra.js"]);
    });

    it("has nothing to report for a method without scripts", async () => {
        host = stubScriptLoading();

        expect(await loadRendererScripts([])).toEqual({ failedRequired: false, failed: [] });
    });
});
