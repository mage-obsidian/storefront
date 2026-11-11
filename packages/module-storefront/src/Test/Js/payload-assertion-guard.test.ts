// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { relative } from "node:path";
import { findPayloadAssertions } from "./payload-assertions.ts";
import { filesUnder, packagesRoot } from "./source-files.ts";

const isSource = (path: string) =>
    (path.endsWith(".ts") || path.endsWith(".vue")) &&
    !path.includes("/src/Test/") &&
    !/\.(test|spec)\.ts$/.test(path);

describe("findPayloadAssertions", () => {
    it.each([
        ["const config = JSON.parse(raw) as Config;", "JSON.parse(…)", "Config"],
        ["const body = (await response.json()) as Body;", ".json()", "Body"],
        ["const cart = customerData.section('cart') as Cart;", ".section(…)", "Cart"],
        [
            "const items = store.section('compare-products')?.items as CompareItem[];",
            ".section(…)",
            "CompareItem[]",
        ],
        [
            "const cfg = JSON.parse(raw) as Record<string, unknown>;",
            "JSON.parse(…)",
            "Record<string, unknown>",
        ],
        ["const config = JSON.parse(raw) as unknown as Config;", "JSON.parse(…)", "Config"],
        ["const config = <Config>JSON.parse(raw);", "JSON.parse(…)", "Config"],
        ["const id = (JSON.parse(raw).cart!.id) as string;", "JSON.parse(…)", "string"],
        ["const cart = (customerData.section('cart') ?? {}) as Cart;", ".section(…)", "Cart"],
        ["const cfg = (fallback || JSON.parse(raw)) as Config;", "JSON.parse(…)", "Config"],
        ["const body = (await response.json().catch(() => ({}))) as Body;", ".json()", "Body"],
    ])("finds %s", (code, call, type) => {
        expect(findPayloadAssertions(code, "payload.ts")).toEqual([{ line: 1, call, type }]);
    });

    it.each([
        ["as const", "const modes = JSON.parse(raw) as const;"],
        ["as unknown", "const config = JSON.parse(raw) as unknown;"],
        [
            "as HTMLElement inside the call",
            "const value = JSON.parse((event.target as HTMLInputElement).value);",
        ],
        [
            "as HTMLElement on another expression",
            "const el = document.querySelector('#cart') as HTMLElement;",
        ],
        [
            "as Event on another expression",
            "const config = decode(JSON.parse(raw));\nhandle(config as Event);",
        ],
        ["an assertion around the payload", "const total = Number(JSON.parse(raw)) as number;"],
        ["a method of the payload", "const ids = JSON.parse(raw).map(String) as string[];"],
        ["a string", "const note = 'JSON.parse(raw) as Config';"],
        ["a comment", "// customerData.section('cart') as Cart\nconst a = 1;"],
        ["a json call with arguments", "const body = serializer.json(payload) as Body;"],
        [
            "a catch that is not on a payload",
            "const body = (await load().catch(() => ({}))) as Body;",
        ],
        ["a fallback without a payload", "const cart = (current ?? {}) as Cart;"],
    ])("ignores %s", (_, code) => {
        expect(findPayloadAssertions(code, "payload.ts")).toEqual([]);
    });

    it("reports the line inside a .vue script block", () => {
        const source = [
            "<template>",
            "    <div></div>",
            "</template>",
            "",
            '<script setup lang="ts">',
            "import { computed } from 'vue';",
            "",
            "const cart = computed(() => customerData.section('cart') as Cart);",
            "</script>",
        ].join("\n");

        expect(findPayloadAssertions(source, "MiniCart.vue")).toEqual([
            { line: 8, call: ".section(…)", type: "Cart" },
        ]);
    });

    it("reads both script blocks of a .vue file", () => {
        const source = [
            '<script lang="ts">',
            "export const config = JSON.parse(raw) as Config;",
            "</script>",
            '<script setup lang="ts">',
            "const body = (await response.json()) as Body;",
            "</script>",
        ].join("\n");

        expect(findPayloadAssertions(source, "Island.vue").map((found) => found.line)).toEqual([
            2, 5,
        ]);
    });

    it("reports every assertion of a file with its line", () => {
        const source =
            "const a = 1;\nconst b = JSON.parse(x) as B;\n\nconst c = JSON.parse(y) as C;";

        expect(findPayloadAssertions(source, "payload.ts").map((found) => found.line)).toEqual([
            2, 4,
        ]);
    });

    it("names the file it cannot read", () => {
        expect(() => findPayloadAssertions("const = ;", "broken.ts")).toThrow(/^broken\.ts: /);
    });
});

describe("storefront sources", () => {
    it("decode every payload instead of asserting its type", () => {
        const files = filesUnder(packagesRoot, isSource);
        const findings = files.flatMap((file) =>
            findPayloadAssertions(readFileSync(file, "utf8"), file).map(
                (found) =>
                    `${relative(packagesRoot, file)}:${found.line} ${found.call} as ${found.type}`,
            ),
        );

        expect(files.length).toBeGreaterThan(100);
        expect(findings).toEqual([]);
    });
});
