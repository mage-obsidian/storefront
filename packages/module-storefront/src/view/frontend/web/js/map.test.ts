// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { beforeEach, describe, expect, it } from "vitest";
import {
    boundsOf,
    directionsUrl,
    embedUrl,
    enhanceMap,
    enhanceMaps,
    locationsOf,
    mountPinMap,
    PIN_SELECT_EVENT,
    projectPins,
    usablePins,
    type MapPin,
} from "./map.ts";

const LOCATION = {
    position: { latitude: "-34.6037", longitude: "-58.3816" },
    location_name: "Obsidian Buenos Aires",
    address: "Av. Corrientes 1234",
    phone: "+54 11 5555 5555",
};

const build = (locations: unknown = [LOCATION], extra = ""): HTMLElement => {
    const attribute = JSON.stringify(locations).replace(/"/g, "&quot;");
    document.body.innerHTML = `<div data-content-type="map" data-locations="${attribute}" ${extra}></div>`;
    return document.querySelector<HTMLElement>('[data-content-type="map"]')!;
};

beforeEach(() => {
    document.body.innerHTML = "";
});

describe("locationsOf", () => {
    it("reads what the author pinned", () => {
        expect(locationsOf(build())).toEqual([
            {
                latitude: -34.6037,
                longitude: -58.3816,
                name: "Obsidian Buenos Aires",
                address: "Av. Corrientes 1234",
                phone: "+54 11 5555 5555",
            },
        ]);
    });

    it("reads nothing out of an empty, malformed or missing attribute", () => {
        expect(locationsOf(build([]))).toEqual([]);
        document.body.innerHTML = '<div data-content-type="map" data-locations="{"></div>';
        expect(locationsOf(document.querySelector("[data-content-type]")!)).toEqual([]);
        document.body.innerHTML = '<div data-content-type="map"></div>';
        expect(locationsOf(document.querySelector("[data-content-type]")!)).toEqual([]);
    });

    it("reads coordinates and a phone that arrive as numbers", () => {
        expect(locationsOf(build([null, { position: { latitude: -34.6, longitude: -58.38 }, location_name: " Obsidian ", phone: 5555 }]))).toEqual([
            { latitude: -34.6, longitude: -58.38, name: "Obsidian", address: "", phone: "5555" },
        ]);
    });

    it("drops a pin with no usable coordinates", () => {
        expect(locationsOf(build([{ position: { latitude: "x", longitude: "y" } }]))).toEqual([]);
    });

    it("tolerates a pin the author left half filled", () => {
        expect(locationsOf(build([{ position: { latitude: "1", longitude: "2" } }]))).toEqual([
            { latitude: 1, longitude: 2, name: "", address: "", phone: "" },
        ]);
    });
});

describe("embedUrl", () => {
    const location = { latitude: 1, longitude: 2, name: "", address: "", phone: "" };

    it("centres the provider's map on the author's pin", () => {
        expect(embedUrl(location, "KEY")).toBe(
            "https://www.google.com/maps/embed/v1/place?key=KEY&q=1%2C2",
        );
    });

    it("has no url to offer when no provider is configured", () => {
        expect(embedUrl(location, "")).toBeNull();
        expect(embedUrl(location, "   ")).toBeNull();
    });

    it("points a link at the pin without asking the provider for anything", () => {
        expect(directionsUrl(location)).toBe("https://www.google.com/maps/search/?api=1&query=1,2");
    });
});

describe("enhanceMap", () => {
    it("says where the place is without loading anything from a third party", () => {
        const root = build();

        enhanceMap(root, window, { apiKey: "KEY" });

        expect(root.querySelector("[data-map-name]")?.textContent).toBe("Obsidian Buenos Aires");
        expect(root.querySelector("[data-map-address]")?.textContent).toBe("Av. Corrientes 1234");
        expect(root.querySelector("[data-map-phone]")?.textContent).toBe("+54 11 5555 5555");
        expect(root.querySelector("iframe")).toBeNull();
        expect(root.querySelector("script")).toBeNull();
        expect(root.getAttribute("data-map-state")).toBe("summary");
    });

    it("loads the provider's map only once the visitor asks for it", () => {
        const root = build();
        enhanceMap(root, window, { apiKey: "KEY" });

        expect(root.querySelector("iframe")).toBeNull();
        root.querySelector<HTMLButtonElement>("[data-map-request]")!.click();

        const frame = root.querySelector("iframe")!;
        expect(frame.getAttribute("src")).toContain("maps/embed/v1/place");
        expect(frame.getAttribute("src")).toContain("q=-34.6037%2C-58.3816");
        expect(root.getAttribute("data-map-state")).toBe("interactive");
    });

    it("still names the place when no provider is configured", () => {
        const root = build();

        enhanceMap(root, window, { apiKey: "" });

        expect(root.querySelector("[data-map-name]")?.textContent).toBe("Obsidian Buenos Aires");
        expect(root.querySelector("[data-map-request]")).toBeNull();
        expect(root.querySelector("[data-map-directions]")?.getAttribute("href")).toBe(
            "https://www.google.com/maps/search/?api=1&query=-34.6037,-58.3816",
        );
    });

    it("takes the key off the markup when the caller passes none", () => {
        const root = build([LOCATION], 'data-map-api-key="FROM-MARKUP"');

        enhanceMap(root, window);
        root.querySelector<HTMLButtonElement>("[data-map-request]")!.click();

        expect(root.querySelector("iframe")!.getAttribute("src")).toContain("key=FROM-MARKUP");
    });

    it("does nothing to a map the author pinned nothing on", () => {
        const root = build([]);

        expect(enhanceMap(root, window, { apiKey: "KEY" })).toBe(false);
        expect(root.getAttribute("data-map-state")).toBeNull();
        expect(root.children).toHaveLength(0);
    });

    it("enhances a given map only once", () => {
        const root = build();

        expect(enhanceMap(root, window, { apiKey: "KEY" })).toBe(true);
        expect(enhanceMap(root, window, { apiKey: "KEY" })).toBe(false);
        expect(root.querySelectorAll("[data-map-summary]")).toHaveLength(1);
    });

    it("takes the words it shows from the caller", () => {
        const root = build();

        enhanceMap(root, window, {
            apiKey: "KEY",
            labels: { show: "Ver el mapa", directions: "Cómo llegar" },
        });

        expect(root.querySelector("[data-map-request]")?.textContent).toBe("Ver el mapa");
        expect(root.querySelector("[data-map-directions]")?.textContent).toBe("Cómo llegar");
    });
});

describe("enhanceMaps", () => {
    it("finds every map on the page", () => {
        const attribute = JSON.stringify([LOCATION]).replace(/"/g, "&quot;");
        document.body.innerHTML =
            `<div data-content-type="map" data-locations="${attribute}"></div>` +
            `<div data-content-type="map" data-locations="[]"></div>` +
            `<div data-content-type="map" data-locations="${attribute}"></div>`;

        enhanceMaps(document, window, { apiKey: "KEY" });

        expect(document.querySelectorAll("[data-map-state]")).toHaveLength(2);
    });
});

const AUSTIN: MapPin = { id: "austin", latitude: 30.27, longitude: -97.74, label: "Austin Studio" };
const HOUSTON: MapPin = { id: "houston", latitude: 29.76, longitude: -95.37, label: "Houston Depot" };
const DALLAS: MapPin = { id: "dallas", latitude: 32.78, longitude: -96.8, label: "Dallas Yard" };

const stage = (): HTMLElement => {
    document.body.innerHTML = '<div id="stage"></div>';
    return document.getElementById("stage")!;
};

const pinOf = (root: HTMLElement, id: string): SVGGElement =>
    root.querySelector<SVGGElement>(`[data-map-pin][data-pin-id="${id}"]`)!;

describe("usablePins", () => {
    it("keeps the pins that can be drawn", () => {
        expect(usablePins([AUSTIN, HOUSTON])).toEqual([AUSTIN, HOUSTON]);
    });

    it("drops pins without an id, with unusable coordinates, or already seen", () => {
        const pins = [
            { ...AUSTIN, id: "" },
            { ...AUSTIN, id: "nan", latitude: Number.NaN },
            { ...AUSTIN, id: "far", latitude: 91 },
            { ...AUSTIN, id: "wide", longitude: -181 },
            HOUSTON,
            { ...DALLAS, id: "houston" },
        ];

        expect(usablePins(pins)).toEqual([HOUSTON]);
    });
});

describe("boundsOf", () => {
    it("wraps every pin", () => {
        expect(boundsOf([AUSTIN, HOUSTON, DALLAS])).toEqual({ south: 29.76, west: -97.74, north: 32.78, east: -95.37 });
    });

    it("collapses to the pin when there is one", () => {
        expect(boundsOf([AUSTIN])).toEqual({ south: 30.27, west: -97.74, north: 30.27, east: -97.74 });
    });

    it("has nothing to wrap without usable pins", () => {
        expect(boundsOf([])).toBeNull();
        expect(boundsOf([{ ...AUSTIN, latitude: Number.NaN }])).toBeNull();
    });
});

describe("projectPins", () => {
    it("puts a lone pin in the middle", () => {
        expect(projectPins([AUSTIN])).toEqual([{ id: "austin", x: 50, y: 50 }]);
    });

    it("fits every pin inside the padded frame", () => {
        for (const { x, y } of projectPins([AUSTIN, HOUSTON, DALLAS])) {
            expect(x).toBeGreaterThanOrEqual(12);
            expect(x).toBeLessThanOrEqual(88);
            expect(y).toBeGreaterThanOrEqual(12);
            expect(y).toBeLessThanOrEqual(88);
        }
    });

    it("touches the padding on the longest side", () => {
        const [west, east] = projectPins([AUSTIN, HOUSTON]);

        expect(west.x).toBe(12);
        expect(east.x).toBe(88);
    });

    it("draws north above south and west left of east", () => {
        const byId = Object.fromEntries(projectPins([AUSTIN, HOUSTON, DALLAS]).map((pin) => [pin.id, pin]));

        expect(byId.dallas.y).toBeLessThan(byId.austin.y);
        expect(byId.austin.y).toBeLessThan(byId.houston.y);
        expect(byId.austin.x).toBeLessThan(byId.houston.x);
    });

    it("keeps pins that share a meridian on one vertical line", () => {
        const pins = projectPins([AUSTIN, { ...HOUSTON, longitude: AUSTIN.longitude }]);

        expect(pins[0].x).toBe(50);
        expect(pins[1].x).toBe(50);
        expect(pins[0].y).not.toBe(pins[1].y);
    });

    it("projects nothing without usable pins", () => {
        expect(projectPins([])).toEqual([]);
    });
});

describe("mountPinMap", () => {
    it("draws one focusable button for every pin", () => {
        const root = stage();

        mountPinMap(root, [AUSTIN, HOUSTON, DALLAS], { title: "Pickup map" });

        const svg = root.querySelector("svg")!;
        expect(svg.getAttribute("aria-label")).toBe("Pickup map");
        expect(root.getAttribute("data-map-state")).toBe("pins");
        expect(root.querySelectorAll("[data-map-pin]")).toHaveLength(3);
        const pin = pinOf(root, "houston");
        expect(pin.getAttribute("role")).toBe("button");
        expect(pin.getAttribute("tabindex")).toBe("0");
        expect(pin.getAttribute("aria-label")).toBe("Houston Depot");
        expect(pin.getAttribute("transform")).toMatch(/^translate\(\d/);
    });

    it("never writes an inline style or loads anything from a third party", () => {
        const root = stage();
        const controller = mountPinMap(root, [AUSTIN, HOUSTON, DALLAS]);
        controller.select("houston");

        expect(root.querySelectorAll("[style]")).toHaveLength(0);
        expect(root.querySelector("iframe")).toBeNull();
        expect(root.querySelector("script")).toBeNull();
        expect(root.innerHTML).not.toContain("style=");
    });

    it("tells the caller which pin the visitor clicked", () => {
        const root = stage();
        const picked: string[] = [];
        const controller = mountPinMap(root, [AUSTIN, HOUSTON], { onSelect: (id) => picked.push(id) });

        pinOf(root, "houston").dispatchEvent(new MouseEvent("click", { bubbles: true }));

        expect(picked).toEqual(["houston"]);
        expect(controller.selectedId()).toBe("houston");
        expect(pinOf(root, "houston").getAttribute("aria-pressed")).toBe("true");
        expect(pinOf(root, "austin").getAttribute("aria-pressed")).toBe("false");
        expect(root.getAttribute("data-map-selected")).toBe("houston");
    });

    it("announces the choice on the root for anyone listening", () => {
        const root = stage();
        const heard: string[] = [];
        document.body.addEventListener(PIN_SELECT_EVENT, (event) => heard.push((event as CustomEvent).detail.id));
        mountPinMap(root, [AUSTIN, HOUSTON]);

        pinOf(root, "austin").dispatchEvent(new MouseEvent("click", { bubbles: true }));

        expect(heard).toEqual(["austin"]);
    });

    it("answers the keyboard like a click", () => {
        const root = stage();
        const picked: string[] = [];
        mountPinMap(root, [AUSTIN, HOUSTON], { onSelect: (id) => picked.push(id) });

        pinOf(root, "austin").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
        pinOf(root, "houston").dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
        pinOf(root, "houston").dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true }));

        expect(picked).toEqual(["austin", "houston"]);
    });

    it("follows a card without calling the caller back", () => {
        const root = stage();
        const picked: string[] = [];
        const controller = mountPinMap(root, [AUSTIN, HOUSTON], { onSelect: (id) => picked.push(id) });

        controller.select("houston");

        expect(picked).toEqual([]);
        expect(pinOf(root, "houston").hasAttribute("data-selected")).toBe(true);
        expect(pinOf(root, "austin").hasAttribute("data-selected")).toBe(false);
        expect(pinOf(root, "houston").querySelector("circle")!.getAttribute("r")).toBe("5");
        expect(pinOf(root, "austin").querySelector("circle")!.getAttribute("r")).toBe("3");
    });

    it("moves the selection from one card to another and lets it go", () => {
        const root = stage();
        const controller = mountPinMap(root, [AUSTIN, HOUSTON]);

        controller.select("austin");
        controller.select("houston");
        expect(controller.selectedId()).toBe("houston");
        expect(root.querySelectorAll("[data-selected]")).toHaveLength(1);

        controller.select(null);
        expect(controller.selectedId()).toBeNull();
        expect(root.querySelectorAll("[data-selected]")).toHaveLength(0);
        expect(root.getAttribute("data-map-selected")).toBe("");
    });

    it("ignores a selection for a pin it does not have", () => {
        const root = stage();
        const controller = mountPinMap(root, [AUSTIN]);

        controller.select("nowhere");

        expect(controller.selectedId()).toBeNull();
    });

    it("starts with the pin marked selected", () => {
        const root = stage();

        const controller = mountPinMap(root, [AUSTIN, { ...HOUSTON, selected: true }]);

        expect(controller.selectedId()).toBe("houston");
        expect(pinOf(root, "houston").hasAttribute("data-selected")).toBe(true);
    });

    it("redraws for a new list and keeps the selection when the pin is still there", () => {
        const root = stage();
        const controller = mountPinMap(root, [AUSTIN, HOUSTON]);
        controller.select("houston");

        controller.update([HOUSTON, DALLAS]);

        expect(root.querySelectorAll("[data-map-pin]")).toHaveLength(2);
        expect(pinOf(root, "austin")).toBeNull();
        expect(controller.selectedId()).toBe("houston");
        expect(pinOf(root, "houston").hasAttribute("data-selected")).toBe(true);
    });

    it("drops the selection when its pin went away", () => {
        const root = stage();
        const controller = mountPinMap(root, [AUSTIN, HOUSTON]);
        controller.select("austin");

        controller.update([HOUSTON]);

        expect(controller.selectedId()).toBeNull();
    });

    it("draws nothing for an empty list", () => {
        const root = stage();

        const controller = mountPinMap(root, []);

        expect(root.querySelectorAll("[data-map-pin]")).toHaveLength(0);
        expect(controller.selectedId()).toBeNull();
    });

    it("clears everything it drew when it is torn down", () => {
        const root = stage();
        const controller = mountPinMap(root, [AUSTIN, HOUSTON]);
        controller.select("austin");

        controller.destroy();

        expect(root.querySelector("svg")).toBeNull();
        expect(root.hasAttribute("data-map-state")).toBe(false);
        expect(root.hasAttribute("data-map-selected")).toBe(false);
    });

    it("leaves the single-location map as it was", () => {
        const root = build();

        enhanceMap(root, window, { apiKey: "KEY" });

        expect(root.querySelector("svg")).toBeNull();
        expect(root.getAttribute("data-map-state")).toBe("summary");
        expect(root.querySelectorAll("[style]")).toHaveLength(0);
    });
});
