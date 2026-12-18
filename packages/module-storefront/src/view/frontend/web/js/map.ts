// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { i18n } from "mage-obsidian/runtime/i18nCore.ts";
import { list, num, shape, text } from "MageObsidian_ModernFrontend::js/payload";

export interface MapLocation {
    latitude: number;
    longitude: number;
    name: string;
    address: string;
    phone: string;
}

export interface MapLabels {
    show: string;
    directions: string;
    unavailable: string;
}

const defaultLabels = (): MapLabels => ({
    show: i18n.$t("Show the interactive map"),
    directions: i18n.$t("Open in Google Maps"),
    unavailable: i18n.$t("The interactive map is unavailable."),
});

const bound = new WeakSet<Element>();

const mapLocations = list(
    shape({
        position: shape({ latitude: num(Number.NaN), longitude: num(Number.NaN) }),
        location_name: text(""),
        address: text(""),
        phone: text(""),
    }),
);

export function locationsOf(root: Element): MapLocation[] {
    let parsed: unknown;
    try {
        parsed = JSON.parse(root.getAttribute("data-locations") ?? "[]");
    } catch {
        return [];
    }

    return mapLocations(parsed)
        .map((entry) => ({
            latitude: entry.position?.latitude ?? Number.NaN,
            longitude: entry.position?.longitude ?? Number.NaN,
            name: entry.location_name.trim(),
            address: entry.address.trim(),
            phone: entry.phone.trim(),
        }))
        .filter((location) => Number.isFinite(location.latitude) && Number.isFinite(location.longitude));
}

export function directionsUrl(location: MapLocation): string {
    return `https://www.google.com/maps/search/?api=1&query=${location.latitude},${location.longitude}`;
}

export function embedUrl(location: MapLocation, apiKey: string): string | null {
    if (apiKey.trim() === "") {
        return null;
    }

    const query = encodeURIComponent(`${location.latitude},${location.longitude}`);

    return `https://www.google.com/maps/embed/v1/place?key=${encodeURIComponent(apiKey)}&q=${query}`;
}

function summary(location: MapLocation, doc: Document, labels: MapLabels): HTMLElement {
    const card = doc.createElement("div");
    card.setAttribute("data-map-summary", "");

    for (const [marker, value] of [
        ["name", location.name],
        ["address", location.address],
        ["phone", location.phone],
    ] as const) {
        if (value === "") {
            continue;
        }
        const line = doc.createElement("p");
        line.setAttribute(`data-map-${marker}`, "");
        line.textContent = value;
        card.appendChild(line);
    }

    const directions = doc.createElement("a");
    directions.href = directionsUrl(location);
    directions.rel = "noopener noreferrer";
    directions.target = "_blank";
    directions.textContent = labels.directions;
    directions.setAttribute("data-map-directions", "");
    card.appendChild(directions);

    return card;
}

export function enhanceMap(
    root: HTMLElement,
    view: Window = window,
    options: { apiKey?: string; labels?: Partial<MapLabels> } = {},
): boolean {
    if (bound.has(root)) {
        return false;
    }

    const locations = locationsOf(root);
    if (locations.length === 0) {
        return false;
    }

    bound.add(root);
    const doc = view.document;
    const labels = { ...defaultLabels(), ...options.labels };
    const apiKey = options.apiKey ?? root.getAttribute("data-map-api-key") ?? "";
    const location = locations[0];

    root.setAttribute("data-map-state", "summary");
    root.appendChild(summary(location, doc, labels));

    const embed = embedUrl(location, apiKey);
    if (embed === null) {
        return true;
    }

    const request = doc.createElement("button");
    request.type = "button";
    request.textContent = labels.show;
    request.setAttribute("data-map-request", "");
    request.addEventListener("click", () => {
        const frame = doc.createElement("iframe");
        frame.src = embed;
        frame.title = location.name !== "" ? location.name : labels.show;
        frame.loading = "lazy";
        frame.referrerPolicy = "no-referrer-when-downgrade";
        frame.setAttribute("data-map-frame", "");
        request.remove();
        root.setAttribute("data-map-state", "interactive");
        root.appendChild(frame);
    });
    root.appendChild(request);

    return true;
}

export function enhanceMaps(
    root: ParentNode = document,
    view: Window = window,
    options: { apiKey?: string; labels?: Partial<MapLabels> } = {},
): void {
    root.querySelectorAll<HTMLElement>('[data-content-type="map"]').forEach((element) =>
        enhanceMap(element, view, options),
    );
}

export interface MapPin {
    id: string;
    latitude: number;
    longitude: number;
    label: string;
    selected?: boolean;
}

export interface MapBounds {
    south: number;
    west: number;
    north: number;
    east: number;
}

export interface ProjectedPin {
    id: string;
    x: number;
    y: number;
}

export interface PinMapOptions {
    view?: Window;
    title?: string;
    onSelect?: (id: string) => void;
}

export interface PinMapController {
    select: (id: string | null) => void;
    selectedId: () => string | null;
    update: (pins: MapPin[]) => void;
    destroy: () => void;
}

export const PIN_SELECT_EVENT = "map:pin-select";

const SVG_NAMESPACE = "http://www.w3.org/2000/svg";
const PIN_EXTENT = 100;
const PIN_PADDING = 12;
const PIN_RADIUS = 3;
const PIN_SELECTED_RADIUS = 5;
const MAX_LATITUDE = 85.0511;

export function usablePins(pins: MapPin[]): MapPin[] {
    const seen = new Set<string>();

    return pins.filter((pin) => {
        const usable =
            pin.id !== "" &&
            !seen.has(pin.id) &&
            Number.isFinite(pin.latitude) &&
            Number.isFinite(pin.longitude) &&
            Math.abs(pin.latitude) <= 90 &&
            Math.abs(pin.longitude) <= 180;
        if (usable) {
            seen.add(pin.id);
        }

        return usable;
    });
}

