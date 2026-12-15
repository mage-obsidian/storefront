<?php
/**
 * This file is part of the MageObsidian - InventoryCatalog project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace Magento\InventoryApi\Api\Data {
    if (!interface_exists(StockInterface::class)) {
        interface StockInterface
        {
            public function getStockId();
        }
    }
}

namespace Magento\InventorySalesApi\Api\Data {
    if (!interface_exists(SalesChannelInterface::class)) {
        interface SalesChannelInterface
        {
            public const TYPE_WEBSITE = 'website';
        }
    }

    if (!interface_exists(IsProductSalableResultInterface::class)) {
        interface IsProductSalableResultInterface
        {
            public function getSku(): string;

            public function isSalable(): bool;
        }
    }
}

namespace Magento\InventorySalesApi\Api {
    if (!interface_exists(StockResolverInterface::class)) {
        interface StockResolverInterface
        {
            public function execute(string $type, string $code): \Magento\InventoryApi\Api\Data\StockInterface;
        }
    }

    if (!interface_exists(AreProductsSalableInterface::class)) {
        interface AreProductsSalableInterface
        {
            public function execute(array $skus, int $stockId): array;
        }
    }

    if (!interface_exists(GetProductSalableQtyInterface::class)) {
        interface GetProductSalableQtyInterface
        {
            public function execute(string $sku, int $stockId): float;
        }
    }
}
