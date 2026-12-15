<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Model\Totals;

use Magento\Sales\Model\Order\Pdf\Config;
use Throwable;

class PdfTotals
{
    private ?array $definitions = null;

    public function __construct(private readonly Config $config)
    {
    }

    public function all(): array
    {
        if ($this->definitions !== null) {
            return $this->definitions;
        }

        try {
            $declared = (array)$this->config->getTotals();
        } catch (Throwable) {
            return $this->definitions = [];
        }

        $definitions = [];
        foreach ($declared as $code => $total) {
            if (!is_array($total) || (string)$code === '') {
                continue;
            }
            $definitions[(string)$code] = [
                'title' => trim((string)($total['title'] ?? '')),
                'sourceField' => trim((string)($total['source_field'] ?? '')),
                'titleSourceField' => trim((string)($total['title_source_field'] ?? '')),
                'displayZero' => $this->flag($total['display_zero'] ?? null),
                'sortOrder' => isset($total['sort_order']) && is_numeric($total['sort_order'])
                    ? (int)$total['sort_order']
                    : null,
            ];
        }

        return $this->definitions = $definitions;
    }

    public function get(string $code): ?array
    {
        return $this->all()[$code] ?? null;
    }

    private function flag(mixed $value): ?bool
    {
        if ($value === null || $value === '') {
            return null;
        }

        return in_array(strtolower(trim((string)$value)), ['1', 'true', 'yes'], true);
    }
}
