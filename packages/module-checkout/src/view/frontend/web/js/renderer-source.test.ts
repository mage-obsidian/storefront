// This file is part of the MageObsidian - Checkout project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { rendererSource } from "./renderer-source.ts";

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
