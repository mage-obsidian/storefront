// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
export interface TotalRowDefinition {
    title: string;
    displayZero: boolean | null;
    sortOrder: number | null;
}

export interface TotalRowPolicyConfig {
    hidden: string[];
    order: Record<string, number>;
    labels: Record<string, string>;
    displayZero: Record<string, boolean>;
    emphasised: string[];
    showTax: boolean;
    taxCodes: string[];
    zeroExempt: string[];
    definitions: Record<string, TotalRowDefinition>;
}

export interface PolicyRow {
    code: string;
    label: string;
    amount: number | null;
    detail?: boolean;
}

export type ArrangedRow<Row extends PolicyRow> = Row & { emphasised: boolean };

const ZERO = 0.00001;

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const strings = (value: unknown, fallback: string[]): string[] =>
    Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : fallback;

export function normalizeTotalRowPolicy(raw: unknown): TotalRowPolicyConfig {
    const source = isRecord(raw) ? raw : {};
    const order: Record<string, number> = {};
    for (const [code, key] of Object.entries(isRecord(source.order) ? source.order : {})) {
        if (typeof key === 'number' && Number.isFinite(key)) {
            order[code] = key;
        }
    }
    const labels: Record<string, string> = {};
    for (const [code, label] of Object.entries(isRecord(source.labels) ? source.labels : {})) {
        if (typeof label === 'string' && label.trim() !== '') {
            labels[code] = label.trim();
        }
    }
    const displayZero: Record<string, boolean> = {};
    for (const [code, flag] of Object.entries(isRecord(source.displayZero) ? source.displayZero : {})) {
        if (typeof flag === 'boolean') {
            displayZero[code] = flag;
        }
    }
    const definitions: Record<string, TotalRowDefinition> = {};
    for (const [code, definition] of Object.entries(isRecord(source.definitions) ? source.definitions : {})) {
        if (!isRecord(definition)) {
            continue;
        }
        definitions[code] = {
            title: typeof definition.title === 'string' ? definition.title : '',
            displayZero: typeof definition.displayZero === 'boolean' ? definition.displayZero : null,
            sortOrder:
                typeof definition.sortOrder === 'number' && Number.isFinite(definition.sortOrder)
                    ? definition.sortOrder
                    : null,
        };
    }

    return {
        hidden: strings(source.hidden, []),
        order,
        labels,
        displayZero,
        emphasised: strings(source.emphasised, ['grand_total']),
        showTax: source.showTax !== false,
        taxCodes: strings(source.taxCodes, ['tax', 'tax_detail', 'fixed_tax']),
        zeroExempt: strings(source.zeroExempt, ['tax', 'tax_detail', 'fixed_tax']),
        definitions,
    };
}

function isVisible(code: string, amount: number | null, policy: TotalRowPolicyConfig, zeroRule: boolean): boolean {
    if (policy.hidden.includes(code)) {
        return false;
    }
    if (!policy.showTax && policy.taxCodes.includes(code)) {
        return false;
    }
    if (!zeroRule || amount === null || Math.abs(amount) >= ZERO || policy.zeroExempt.includes(code)) {
        return true;
    }
    const forced = policy.displayZero[code];
    if (forced !== undefined) {
        return forced;
    }

    return policy.definitions[code]?.displayZero !== false;
}

function sortKey(code: string, policy: TotalRowPolicyConfig): number | null {
    return policy.order[code] ?? policy.definitions[code]?.sortOrder ?? null;
}

export function applyTotalRowPolicy<Row extends PolicyRow>(
    rows: Row[],
    policy: TotalRowPolicyConfig,
): Array<ArrangedRow<Row>> {
    const groups: Array<{ head: Row; rest: Row[] }> = [];
    for (const row of rows) {
        const last = groups[groups.length - 1];
        if (row.detail === true && last !== undefined) {
            last.rest.push(row);
        } else {
            groups.push({ head: row, rest: [] });
        }
    }

    const kept = groups
        .filter(({ head }) => isVisible(head.code, head.amount, policy, head.detail !== true))
        .map(({ head, rest }) => {
            const label = policy.labels[head.code] ?? (head.label.trim() !== '' ? head.label : policy.definitions[head.code]?.title ?? '');
            return {
                head: { ...head, label, emphasised: policy.emphasised.includes(head.code) } as ArrangedRow<Row>,
                rest: rest
                    .filter((row) => isVisible(row.code, row.amount, policy, false))
                    .map((row) => ({ ...row, emphasised: false }) as ArrangedRow<Row>),
            };
        });

    const slots: number[] = [];
    const keyed: Array<{ key: number; position: number; group: (typeof kept)[number] }> = [];
    kept.forEach((group, position) => {
        const key = sortKey(group.head.code, policy);
        if (key !== null) {
            slots.push(position);
            keyed.push({ key, position, group });
        }
    });
    keyed.sort((left, right) => left.key - right.key || left.position - right.position);
    slots.forEach((slot, index) => {
        kept[slot] = keyed[index].group;
    });

    return kept.flatMap(({ head, rest }) => [head, ...rest]);
}
