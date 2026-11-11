// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { relative } from "node:path";
import { findRawHtml } from "./raw-html.ts";
import { filesUnder, packagesRoot } from "./source-files.ts";

const component = (template: string, script = "") =>
    `<script setup lang="ts">\n${script}\n</script>\n\n<template>\n${template}\n</template>\n`;

describe("findRawHtml", () => {
    it.each([
        "v-html",
        ":innerHTML",
        "v-bind:innerHTML",
        ":inner-html",
        "v-bind:inner-html",
        ":innerHTML.prop",
    ])("finds %s inside the template with its line", (binding) => {
        const source = component(`<div>\n    <span ${binding}="value"></span>\n</div>`);

        expect(findRawHtml(source)).toEqual([{ line: 7, binding }]);
    });

    it("does not mistake v-html-safe for the raw binding", () => {
        expect(findRawHtml(component('<span v-html-safe="value"></span>'))).toEqual([]);
    });

    it("ignores the same text outside the template block", () => {
        const source = component(
            "<span>{{ label }}</span>",
            'const note = \'<span v-html="x">\';\nconst prop = ":innerHTML=";',
        );

        expect(findRawHtml(source)).toEqual([]);
    });

    it("finds every use in a template, nested templates included", () => {
        const source = component(
            '<template v-if="a"><b v-html="a"></b></template>\n<i :innerHTML="b"></i>',
        );

        expect(findRawHtml(source).map((use) => use.binding)).toEqual(["v-html", ":innerHTML"]);
    });

    it("finds nothing in a file without a template", () => {
        expect(findRawHtml("<script setup>\nconst html = 'v-html=\"x\"';\n</script>")).toEqual([]);
    });
});

describe("storefront components", () => {
    it("never render HTML through the raw binding", () => {
        const files = filesUnder(packagesRoot, (path) => path.endsWith(".vue"));
        const uses = files.flatMap((file) =>
            findRawHtml(readFileSync(file, "utf8")).map(
                (use) => `${relative(packagesRoot, file)}:${use.line} ${use.binding}`,
            ),
        );

        expect(files.length).toBeGreaterThan(50);
        expect(uses).toEqual([]);
    });
});
