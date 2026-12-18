<?php
/**
 * This file is part of the MageObsidian - Catalog project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Catalog\Plugin\ConfigurableProduct;

use Magento\ConfigurableProduct\Model\Product\Type\Configurable;
use MageObsidian\Catalog\Model\Weee\TaxBatch;

class ExpectWeeeTaxForUsedProducts
{
    public function __construct(
        private readonly TaxBatch $batch
    ) {
    }

    public function afterGetUsedProducts(Configurable $subject, array $result): array
    {
        return $this->expect($result);
    }

    public function afterGetSalableUsedProducts(Configurable $subject, array $result): array
    {
        return $this->expect($result);
    }

    private function expect(array $variants): array
    {
        $this->batch->expect(array_map(static fn($variant) => $variant->getId(), $variants));

        return $variants;
    }
}
