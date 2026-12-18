// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
const BUSY_ATTRIBUTE = 'data-obsidian-busy';
const BUSY_CLASS = 'is-loading';
const LABEL_CLASS = 'btn__label';
const SPINNER_CLASS = 'btn__spinner';

const idleContent = new WeakMap<HTMLButtonElement, Node[]>();

function span(className: string): HTMLSpanElement {
    const element = document.createElement('span');
    element.className = className;

    return element;
}

export function setButtonBusy(button: HTMLButtonElement | null, busy: boolean): void {
    if (!button) {
        return;
    }

    if (busy) {
        if (button.hasAttribute(BUSY_ATTRIBUTE)) {
            return;
        }
        const content = Array.from(button.childNodes);
        const label = span(LABEL_CLASS);
        label.append(...content);
        idleContent.set(button, content);
        button.setAttribute(BUSY_ATTRIBUTE, '');
        button.setAttribute('aria-busy', 'true');
        button.classList.add(BUSY_CLASS);
        button.disabled = true;
        button.replaceChildren(label, span(SPINNER_CLASS));
        return;
    }

    const content = idleContent.get(button);
    if (!button.hasAttribute(BUSY_ATTRIBUTE) || content === undefined) {
        return;
    }
    idleContent.delete(button);
    button.replaceChildren(...content);
    button.removeAttribute(BUSY_ATTRIBUTE);
    button.removeAttribute('aria-busy');
    button.classList.remove(BUSY_CLASS);
    button.disabled = false;
}
