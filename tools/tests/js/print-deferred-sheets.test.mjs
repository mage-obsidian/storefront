// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const template = readFileSync(
    fileURLToPath(new URL('../../../packages/theme-base/Magento_Theme/templates/html/print.phtml', import.meta.url)),
    'utf8',
);
const source = template.match(/<<<'JS'\n([\s\S]*?)\nJS;/)[1];

function deferredSheet({ rel = 'preload', media = 'all', applied = false } = {}) {
    const sheet = new EventTarget();
    sheet.rel = rel;
    sheet.media = media;
    sheet.sheet = applied ? {} : null;
    sheet.apply = () => {
        sheet.rel = 'stylesheet';
        sheet.sheet = {};
        sheet.dispatchEvent(new Event('load'));
    };
    return sheet;
}

function page({ sheets = [], readyState = 'interactive' } = {}) {
    const timers = [];
    const window = new EventTarget();
    window.printed = 0;
    window.print = () => {
        window.printed += 1;
    };
    window.setTimeout = (callback) => {
        timers.push({ callback, cleared: false });
        return timers.length - 1;
    };
    window.clearTimeout = (id) => {
        if (timers[id]) {
            timers[id].cleared = true;
        }
    };
    const document = {
        readyState,
        querySelectorAll: (selector) => (selector === '[data-obsidian-sheet]' ? sheets : []),
    };
    new Function('window', 'document', source)(window, document);

    return {
        window,
        document,
        finishLoading() {
            document.readyState = 'complete';
            window.dispatchEvent(new Event('load'));
        },
        fireFallback() {
            timers.filter((timer) => !timer.cleared).forEach((timer) => timer.callback());
        },
    };
}

test('the template opens the dialog from a nonced module script with no inline handlers', () => {
    assert.match(template, /renderTag\('script', \['type' => 'module'\]/);
    assert.doesNotMatch(template, /\son(click|load|error)\s*=/i);
    assert.match(source, /\[data-obsidian-sheet\]/);
});

test('does not print while a deferred sheet is still a preload', () => {
    const sheet = deferredSheet();
    const env = page({ sheets: [sheet] });

    env.finishLoading();

    assert.equal(env.window.printed, 0);
});

test('prints once the deferred sheet applies after window load', () => {
    const sheet = deferredSheet();
    const env = page({ sheets: [sheet] });

    env.finishLoading();
    sheet.apply();

    assert.equal(env.window.printed, 1);
});

test('waits for window load even when every sheet is already applied', () => {
    const sheet = deferredSheet({ rel: 'stylesheet', applied: true });
    const env = page({ sheets: [sheet] });

    assert.equal(env.window.printed, 0);

    env.finishLoading();

    assert.equal(env.window.printed, 1);
});

test('does not print when the sheet applies before window load finishes', () => {
    const sheet = deferredSheet();
    const env = page({ sheets: [sheet] });

    sheet.apply();

    assert.equal(env.window.printed, 0);

    env.finishLoading();

    assert.equal(env.window.printed, 1);
});

test('a sheet still carrying media print counts as pending', () => {
    const sheet = deferredSheet({ rel: 'stylesheet', media: 'print', applied: true });
    const env = page({ sheets: [sheet] });

    env.finishLoading();

    assert.equal(env.window.printed, 0);

    sheet.media = 'all';
    sheet.dispatchEvent(new Event('load'));

    assert.equal(env.window.printed, 1);
});

test('waits for every deferred sheet, not just the first', () => {
    const first = deferredSheet();
    const second = deferredSheet();
    const env = page({ sheets: [first, second] });

    env.finishLoading();
    first.apply();

    assert.equal(env.window.printed, 0);

    second.apply();

    assert.equal(env.window.printed, 1);
});

test('the fallback timeout releases a sheet that never applies, but only after window load', () => {
    const sheet = deferredSheet();
    const env = page({ sheets: [sheet] });

    env.fireFallback();

    assert.equal(env.window.printed, 0);

    env.finishLoading();

    assert.equal(env.window.printed, 1);
});

test('the fallback timeout prints when load already finished and the sheet is stuck', () => {
    const sheet = deferredSheet();
    const env = page({ sheets: [sheet], readyState: 'complete' });

    assert.equal(env.window.printed, 0);

    env.fireFallback();

    assert.equal(env.window.printed, 1);
});

test('a sheet that fails to load does not block printing', () => {
    const sheet = deferredSheet();
    const env = page({ sheets: [sheet] });

    env.finishLoading();
    sheet.dispatchEvent(new Event('error'));

    assert.equal(env.window.printed, 1);
});

test('a page without deferred sheets prints on window load', () => {
    const env = page({ sheets: [] });

    assert.equal(env.window.printed, 0);

    env.finishLoading();

    assert.equal(env.window.printed, 1);
});

test('prints only once however many events follow', () => {
    const sheet = deferredSheet();
    const env = page({ sheets: [sheet] });

    env.finishLoading();
    sheet.apply();
    sheet.dispatchEvent(new Event('load'));
    env.finishLoading();
    env.fireFallback();

    assert.equal(env.window.printed, 1);
});
