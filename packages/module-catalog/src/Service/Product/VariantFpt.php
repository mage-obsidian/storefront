<?php
/**
 * This file is part of the MageObsidian - Catalog project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Catalog\Service\Product;

use Magento\Catalog\Model\Product;
use Magento\Weee\Helper\Data as WeeeHelper;
use Throwable;

class VariantFpt
{
    public function __construct(private readonly WeeeHelper $weee)
    {
    }

    public function build(iterable $variants): array
    {
        $result = ['display' => ['lines' => false, 'total' => false], 'variants' => []];
        if (!$this->weee->isEnabled()) {
            return $result;
        }

        $result['display'] = [
            'lines' => $this->weee->isDisplayInclDesc() || $this->weee->isDisplayExclDescIncl(),
            'total' => $this->weee->isDisplayExclDescIncl(),
        ];

        foreach ($variants as $variant) {
            if (!$variant instanceof Product) {
                continue;
            }
            $lines = $this->lines($variant);
            if ($lines === []) {
                continue;
            }
            $result['variants'][(int)$variant->getId()] = [
                'total' => round(array_sum(array_column($lines, 'amount')), 4),
                'lines' => $lines,
            ];
        }

        return $result;
    }

    private function lines(Product $variant): array
    {
        try {
            $attributes = $this->weee->getProductWeeeAttributesForDisplay($variant);
        } catch (Throwable) {
            return [];
        }

        $lines = [];
        foreach ($attributes as $attribute) {
            $amount = (float)$attribute->getData('amount');
            if ($amount <= 0) {
                continue;
            }
            $lines[] = [
                'code' => (string)$attribute->getData('code'),
                'label' => (string)$attribute->getData('name'),
                'amount' => $amount,
                'amountExclTax' => (float)($attribute->getData('amount_excl_tax') ?? $amount),
            ];
        }

        return $lines;
    }
}
