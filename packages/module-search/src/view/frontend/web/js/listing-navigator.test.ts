// This file is part of the MageObsidian - Search project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import events from "MageObsidian_ModernFrontend::js/events";
import { listingEvent } from "MageObsidian_Storefront::js/listing-events";
import { PROGRESS_FINISH, PROGRESS_START } from "MageObsidian_Storefront::js/progress-events";
import { MutationPhase } from "mage-obsidian/runtime/mutationEvent.ts";
import {
    bindListingNavigator,
    readConfig,
    type NavigatorConfig,
    type NavigatorDeps,
} from "MageObsidian_Search::js/listing-navigator";

const PAGE = "https://shop.test/men/tops-men.html";
const CONFIG: NavigatorConfig = {
    parameter: "obsidian_fragment",
    attribute: "data-obsidian-section",
    paths: ["/men/tops-men.html"],
};

const LISTING = `
    <div data-obsidian-section="filters">
        <a id="filter" href="${PAGE}?color=59">Blue</a>
    </div>
    <div data-obsidian-section="listing">
        <a id="page-two" href="${PAGE}?p=2">2</a>
        <a id="product" href="https://shop.test/some-product.html">A product</a>
        <select id="sorter" data-nav-select>
            <option value="${PAGE}?product_list_order=price" selected></option>
        </select>
    </div>`;

const jsonResponse = (body: unknown, ok = true, status = 200) =>
    ({
        ok,
        status,
        headers: { get: () => "application/json" },
        json: async () => body,
    }) as unknown as Response;

const sections = { listing: '<div data-obsidian-section="listing">fresh listing</div>' };

interface Harness {
    fetch: ReturnType<typeof vi.fn>;
    pushState: ReturnType<typeof vi.fn>;
    assign: ReturnType<typeof vi.fn>;
    teardown: () => void;
}

const mount = (
    response: unknown = jsonResponse({ sections }),
    extra: Partial<NavigatorDeps> = {},
): Harness => {
    const fetchMock = vi.fn().mockResolvedValue(response);
    const pushState = vi.fn();
    const assign = vi.fn();

    const teardown = bindListingNavigator(CONFIG, {
        fetch: fetchMock as unknown as typeof fetch,
        history: { pushState },
        location: { href: PAGE, assign },
        ...extra,
    });

    return { fetch: fetchMock, pushState, assign, teardown };
};

const click = (id: string, init: MouseEventInit = {}): void => {
    document
        .getElementById(id)!
        .dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...init }));
};

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe("readConfig", () => {
    beforeEach(() => {
        document.body.innerHTML = "";
    });

    it("returns nothing when the page did not boot the navigator", () => {
        expect(readConfig()).toBeNull();
    });

    it("reads the names PHP published", () => {
        document.body.innerHTML =
            '<div data-obsidian-listing data-parameter="obsidian_fragment"' +
            ' data-attribute="data-obsidian-section" data-paths="/men/tops-men.html"></div>';

        expect(readConfig()).toEqual(CONFIG);
    });

    it("returns nothing when the server published no listing path", () => {
        document.body.innerHTML =
            '<div data-obsidian-listing data-parameter="obsidian_fragment"' +
            ' data-attribute="data-obsidian-section" data-paths=""></div>';

        expect(readConfig()).toBeNull();
    });
});