export function boundsOf(pins: MapPin[]): MapBounds | null {
    const valid = usablePins(pins);
    if (valid.length === 0) {
        return null;
    }

    const latitudes = valid.map((pin) => pin.latitude);
    const longitudes = valid.map((pin) => pin.longitude);

    return {
        south: Math.min(...latitudes),
        west: Math.min(...longitudes),
        north: Math.max(...latitudes),
        east: Math.max(...longitudes),
    };
}

function mercatorY(latitude: number): number {
    const clamped = Math.max(-MAX_LATITUDE, Math.min(MAX_LATITUDE, latitude));

    return Math.log(Math.tan(Math.PI / 4 + (clamped * Math.PI) / 360));
}

export function projectPins(pins: MapPin[]): ProjectedPin[] {
    const valid = usablePins(pins);
    const bounds = boundsOf(valid);
    if (bounds === null) {
        return [];
    }

    const west = (bounds.west * Math.PI) / 180;
    const east = (bounds.east * Math.PI) / 180;
    const south = mercatorY(bounds.south);
    const north = mercatorY(bounds.north);
    const spanX = east - west;
    const spanY = north - south;
    const room = PIN_EXTENT - PIN_PADDING * 2;
    const scale = Math.min(spanX > 0 ? room / spanX : Infinity, spanY > 0 ? room / spanY : Infinity);
    const factor = Number.isFinite(scale) ? scale : 0;
    const centreX = (west + east) / 2;
    const centreY = (south + north) / 2;

    return valid.map((pin) => ({
        id: pin.id,
        x: round(PIN_EXTENT / 2 + (((pin.longitude * Math.PI) / 180) - centreX) * factor),
        y: round(PIN_EXTENT / 2 - (mercatorY(pin.latitude) - centreY) * factor),
    }));
}

function round(value: number): number {
    return Math.round(value * 100) / 100;
}

export function mountPinMap(root: HTMLElement, pins: MapPin[], options: PinMapOptions = {}): PinMapController {
    const doc = (options.view ?? window).document;
    const svg = doc.createElementNS(SVG_NAMESPACE, "svg");
    svg.setAttribute("viewBox", `0 0 ${PIN_EXTENT} ${PIN_EXTENT}`);
    svg.setAttribute("role", "group");
    svg.setAttribute("data-map-pins", "");
    if (options.title !== undefined && options.title !== "") {
        svg.setAttribute("aria-label", options.title);
    }
    root.setAttribute("data-map-state", "pins");
    root.appendChild(svg);

    let current: MapPin[] = [];
    let selected: string | null = null;

    const markers = (): SVGGElement[] => Array.from(svg.querySelectorAll<SVGGElement>("[data-map-pin]"));

    function paint(): void {
        for (const marker of markers()) {
            const active = marker.getAttribute("data-pin-id") === selected;
            marker.setAttribute("aria-pressed", active ? "true" : "false");
            if (active) {
                marker.setAttribute("data-selected", "");
            } else {
                marker.removeAttribute("data-selected");
            }
            const dot = marker.querySelector("circle");
            dot?.setAttribute("r", String(active ? PIN_SELECTED_RADIUS : PIN_RADIUS));
            dot?.setAttribute("stroke-width", active ? "1.5" : "0");
        }
        root.setAttribute("data-map-selected", selected ?? "");
    }

    function choose(id: string): void {
        selected = id;
        paint();
        options.onSelect?.(id);
        root.dispatchEvent(new CustomEvent(PIN_SELECT_EVENT, { bubbles: true, detail: { id } }));
    }

    function render(): void {
        svg.replaceChildren();
        const positions = new Map(projectPins(current).map((position) => [position.id, position]));
        for (const pin of current) {
            const position = positions.get(pin.id);
            if (position === undefined) {
                continue;
            }
            const marker = doc.createElementNS(SVG_NAMESPACE, "g");
            marker.setAttribute("data-map-pin", "");
            marker.setAttribute("data-pin-id", pin.id);
            marker.setAttribute("transform", `translate(${position.x} ${position.y})`);
            marker.setAttribute("role", "button");
            marker.setAttribute("tabindex", "0");
            marker.setAttribute("aria-label", pin.label);
            const dot = doc.createElementNS(SVG_NAMESPACE, "circle");
            dot.setAttribute("fill", "currentColor");
            dot.setAttribute("stroke", "currentColor");
            const title = doc.createElementNS(SVG_NAMESPACE, "title");
            title.textContent = pin.label;
            marker.appendChild(dot);
            marker.appendChild(title);
            marker.addEventListener("click", () => choose(pin.id));
            marker.addEventListener("keydown", (event) => {
                if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    choose(pin.id);
                }
            });
            svg.appendChild(marker);
        }
        paint();
    }

    function update(next: MapPin[]): void {
        current = usablePins(next);
        const preselected = current.find((pin) => pin.selected === true)?.id ?? null;
        if (selected === null || !current.some((pin) => pin.id === selected)) {
            selected = preselected;
        }
        render();
    }

    update(pins);

    return {
        select(id) {
            selected = id !== null && current.some((pin) => pin.id === id) ? id : null;
            paint();
        },
        selectedId: () => selected,
        update,
        destroy() {
            svg.remove();
            root.removeAttribute("data-map-state");
            root.removeAttribute("data-map-selected");
        },
    };
}

enhanceMaps(document, window, {
    labels: {
        show: i18n.$t("Show the interactive map"),
        directions: i18n.$t("Open in Google Maps"),
        unavailable: i18n.$t("The interactive map is unavailable."),
    },
});
