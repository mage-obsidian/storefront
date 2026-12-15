<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Model\Totals;

class TotalRowPolicy
{
    private const float ZERO = 0.00001;

    public function __construct(
        private readonly PdfTotals $pdfTotals,
        private readonly array $hidden = [],
        private readonly array $order = [],
        private readonly array $labels = [],
        private readonly array $displayZero = [],
        private readonly array $emphasised = ['grand_total'],
        private readonly bool $showTax = true,
        private readonly array $taxCodes = ['tax', 'tax_detail', 'fixed_tax'],
        private readonly array $zeroExempt = ['tax', 'tax_detail', 'fixed_tax']
    ) {
    }

    public function isVisible(string $code, float|int|string|null $amount): bool
    {
        if (isset($this->hidden[$code]) && $this->truthy($this->hidden[$code])) {
            return false;
        }
        if (!$this->showTax && in_array($code, $this->taxCodes, true)) {
            return false;
        }
        if ($amount === null || $amount === '' || abs((float)$amount) >= self::ZERO) {
            return true;
        }
        if (in_array($code, $this->zeroExempt, true)) {
            return true;
        }

        return $this->mayShowZero($code);
    }

    public function label(string $code, string $declared): string
    {
        $override = trim((string)($this->labels[$code] ?? ''));
        if ($override !== '') {
            return $override;
        }
        $declared = trim($declared);
        if ($declared !== '') {
            return $declared;
        }

        return (string)($this->pdfTotals->get($code)['title'] ?? '');
    }

    public function sortKey(string $code): ?int
    {
        if (isset($this->order[$code]) && is_numeric($this->order[$code])) {
            return (int)$this->order[$code];
        }

        return $this->pdfTotals->get($code)['sortOrder'] ?? null;
    }

    public function isEmphasised(string $code): bool
    {
        return in_array($code, $this->emphasised, true);
    }

    public function arrange(array $entries): array
    {
        $kept = [];
        foreach ($entries as $entry) {
            $code = (string)($entry['code'] ?? '');
            if ($code === '' || !$this->isVisible($code, $entry['amount'] ?? null)) {
                continue;
            }
            $entry['label'] = $this->label($code, (string)($entry['label'] ?? ''));
            $entry['emphasised'] = $this->isEmphasised($code);
            $kept[] = $entry;
        }

        return $this->reorder($kept);
    }

    public function toArray(): array
    {
        $definitions = [];
        foreach ($this->pdfTotals->all() as $code => $definition) {
            $definitions[$code] = [
                'title' => $definition['title'],
                'displayZero' => $definition['displayZero'],
                'sortOrder' => $definition['sortOrder'],
            ];
        }

        return [
            'hidden' => array_keys(array_filter($this->hidden, fn (mixed $flag): bool => $this->truthy($flag))),
            'order' => array_map('intval', array_filter($this->order, 'is_numeric')),
            'labels' => array_filter(array_map(static fn (mixed $label): string => trim((string)$label), $this->labels)),
            'displayZero' => array_map(fn (mixed $flag): bool => $this->truthy($flag), $this->displayZero),
            'emphasised' => array_values($this->emphasised),
            'showTax' => $this->showTax,
            'taxCodes' => array_values($this->taxCodes),
            'zeroExempt' => array_values($this->zeroExempt),
            'definitions' => $definitions,
        ];
    }

    private function mayShowZero(string $code): bool
    {
        if (array_key_exists($code, $this->displayZero)) {
            return $this->truthy($this->displayZero[$code]);
        }

        return ($this->pdfTotals->get($code)['displayZero'] ?? true) !== false;
    }

    private function reorder(array $entries): array
    {
        $slots = [];
        $keyed = [];
        foreach ($entries as $index => $entry) {
            $key = $this->sortKey((string)$entry['code']);
            if ($key !== null) {
                $slots[] = $index;
                $keyed[] = ['key' => $key, 'position' => $index, 'entry' => $entry];
            }
        }
        usort(
            $keyed,
            static fn (array $left, array $right): int => [$left['key'], $left['position']]
                <=> [$right['key'], $right['position']]
        );
        foreach ($slots as $slot => $index) {
            $entries[$index] = $keyed[$slot]['entry'];
        }

        return $entries;
    }

    private function truthy(mixed $flag): bool
    {
        return $flag === true || in_array(strtolower(trim((string)$flag)), ['1', 'true', 'yes'], true);
    }
}
