// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ALLOWED_ORIGINS_META, armDeferredScripts, loadDeferredScript, whenReady } from "./deferred-scripts.ts";

const declare = (attributes: string, src = "https://cdn.test/tag.js"): HTMLElement => {
    document.body.innerHTML = `<div data-deferred-script data-src="${src}" ${attributes} hidden></div>`;
    return document.querySelector("[data-deferred-script]") as HTMLElement;
};

const allow = (origins: string): void => {
    document.head.querySelectorAll("meta").forEach((meta) => meta.remove());
    document.head.insertAdjacentHTML("beforeend", `<meta name="${ALLOWED_ORIGINS_META}" content="${origins}">`);
};

const loaded = (): string[] =>
    Array.from(document.head.querySelectorAll("script")).map((script) => script.getAttribute("src") ?? "");

beforeEach(() => {
    window.happyDOM?.setURL("https://shop.test/women.html");
    document.body.innerHTML = "";
    document.head.querySelectorAll("script").forEach((script) => script.remove());
    allow("https://cdn.test https://tags.example");
});

describe("loadDeferredScript", () => {
    it("puts the script in the head, asynchronously", () => {
        const script = loadDeferredScript(declare(""));

        expect(script?.async).toBe(true);
        expect(loaded()).toEqual(["https://cdn.test/tag.js"]);
    });

    it("carries the attributes the declaration asked for", () => {
        const script = loadDeferredScript(declare(`data-attributes='{"crossorigin":"anonymous"}'`));

        expect(script?.getAttribute("crossorigin")).toBe("anonymous");
    });

    it("leaves out an attribute whose value is not text", () => {
        const script = loadDeferredScript(declare(`data-attributes='{"data-version":2,"data-extra":{"a":1}}'`));

        expect(script?.getAttribute("data-version")).toBe("2");
        expect(script?.hasAttribute("data-extra")).toBe(false);
    });

    it("never copies an inline event handler onto the script", () => {
        const script = loadDeferredScript(
            declare(`data-attributes='{"onload":"alert(1)","OnError":"alert(2)","id":"tag"}'`),
        );

        expect(script!.hasAttribute("onload")).toBe(false);
        expect(script!.hasAttribute("onerror")).toBe(false);
        expect(script!.getAttribute("id")).toBe("tag");
    });

    it("loads a script once however often it is asked", () => {
        const element = declare("");

        loadDeferredScript(element);
        loadDeferredScript(element);

        expect(loaded()).toHaveLength(1);
    });

    it("does nothing for a declaration with no source", () => {
        document.body.innerHTML = "<div data-deferred-script></div>";

        expect(loadDeferredScript(document.querySelector("[data-deferred-script]") as HTMLElement)).toBeNull();
        expect(loaded()).toHaveLength(0);
    });

    it("loads a script from the store's own origin", () => {
        allow("");

        loadDeferredScript(declare("", "/static/frontend/tag.js"));

        expect(loaded()).toEqual(["https://shop.test/static/frontend/tag.js"]);
    });

    it("refuses a script from an origin nobody allowed", () => {
        expect(loadDeferredScript(declare("", "https://evil.test/steal.js"))).toBeNull();
        expect(loaded()).toHaveLength(0);
    });

    it.each(["javascript:alert(1)", "data:text/javascript,alert(1)", "//evil.test/x.js"])(
        "refuses %s",
        (src) => {
            expect(loadDeferredScript(declare("", src))).toBeNull();
            expect(loaded()).toHaveLength(0);
        },
    );

    it("ignores an allow list declared outside the head", () => {
        allow("");
        document.body.innerHTML = `<meta name="${ALLOWED_ORIGINS_META}" content="https://evil.test"><div data-deferred-script data-src="https://evil.test/x.js"></div>`;

        expect(loadDeferredScript(document.querySelector("[data-deferred-script]") as HTMLElement)).toBeNull();
        expect(loaded()).toHaveLength(0);
    });

    it("survives attributes that are not readable", () => {
        expect(() => loadDeferredScript(declare(`data-attributes="{oops"`))).not.toThrow();
        expect(loaded()).toHaveLength(1);
    });
});

describe("armDeferredScripts", () => {
    /**
     * The whole point: nothing third-party is on the critical path, so the
     * budget the storefront was measured against is the budget it keeps.
     */
    it("loads nothing until the shopper does something", () => {
        declare("");

        armDeferredScripts(document, window);

        expect(loaded()).toHaveLength(0);

        window.dispatchEvent(new Event("pointerdown"));

        expect(loaded()).toEqual(["https://cdn.test/tag.js"]);
    });

    it("answers any of the signals a real visitor produces", () => {
        for (const signal of ["keydown", "touchstart", "wheel", "scroll"]) {
            document.head.querySelectorAll("script").forEach((script) => script.remove());
            declare("");
            armDeferredScripts(document, window);

            window.dispatchEvent(new Event(signal));

            expect(loaded(), `nothing loaded on ${signal}`).toHaveLength(1);
        }
    });

    // A bypass has to be a visible decision, not an omission.
    it("loads a declared bypass straight away", () => {
        declare('data-until="now" data-reason="a purchase that waits is never reported"');

        armDeferredScripts(document, window);

        expect(loaded()).toEqual(["https://cdn.test/tag.js"]);
    });

    it("loads an idle declaration without waiting for the shopper", () => {
        vi.useFakeTimers();
        declare('data-until="idle"');

        armDeferredScripts(document, window);
        vi.runAllTimers();

        expect(loaded()).toHaveLength(1);
        vi.useRealTimers();
    });

    it("arms a declaration once", () => {
        declare("");

        armDeferredScripts(document, window);
        armDeferredScripts(document, window);
        window.dispatchEvent(new Event("pointerdown"));

        expect(loaded()).toHaveLength(1);
    });
});

describe("whenReady", () => {
    // The primitive a caller that composes its own URL schedules through, so the
    // waiting is written once.
    it("holds the caller until the shopper does something", () => {
        const run = vi.fn();

        whenReady("interaction", run, window);
        expect(run).not.toHaveBeenCalled();

        window.dispatchEvent(new Event("keydown"));
        expect(run).toHaveBeenCalledTimes(1);
    });

    it("runs a declared bypass immediately", () => {
        const run = vi.fn();

        whenReady("now", run, window);

        expect(run).toHaveBeenCalledTimes(1);
    });

    it("runs an idle caller without an interaction", () => {
        vi.useFakeTimers();
        const run = vi.fn();

        whenReady("idle", run, window);
        vi.runAllTimers();

        expect(run).toHaveBeenCalledTimes(1);
        vi.useRealTimers();
    });
});
