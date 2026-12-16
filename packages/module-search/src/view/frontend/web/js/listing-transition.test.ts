// This file is part of the MageObsidian - Search project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createListingTransition } from "MageObsidian_Search::js/listing-transition";

const card = (id: string, extra = ""): string =>
    `<li class="product-item product-item--${id}" id="${id}" ${extra}></li>`;

type Call = { id: string; keyframes: Keyframe[]; options: KeyframeAnimationOptions };

const calls: Call[] = [];
const cancelled: string[] = [];
const positions = new Map<string, { left: number; top: number }>();

const stubAnimate = (): void => {
    Object.defineProperty(HTMLElement.prototype, "animate", {
        configurable: true,
        writable: true,
        value(this: HTMLElement, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
            const id = this.id;
            calls.push({ id, keyframes, options });
            return { cancel: () => cancelled.push(id) };
        },
    });
    Object.defineProperty(HTMLElement.prototype, "getBoundingClientRect", {
        configurable: true,
        writable: true,
        value(this: HTMLElement) {
            const at = positions.get(this.id) ?? { left: 0, top: 0 };
            return { left: at.left, top: at.top, right: at.left, bottom: at.top, width: 0, height: 0, x: at.left, y: at.top };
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
    calls.length = 0;
    cancelled.length = 0;
    positions.clear();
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
    Reflect.deleteProperty(HTMLElement.prototype, "getBoundingClientRect");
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

    it("slides a surviving card from its previous position", async () => {
        document.body.innerHTML = `<ol>${card("a")}</ol>`;
        positions.set("a", { left: 100, top: 200 });
        const run = createListingTransition(document);

        await run(() => positions.set("a", { left: 400, top: 200 }));

        expect(calls).toEqual([
            {
                id: "a",
                keyframes: [{ transform: "translate(-300px, 0px)" }, { transform: "translate(0, 0)" }],
                options: { duration: 280, easing: "cubic-bezier(0.2, 0, 0, 1)" },
            },
        ]);
    });

    it("does not animate a card that stays in place", async () => {
        document.body.innerHTML = `<ol>${card("a")}</ol>`;
        positions.set("a", { left: 100, top: 200 });
        const run = createListingTransition(document);

        await run(() => positions.set("a", { left: 100.5, top: 200 }));

        expect(calls).toEqual([]);
    });

    it("fades and scales in a card that was not on the page before", async () => {
        document.body.innerHTML = `<ol>${card("kept")}${card("gone")}</ol>`;
        const run = createListingTransition(document);

        await run(() => {
            document.getElementById("gone")!.remove();
            document.querySelector("ol")!.insertAdjacentHTML("beforeend", card("fresh"));
        });

        expect(calls).toEqual([
            {
                id: "fresh",
                keyframes: [
                    { opacity: 0, transform: "scale(0.98)" },
                    { opacity: 1, transform: "scale(1)" },
                ],
                options: { duration: 220, easing: "cubic-bezier(0.2, 0, 0, 1)" },
            },
        ]);
    });

    it("matches replaced elements by their product key", async () => {
        document.body.innerHTML = `<ol>${card("a")}</ol>`;
        positions.set("a", { left: 0, top: 0 });
        const run = createListingTransition(document);

        await run(() => {
            document.body.innerHTML = `<ol>${card("a")}</ol>`;
            positions.set("a", { left: 0, top: 50 });
        });

        expect(calls).toHaveLength(1);
        expect(calls[0]!.keyframes[0]).toEqual({ transform: "translate(0px, -50px)" });
    });

    it("skips every animation under prefers-reduced-motion", async () => {
        stubMotion(true);
        document.body.innerHTML = `<ol>${card("old")}</ol>`;
        const run = createListingTransition(document);

        await run(() => {
            document.querySelector("ol")!.insertAdjacentHTML("beforeend", card("fresh"));
        });

        expect(calls).toEqual([]);
    });

    it("skips every animation while a modal dialog is open", async () => {
        document.body.innerHTML = `<dialog open></dialog><ol>${card("old")}</ol>`;
        const run = createListingTransition(document);

        await run(() => {
            document.querySelector("ol")!.insertAdjacentHTML("beforeend", card("fresh"));
        });

        expect(calls).toEqual([]);
    });

    it("cancels running animations before applying a new swap", async () => {
        document.body.innerHTML = `<ol>${card("a")}</ol>`;
        positions.set("a", { left: 0, top: 0 });
        const run = createListingTransition(document);

        await run(() => positions.set("a", { left: 100, top: 0 }));
        await run(() => positions.set("a", { left: 300, top: 0 }));

        expect(cancelled).toEqual(["a"]);
        expect(calls).toHaveLength(2);
        expect(calls[1]!.keyframes[0]).toEqual({ transform: "translate(-200px, 0px)" });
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
