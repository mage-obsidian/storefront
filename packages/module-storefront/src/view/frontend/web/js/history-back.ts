// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
const bound = new WeakSet<EventTarget>();

export function bindHistoryBack(root: Document = document, history: History = window.history): void {
    if (bound.has(root)) {
        return;
    }
    bound.add(root);

    root.addEventListener("click", (event) => {
        const target = event.target;
        if (!(target instanceof Element) || !target.closest("a[data-history-back]")) {
            return;
        }

        event.preventDefault();
        history.back();
    });
}

bindHistoryBack();
