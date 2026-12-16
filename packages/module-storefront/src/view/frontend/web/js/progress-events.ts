// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
export const PROGRESS_START = "obsidian:progress-start";
export const PROGRESS_FINISH = "obsidian:progress-finish";

export function startProgress(target: EventTarget = window): void {
    target.dispatchEvent(new Event(PROGRESS_START));
}

export function finishProgress(target: EventTarget = window): void {
    target.dispatchEvent(new Event(PROGRESS_FINISH));
}
