<?php
/**
 * This file is part of the MageObsidian - InventoryCatalog project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\InventoryCatalog\Model;

use Magento\Catalog\Api\Data\ProductInterface;
use Magento\Framework\Module\Manager as ModuleManager;
use MageObsidian\Catalog\Api\ProductStockMessageProviderInterface;

class ConditionalProductStockMessageProvider implements ProductStockMessageProviderInterface
{
    public const string MSI_MODULE = 'Magento_InventorySalesApi';

    public function __construct(
        private readonly ModuleManager $moduleManager,
        private readonly ProductStockMessageProviderInterface $msi,
        private readonly ProductStockMessageProviderInterface $legacy
    ) {
    }

    public function getAvailability(ProductInterface $product): ?array
    {
        return $this->active()->getAvailability($product);
    }

    public function getVariantThresholds(ProductInterface $product): array
    {
        return $this->active()->getVariantThresholds($product);
    }

    public function getCacheIdentities(ProductInterface $product): array
    {
        return $this->active()->getCacheIdentities($product);
    }

    private function active(): ProductStockMessageProviderInterface
    {
        return $this->moduleManager->isEnabled(self::MSI_MODULE) ? $this->msi : $this->legacy;
    }
}
