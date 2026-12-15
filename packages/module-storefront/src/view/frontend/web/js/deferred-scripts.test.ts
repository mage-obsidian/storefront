// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { beforeEach, describe, expect, it, vi } from "vitest";
import { armDeferredScripts, loadDeferredScript, whenReady } from "./deferred-scripts.ts";

const declare = (attributes: string, src = "https://cdn.test/tag.js"): HTMLElement => {
    document.body.innerHTML = `<div data-deferred-script data-src="${src}" ${attributes} hidden></div>`;
    return document.querySelector("[data-deferred-script]") as HTMLElement;
};

const loaded = (): string[] =>
    Array.from(document.head.querySelectorAll("script")).map((script) => script.getAttribute("src") ?? "");

beforeEach(() => {
    window.happyDOM?.setURL("https://shop.test/women.html");
    document.body.innerHTML = "";
    document.head.querySelectorAll("script").forEach((script) => script.remove());
});

describe("loadDeferredScript", () => {
    it("puts the script in the head, asynchronously", () => {
        const script = loadDeferredScript(declare(""));

        expect(script?.async).toBe(true);
        expect(loaded()).toEqual(["https://cdn.test/tag.js"]);
    });

    it("carries the attributes the declaration asked for", () => {
        const script = loadDeferredScript(declare(`data-attributes='{"data-tag-id":"gtm-1"}'`));

        expect(script?.getAttribute("data-tag-id")).toBe("gtm-1");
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

    it("blocks reserved script execution attributes regardless of casing", () => {
        const script = loadDeferredScript(
            declare(
                `data-attributes='{"src":"javascript:alert(1)","SRC":"https://evil.test/x.js","type":"module","Type":"importmap","nomodule":"","NoModule":"true","integrity":"sha256-bad","Integrity":"sha384-bad","crossorigin":"use-credentials","CrossOrigin":"anonymous","data-client":"ok"}'`,
            ),
        );

        expect(script!.getAttribute("src")).toBe("https://cdn.test/tag.js");
        expect(script!.hasAttribute("type")).toBe(false);
        expect(script!.hasAttribute("nomodule")).toBe(false);
        expect(script!.hasAttribute("integrity")).toBe(false);
        expect(script!.hasAttribute("crossorigin")).toBe(false);
        expect(script!.getAttribute("data-client")).toBe("ok");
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
        loadDeferredScript(declare("", "/static/frontend/tag.js"));

        expect(loaded()).toEqual(["https://shop.test/static/frontend/tag.js"]);
    });

    it.each(["https://tags.example/gtm.js", "http://tags.example/gtm.js", "//tags.example/gtm.js"])(
        "loads %s, a script the store declared on another host",
        (src) => {
            loadDeferredScript(declare("", src));

            expect(loaded()).toEqual([new URL(src, "https://shop.test/").href]);
        },
    );

    it.each([
        "javascript:alert(1)",
        "JavaScript:alert(1)",
        "data:text/javascript,alert(1)",
        "blob:https://shop.test/1234",
        "file:///etc/passwd",
        "vbscript:msgbox(1)",
    ])("refuses %s", (src) => {
        expect(loadDeferredScript(declare("", src))).toBeNull();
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
