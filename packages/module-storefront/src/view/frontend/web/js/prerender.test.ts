// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { afterEach, describe, expect, it, vi } from "vitest";
import { isPrerendering, whenActivated } from "./prerender.ts";

function setPrerendering(value: boolean | undefined): void {
    Object.defineProperty(document, "prerendering", { value, configurable: true });
}

afterEach(() => {
    Reflect.deleteProperty(document, "prerendering");
});

describe("prerender", () => {
    it("runs at once on a page that is not being prepared", () => {
        const callback = vi.fn();

        whenActivated(callback);

        expect(isPrerendering()).toBe(false);
        expect(callback).toHaveBeenCalledTimes(1);
    });

    it("holds the callback until the visitor opens a prepared page", () => {
        setPrerendering(true);
        const callback = vi.fn();

        whenActivated(callback);
        expect(isPrerendering()).toBe(true);
        expect(callback).not.toHaveBeenCalled();

        setPrerendering(false);
        document.dispatchEvent(new Event("prerenderingchange"));
        document.dispatchEvent(new Event("prerenderingchange"));

        expect(callback).toHaveBeenCalledTimes(1);
    });

    it("never runs for a page that is prepared and then discarded", () => {
        setPrerendering(true);
        const callback = vi.fn();

        whenActivated(callback);

        expect(callback).not.toHaveBeenCalled();
    });
});
