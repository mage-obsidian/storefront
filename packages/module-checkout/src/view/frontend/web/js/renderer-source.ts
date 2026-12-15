// This file is part of the MageObsidian - Checkout project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
export function rendererSource(component: string, staticBase: string): string | null {
    try {
        const target = new URL(component, staticBase);
        const base = new URL(staticBase);
        return target.protocol === base.protocol && target.host === base.host ? component : null;
    } catch {
        return null;
    }
}

export interface RendererScript {
    src: string;
    required: boolean;
    integrity?: string;
    reason?: string;
}

export interface RendererScriptOutcome {
    failedRequired: boolean;
    failed: string[];
}

const pending = new Map<string, Promise<void>>();

export function resetRendererScripts(): void {
    pending.clear();
}

export function rendererScriptIssue(script: RendererScript): string | null {
    let url: URL;
    try {
        url = new URL(script.src);
    } catch {
        return 'not a URL';
    }
    if (url.protocol !== 'https:') {
        return 'not https';
    }
    if (url.username !== '' || url.password !== '') {
        return 'carries credentials';
    }
    if ((script.integrity ?? '').trim() === '' && (script.reason ?? '').trim() === '') {
        return 'neither integrity nor reason';
    }

    return null;
}

export function loadRendererScript(script: RendererScript, doc: Document = document): Promise<void> {
    const known = pending.get(script.src);
    if (known !== undefined) {
        return known;
    }

    const issue = rendererScriptIssue(script);
    if (issue !== null) {
        return Promise.reject(new Error(`Refusing the script ${script.src}: ${issue}`));
    }

    const loading = new Promise<void>((resolve, reject) => {
        const element = doc.createElement('script');
        element.src = script.src;
        element.async = true;
        if ((script.integrity ?? '').trim() !== '') {
            element.integrity = script.integrity as string;
            element.crossOrigin = 'anonymous';
        }
        element.addEventListener('load', () => resolve());
        element.addEventListener('error', () => reject(new Error(`The script ${script.src} failed to load`)));
        doc.head.appendChild(element);
    });
    pending.set(script.src, loading);
    loading.catch(() => pending.delete(script.src));

    return loading;
}

export async function loadRendererScripts(
    scripts: RendererScript[],
    doc: Document = document,
): Promise<RendererScriptOutcome> {
    const results = await Promise.allSettled(scripts.map((script) => loadRendererScript(script, doc)));
    const failed = scripts.filter((_, index) => results[index].status === 'rejected');

    return {
        failedRequired: failed.some((script) => script.required),
        failed: failed.map((script) => script.src),
    };
}