describe("bindListingNavigator", () => {
    let harness: Harness;

    beforeEach(() => {
        events.reset();
        document.body.innerHTML = LISTING;
        document.adoptedStyleSheets = [];
    });

    const teardown = (): void => harness?.teardown();

    it("asks for the fragment with a canonical query and swaps the sections in", async () => {
        harness = mount();

        click("filter");
        await settle();

        expect(harness.fetch).toHaveBeenCalledTimes(1);
        expect(harness.fetch.mock.calls[0][0]).toBe(
            `${PAGE}?color=59&obsidian_fragment=1`,
        );
        expect(document.querySelector('[data-obsidian-section="listing"]')?.textContent)
            .toBe("fresh listing");
        expect(harness.pushState).toHaveBeenCalledWith({}, "", `${PAGE}?color=59`);
        teardown();
    });

    it("republishes the styles the fragment carries so the policy cannot refuse them", async () => {
        harness = mount(
            jsonResponse({
                sections: {
                    listing:
                        '<div data-obsidian-section="listing">' +
                        "<style>.product-item--1594{view-transition-name: product-1594}</style>" +
                        "fresh listing</div>",
                },
            }),
        );

        click("page-two");
        await settle();

        expect(document.querySelectorAll("style")).toHaveLength(0);
        expect(
            document.adoptedStyleSheets
                .flatMap((sheet) => Array.from(sheet.cssRules).map((rule) => rule.cssText))
                .join(""),
        ).toContain("product-item--1594");
        teardown();
    });

    it("lifts the styles before the fragment reaches the document, so the policy never sees them", async () => {
        const adopt = vi.fn().mockImplementation((root: ParentNode) => {
            expect(root.querySelector('[data-obsidian-section="listing"]')?.isConnected).toBe(false);
            return 0;
        });
        harness = mount(
            jsonResponse({
                sections: {
                    listing:
                        '<div data-obsidian-section="listing">' +
                        "<style>.a{color:red}</style>fresh listing</div>",
                },
            }),
            { styles: { adopt } },
        );

        click("page-two");
        await settle();

        expect(adopt).toHaveBeenCalledTimes(1);
        expect(adopt.mock.calls[0][1]).toBe("listing");
        expect(document.querySelector('[data-obsidian-section="listing"]')?.textContent)
            .toContain("fresh listing");
        teardown();
    });

    it("sorts the query so one set of filters is one cache object", async () => {
        harness = mount();
        document.getElementById("filter")!.setAttribute("href", `${PAGE}?p=2&color=59`);

        click("filter");
        await settle();

        expect(harness.fetch.mock.calls[0][0]).toBe(`${PAGE}?color=59&obsidian_fragment=1&p=2`);
        teardown();
    });

    it("announces the exchange", async () => {
        harness = mount();

        click("page-two");
        await settle();

        expect(events.recorded(listingEvent(MutationPhase.Before))).toHaveLength(1);
        expect(events.recorded(listingEvent(MutationPhase.After))).toEqual([
            expect.objectContaining({ url: `${PAGE}?p=2`, result: ["listing"] }),
        ]);
        teardown();
    });

    it("follows a control pointing at another declared listing path", async () => {
        harness = mount();
        const other = "https://shop.test/catalogsearch/result/index/?q=jacket";
        document.getElementById("filter")!.setAttribute("href", other);
        harness.teardown();
        harness = {
            ...harness,
            teardown: bindListingNavigator(
                { ...CONFIG, paths: [...CONFIG.paths, "/catalogsearch/result/index/"] },
                {
                    fetch: harness.fetch as unknown as typeof fetch,
                    history: { pushState: harness.pushState },
                    location: { href: PAGE, assign: harness.assign },
                },
            ),
        };

        click("filter");
        await settle();

        expect(harness.fetch.mock.calls[0][0]).toBe(
            "https://shop.test/catalogsearch/result/index/?obsidian_fragment=1&q=jacket",
        );
        teardown();
    });

    it("leaves a product link alone: it goes somewhere else", async () => {
        harness = mount();

        click("product");
        await settle();

        expect(harness.fetch).not.toHaveBeenCalled();
        teardown();
    });

    it("leaves a link to another origin alone even when it names a listing path", async () => {
        document.body.innerHTML =
            '<div data-obsidian-section="listing">' +
            '<a id="foreign" href="https://evil.test/men/tops-men.html?color=59">Blue</a>' +
            '<select id="foreign-sorter" data-nav-select>' +
            '<option value="https://evil.test/men/tops-men.html?p=2" selected></option></select></div>';
        harness = mount();

        click("foreign");
        document.getElementById("foreign-sorter")!.dispatchEvent(new Event("change", { bubbles: true }));
        await settle();

        expect(harness.fetch).not.toHaveBeenCalled();
        expect(document.querySelector('[data-obsidian-section="listing"]')!.textContent).toBe("Blue");
        teardown();
    });

    it("leaves a modified click alone so open-in-new-tab keeps working", async () => {
        harness = mount();

        click("page-two", { metaKey: true });
        await settle();

        expect(harness.fetch).not.toHaveBeenCalled();
        teardown();
    });

    it("takes over the sort select before the shared enhancer navigates", async () => {
        harness = mount();
        const select = document.getElementById("sorter") as HTMLSelectElement;
        const enhancer = vi.fn();
        select.addEventListener("change", enhancer);

        select.dispatchEvent(new Event("change", { bubbles: true }));
        await settle();

        expect(enhancer).not.toHaveBeenCalled();
        expect(harness.fetch.mock.calls[0][0]).toBe(
            `${PAGE}?obsidian_fragment=1&product_list_order=price`,
        );
        teardown();
    });

    it("falls back to a full navigation when the endpoint fails", async () => {
        harness = mount(jsonResponse({ error: true }, false, 500));

        click("page-two");
        await settle();

        expect(harness.assign).toHaveBeenCalledWith(`${PAGE}?p=2`);
        expect(harness.pushState).not.toHaveBeenCalled();
        expect(events.recorded(listingEvent(MutationPhase.Failed))).toHaveLength(1);
        teardown();
    });

    it("treats an answer that is not an object as a failure", async () => {
        harness = mount(jsonResponse(null));

        click("page-two");
        await settle();

        expect(harness.assign).toHaveBeenCalledWith(`${PAGE}?p=2`);
        expect(events.recorded(listingEvent(MutationPhase.Failed))).toHaveLength(1);
        teardown();
    });

    it("accepts an answer whose sections arrive as the empty list PHP sends", async () => {
        harness = mount(jsonResponse({ sections: [] }));

        click("page-two");
        await settle();

        expect(harness.pushState).toHaveBeenCalledWith({}, "", `${PAGE}?p=2`);
        expect(events.recorded(listingEvent(MutationPhase.Failed))).toHaveLength(0);
        teardown();
    });

    it("swaps nothing at all when one section has no target in the page", async () => {
        harness = mount(
            jsonResponse({ sections: { ...sections, ghost: "<div>nowhere</div>" } }),
        );

        click("page-two");
        await settle();

        expect(document.querySelector('[data-obsidian-section="listing"]')?.textContent)
            .not.toBe("fresh listing");
        expect(harness.assign).toHaveBeenCalledWith(`${PAGE}?p=2`);
        teardown();
    });

    it("discards a slow answer that a newer click already replaced", async () => {
        let releaseFirst: (value: Response) => void = () => {};
        const first = new Promise<Response>((resolve) => {
            releaseFirst = resolve;
        });
        const fetchMock = vi
            .fn()
            .mockReturnValueOnce(first)
            .mockResolvedValueOnce(
                jsonResponse({ sections: { listing: '<div data-obsidian-section="listing">second</div>' } }),
            );
        const pushState = vi.fn();
        harness = {
            fetch: fetchMock,
            pushState,
            assign: vi.fn(),
            teardown: bindListingNavigator(CONFIG, {
                fetch: fetchMock as unknown as typeof fetch,
                history: { pushState },
                location: { href: PAGE, assign: vi.fn() },
            }),
        };

        click("filter");
        click("page-two");
        await settle();
        releaseFirst(jsonResponse({ sections }));
        await settle();

        expect(document.querySelector('[data-obsidian-section="listing"]')?.textContent).toBe("second");
        expect(pushState).toHaveBeenCalledTimes(1);
        teardown();
    });

    it("runs the swap through the runner and pushes only once it applied", async () => {
        const order: string[] = [];
        const pushState = vi.fn(() => order.push("push"));
        const transition = vi.fn(async (update: () => unknown) => {
            order.push("open");
            const outcome = update();
            order.push("close");
            return outcome;
        });
        harness = mount(jsonResponse({ sections }), {
            history: { pushState },
            transition: transition as never,
        });

        click("filter");
        await settle();

        expect(order).toEqual(["open", "close", "push"]);
        teardown();
    });

    describe("top progress bar", () => {
        afterEach(() => teardown());

        const track = (): { log: string[]; stop: () => void } => {
            const log: string[] = [];
            const onStart = (): number => log.push("start");
            const onFinish = (): number => log.push("finish");
            window.addEventListener(PROGRESS_START, onStart);
            window.addEventListener(PROGRESS_FINISH, onFinish);

            return {
                log,
                stop: () => {
                    window.removeEventListener(PROGRESS_START, onStart);
                    window.removeEventListener(PROGRESS_FINISH, onFinish);
                },
            };
        };

        it.each([
            ["a sidebar filter", () => click("filter")],
            ["pagination", () => click("page-two")],
            [
                "the sort select",
                () => {
                    const select = document.getElementById("sorter") as HTMLSelectElement;
                    select.dispatchEvent(new Event("change", { bubbles: true }));
                },
            ],
        ])("starts on %s and finishes once the swap is done", async (_label, act) => {
            const progress = track();
            harness = mount();

            act();
            expect(progress.log).toEqual(["start"]);
            await settle();

            expect(progress.log).toEqual(["start", "finish"]);
            progress.stop();
        });

        it("starts on popstate and finishes after it", async () => {
            const progress = track();
            harness = mount();

            window.dispatchEvent(new PopStateEvent("popstate"));
            expect(progress.log).toEqual(["start"]);
            await settle();

            expect(progress.log).toEqual(["start", "finish"]);
            progress.stop();
        });

        it("finishes when the endpoint fails", async () => {
            const progress = track();
            harness = mount(jsonResponse({}, false, 500));

            click("filter");
            await settle();

            expect(progress.log).toEqual(["start", "finish"]);
            progress.stop();
        });

        it("finishes when the request is rejected", async () => {
            const progress = track();
            harness = mount();
            harness.fetch.mockRejectedValueOnce(new DOMException("aborted", "AbortError"));

            click("filter");
            await settle();

            expect(progress.log).toEqual(["start", "finish"]);
            progress.stop();
        });

        it("keeps the bar pending until the newest of two quick clicks is done", async () => {
            let pending = 0;
            const onStart = (): number => ++pending;
            const onFinish = (): number => --pending;
            window.addEventListener(PROGRESS_START, onStart);
            window.addEventListener(PROGRESS_FINISH, onFinish);

            let releaseFirst: (value: Response) => void = () => {};
            const first = new Promise<Response>((resolve) => {
                releaseFirst = resolve;
            });
            const second = new Promise<Response>(() => {});
            const fetchMock = vi.fn().mockReturnValueOnce(first).mockReturnValueOnce(second);
            harness = {
                fetch: fetchMock,
                pushState: vi.fn(),
                assign: vi.fn(),
                teardown: bindListingNavigator(CONFIG, {
                    fetch: fetchMock as unknown as typeof fetch,
                    history: { pushState: vi.fn() },
                    location: { href: PAGE, assign: vi.fn() },
                }),
            };

            click("filter");
            click("page-two");
            expect(pending).toBe(2);

            releaseFirst(jsonResponse({ sections }));
            await settle();

            expect(pending).toBe(1);
            window.removeEventListener(PROGRESS_START, onStart);
            window.removeEventListener(PROGRESS_FINISH, onFinish);
        });

        it("leaves the busy state of the grid untouched", async () => {
            harness = mount();

            click("filter");
            expect(document.querySelector('[data-obsidian-section="listing"]')?.getAttribute("aria-busy")).toBe("true");
            await settle();

            expect(document.querySelector('[data-obsidian-section="listing"]')?.hasAttribute("aria-busy")).toBe(false);
        });

        it("stays silent for a product link", async () => {
            const progress = track();
            harness = mount();

            click("product");
            await settle();

            expect(progress.log).toEqual([]);
            progress.stop();
        });
    });
});
