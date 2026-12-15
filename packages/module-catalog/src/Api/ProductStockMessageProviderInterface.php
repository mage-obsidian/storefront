<?php
/**
 * This file is part of the MageObsidian - Catalog project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Catalog\Api;

use Magento\Catalog\Api\Data\ProductInterface;

interface ProductStockMessageProviderInterface
{
    public function getAvailability(ProductInterface $product): ?array;

    public function getVariantThresholds(ProductInterface $product): array;

    public function getCacheIdentities(ProductInterface $product): array;
}
