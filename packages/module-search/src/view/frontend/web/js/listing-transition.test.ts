// This file is part of the MageObsidian - Search project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createListingTransition } from "MageObsidian_Search::js/listing-transition";

const card = (id: string): string => `<li class="product-item" id="${id}"></li>`;

const animated: string[] = [];

const stubAnimate = (): void => {
    Object.defineProperty(HTMLElement.prototype, "animate", {
        configurable: true,
        writable: true,
        value(this: HTMLElement) {
            animated.push(this.id);
            return {};
        },
    });
};

const stubMotion = (reduced: boolean): void => {
    vi.stubGlobal(
        "matchMedia",
        vi.fn(() => ({ matches: reduced })),
    );
    Object.defineProperty(window, "matchMedia", { configurable: true, writable: true, value: globalThis.matchMedia });
};

let startViewTransition: ReturnType<typeof vi.fn>;

beforeEach(() => {
    document.body.innerHTML = "";
    animated.length = 0;
    stubAnimate();
    stubMotion(false);
    startViewTransition = vi.fn();
    Object.defineProperty(document, "startViewTransition", {
        configurable: true,
        writable: true,
        value: startViewTransition,
    });
});

afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(document, "startViewTransition");
    Reflect.deleteProperty(HTMLElement.prototype, "animate");
});

describe("createListingTransition", () => {
    it("never starts a view transition", async () => {
        const run = createListingTransition(document);

        await run(() => "swapped");

        expect(startViewTransition).not.toHaveBeenCalled();
    });

    it("applies the update synchronously and returns what it produced", async () => {
        const run = createListingTransition(document);
        let applied = false;

        const outcome = run(() => {
            applied = true;
            return ["listing"];
        });

        expect(applied).toBe(true);
        await expect(outcome).resolves.toEqual(["listing"]);
    });

    it("runs the update even while a modal dialog is open", async () => {
        document.body.innerHTML = "<dialog open></dialog>";
        const run = createListingTransition(document);

        await expect(run(() => "swapped")).resolves.toBe("swapped");
    });

    it("fades in only the cards that were not on the page before", async () => {
        document.body.innerHTML = `<ol>${card("kept")}${card("gone")}</ol>`;
        const kept = document.getElementById("kept")!;
        const run = createListingTransition(document);

        await run(() => {
            document.getElementById("gone")!.remove();
            document.querySelector("ol")!.insertAdjacentHTML("beforeend", card("fresh"));
            expect(document.getElementById("kept")).toBe(kept);
        });

        expect(animated).toEqual(["fresh"]);
    });

    it("skips the fade under prefers-reduced-motion", async () => {
        stubMotion(true);
        document.body.innerHTML = `<ol>${card("old")}</ol>`;
        const run = createListingTransition(document);

        await run(() => {
            document.querySelector("ol")!.insertAdjacentHTML("beforeend", card("fresh"));
        });

        expect(animated).toEqual([]);
    });

    it("tolerates elements without the animations API", async () => {
        Reflect.deleteProperty(HTMLElement.prototype, "animate");
        document.body.innerHTML = `<ol>${card("old")}</ol>`;
        const run = createListingTransition(document);

        await expect(
            run(() => {
                document.querySelector("ol")!.insertAdjacentHTML("beforeend", card("fresh"));
                return "done";
            }),
        ).resolves.toBe("done");
    });

    it("propagates a failing update", async () => {
        const run = createListingTransition(document);
        const boom = new Error("no target for that section");

        await expect(
            run(() => {
                throw boom;
            }),
        ).rejects.toBe(boom);
    });

    it("completes back to back swaps in order", async () => {
        const order: string[] = [];
        const run = createListingTransition(document);

        const results = await Promise.all([
            run(() => (order.push("first"), 1)),
            run(() => (order.push("second"), 2)),
            run(() => (order.push("third"), 3)),
        ]);

        expect(order).toEqual(["first", "second", "third"]);
        expect(results).toEqual([1, 2, 3]);
        expect(startViewTransition).not.toHaveBeenCalled();
    });
});
