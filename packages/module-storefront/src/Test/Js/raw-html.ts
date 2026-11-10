// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
export interface RawHtmlUse {
    line: number;
    binding: string;
}

const RAW_HTML_BINDING = /(?<=\s)(?:v-html|v-bind:inner-?html|:inner-?html)(?:\.prop)?(?=\s*=)/gi;

export function findRawHtml(source: string): RawHtmlUse[] {
    const start = source.indexOf("<template");
    const end = source.lastIndexOf("</template>");
    if (start === -1 || end < start) {
        return [];
    }
    return Array.from(source.slice(start, end).matchAll(RAW_HTML_BINDING), (match) => ({
        line: source.slice(0, start + (match.index ?? 0)).split("\n").length,
        binding: match[0],
    }));
}
