<!--
 This file is part of the MageObsidian - Base Theme project.

 SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 SPDX-License-Identifier: MIT
-->
<script lang="ts">
import { computed, defineComponent, h, ref, watchEffect, type PropType, type VNode } from "vue";
import { PageConfig, readPageConfig } from "mage-obsidian/runtime/pageConfig.ts";

interface SvgShapeNode {
    tag: string;
    attrs: Record<string, string>;
    children: SvgShapeNode[];
}

interface IconPageConfig {
    baseUrl?: string;
    sameOriginBaseUrl?: string;
    inline?: Record<string, string>;
}

const OUTLINE = "outline";

const ALLOWED_SVG_TAGS = new Set([
    "circle",
    "ellipse",
    "g",
    "line",
    "path",
    "polygon",
    "polyline",
    "rect",
]);

const ALLOWED_SVG_ATTRS = new Set([
    "clip-rule",
    "cx",
    "cy",
    "d",
    "fill",
    "fill-opacity",
    "fill-rule",
    "height",
    "opacity",
    "points",
    "r",
    "rx",
    "ry",
    "stroke",
    "stroke-dasharray",
    "stroke-dashoffset",
    "stroke-linecap",
    "stroke-linejoin",
    "stroke-miterlimit",
    "stroke-opacity",
    "stroke-width",
    "transform",
    "width",
    "x",
    "x1",
    "x2",
    "y",
    "y1",
    "y2",
]);

const resolvedSvgCache = new Map<string, SvgShapeNode[]>();
const pendingSvgCache = new Map<string, Promise<SvgShapeNode[]>>();

function isSafeSvgAttrValue(value: string): boolean {
    const trimmed = value.trim().toLowerCase();
    return !trimmed.includes("javascript:") && !trimmed.includes("data:text/html") && !trimmed.includes("expression(");
}

function sanitizeSvgElement(element: Element): SvgShapeNode | null {
    const tag = element.tagName.toLowerCase();
    if (!ALLOWED_SVG_TAGS.has(tag)) {
        return null;
    }

    const attrs: Record<string, string> = {};
    for (const attr of Array.from(element.attributes)) {
        const name = attr.name.toLowerCase();
        if (ALLOWED_SVG_ATTRS.has(name) && isSafeSvgAttrValue(attr.value)) {
            attrs[name] = attr.value;
        }
    }

    const children: SvgShapeNode[] = [];
    for (const child of Array.from(element.children)) {
        const sanitized = sanitizeSvgElement(child);
        if (sanitized !== null) {
            children.push(sanitized);
        }
    }

    return { tag, attrs, children };
}

function parseSvgNodes(markup: string): SvgShapeNode[] {
    if (typeof DOMParser === "undefined" || markup.trim() === "") {
        return [];
    }

    const doc = new DOMParser().parseFromString(markup, "image/svg+xml");
    if (doc.querySelector("parsererror")) {
        return [];
    }

    const container = doc.querySelector('symbol[id="icon"]') ?? doc.documentElement;
    if (!container) {
        return [];
    }

    const nodes: SvgShapeNode[] = [];
    for (const child of Array.from(container.children)) {
        const sanitized = sanitizeSvgElement(child);
        if (sanitized !== null) {
            nodes.push(sanitized);
        }
    }

    return nodes;
}

function loadCrossOriginSvg(spriteUrl: string): Promise<SvgShapeNode[]> {
    const cached = resolvedSvgCache.get(spriteUrl);
    if (cached !== undefined) {
        return Promise.resolve(cached);
    }

    const inflight = pendingSvgCache.get(spriteUrl);
    if (inflight !== undefined) {
        return inflight;
    }

    if (typeof fetch !== "function") {
        return Promise.resolve([]);
    }

    const request = fetch(spriteUrl, { mode: "cors", credentials: "omit" })
        .then((response) => (response.ok ? response.text() : ""))
        .then((svgText) => {
            const parsed = parseSvgNodes(svgText);
            if (parsed.length > 0) {
                resolvedSvgCache.set(spriteUrl, parsed);
            }
            return parsed;
        })
        .catch(() => [])
        .finally(() => {
            pendingSvgCache.delete(spriteUrl);
        });

    pendingSvgCache.set(spriteUrl, request);
    return request;
}

