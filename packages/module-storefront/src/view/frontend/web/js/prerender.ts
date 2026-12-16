// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
type PrerenderingDocument = Document & { prerendering?: boolean };

export function isPrerendering(doc: Document = document): boolean {
    return (doc as PrerenderingDocument).prerendering === true;
}

export function whenActivated(callback: () => void, doc: Document = document): void {
    if (!isPrerendering(doc)) {
        callback();
        return;
    }
    doc.addEventListener("prerenderingchange", callback, { once: true });
}