function renderSvgNode(node: SvgShapeNode, index: number): VNode {
    return h(
        node.tag,
        { ...node.attrs, key: index },
        node.children.map((child, childIndex) => renderSvgNode(child, childIndex)),
    );
}

const SvgNodes = defineComponent({
    props: {
        nodes: {
            type: Array as PropType<SvgShapeNode[]>,
            required: true,
        },
    },
    setup(componentProps) {
        return () => componentProps.nodes.map((node, index) => renderSvgNode(node, index));
    },
});
</script>

<script setup lang="ts">

const props = withDefaults(
    defineProps<{
        name: string;
        set?: "solid" | "outline";
        size?: number | string;
    }>(),
    { set: "solid", size: 24 },
);

const file = computed(() => (props.name.endsWith(".svg") ? props.name : `${props.name}.svg`));

const iconPath = computed(() => `${props.size}/${props.set}/${file.value}`);

const iconConfig = computed<IconPageConfig>(
    () => (readPageConfig(PageConfig.Icons) as IconPageConfig | undefined) ?? {},
);

const spriteUrl = computed(() => `${iconConfig.value.baseUrl ?? ""}${iconPath.value}`);

const parsedSpriteUrl = computed<URL | null>(() => {
    if (typeof window === "undefined") {
        return null;
    }
    try {
        return new URL(spriteUrl.value, window.location.href);
    } catch {
        return null;
    }
});

const isCrossOrigin = computed(() => {
    if (typeof window === "undefined" || parsedSpriteUrl.value === null) {
        return false;
    }
    return parsedSpriteUrl.value.origin !== window.location.origin;
});

const sameOriginUseHref = computed<string | null>(() => {
    if (!isCrossOrigin.value) {
        return `${spriteUrl.value}#icon`;
    }
    if (typeof window === "undefined") {
        return null;
    }
    const configuredSameOrigin = iconConfig.value.sameOriginBaseUrl;
    if (configuredSameOrigin) {
        try {
            const candidate = new URL(`${configuredSameOrigin}${iconPath.value}`, window.location.href);
            if (candidate.origin === window.location.origin) {
                return `${candidate.pathname}${candidate.search}#icon`;
            }
        } catch {
            return null;
        }
    }
    if (parsedSpriteUrl.value?.pathname.startsWith("/static/")) {
        return `${parsedSpriteUrl.value.pathname}${parsedSpriteUrl.value.search}#icon`;
    }
    return null;
});

const inlineNodes = ref<SvgShapeNode[]>([]);

watchEffect((onCleanup) => {
    if (!isCrossOrigin.value) {
        inlineNodes.value = [];
        return;
    }

    const preloaded = iconConfig.value.inline?.[iconPath.value];
    if (preloaded) {
        inlineNodes.value = parseSvgNodes(preloaded);
        return;
    }

    const targetUrl = parsedSpriteUrl.value?.href ?? spriteUrl.value;
    const cached = resolvedSvgCache.get(targetUrl);
    if (cached !== undefined) {
        inlineNodes.value = cached;
        return;
    }

    inlineNodes.value = [];
    let cancelled = false;
    onCleanup(() => {
        cancelled = true;
    });

    void loadCrossOriginSvg(targetUrl).then((nodes) => {
        if (!cancelled) {
            inlineNodes.value = nodes;
        }
    });
});

const paint = computed(() =>
    props.set === OUTLINE
        ? { fill: "none", stroke: "currentColor", "stroke-width": "1.5" }
        : { fill: "currentColor" },
);
</script>

<template>
    <svg
        :width="size"
        :height="size"
        :viewBox="`0 0 ${size} ${size}`"
        v-bind="paint"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
    >
        <SvgNodes v-if="isCrossOrigin && inlineNodes.length > 0" :nodes="inlineNodes" />
        <use v-else-if="sameOriginUseHref !== null" :href="sameOriginUseHref"></use>
    </svg>
</template>
