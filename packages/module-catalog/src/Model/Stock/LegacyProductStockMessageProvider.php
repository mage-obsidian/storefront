<?php
/**
 * This file is part of the MageObsidian - Catalog project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Catalog\Model\Stock;

use Magento\Catalog\Api\Data\ProductInterface;
use Magento\Catalog\Model\Product;
use Magento\CatalogInventory\Api\StockRegistryInterface;
use Magento\ConfigurableProduct\Model\Product\Type\Configurable;
use Magento\Framework\App\Config\ScopeConfigInterface;
use Magento\Store\Model\ScopeInterface;
use MageObsidian\Catalog\Api\ProductStockMessageProviderInterface;
use Throwable;

class LegacyProductStockMessageProvider implements ProductStockMessageProviderInterface
{
    public const string THRESHOLD_PATH = 'cataloginventory/options/stock_threshold_qty';

    public function __construct(
        private readonly StockRegistryInterface $stockRegistry,
        private readonly ScopeConfigInterface $scopeConfig
    ) {
    }

    public function getAvailability(ProductInterface $product): ?array
    {
        if (!$product instanceof Product) {
            return null;
        }

        $available = (bool)$product->isAvailable();

        return ['inStock' => $available, 'left' => $available ? $this->quantityLeft($product) : null];
    }

    public function getVariantThresholds(ProductInterface $product): array
    {
        $thresholds = [];
        foreach ($this->variants($product) as $variant) {
            $thresholds[(int)$variant->getId()] = $this->getAvailability($variant);
        }

        return $thresholds;
    }

    public function getCacheIdentities(ProductInterface $product): array
    {
        $identities = [Product::CACHE_TAG . '_' . $product->getId()];
        foreach ($this->variants($product) as $variant) {
            $identities[] = Product::CACHE_TAG . '_' . $variant->getId();
        }

        return array_values(array_unique($identities));
    }

    private function variants(ProductInterface $product): array
    {
        if (!$product instanceof Product || $product->getTypeId() !== Configurable::TYPE_CODE) {
            return [];
        }

        try {
            $type = $product->getTypeInstance();

            return $type instanceof Configurable ? array_values($type->getUsedProducts($product)) : [];
        } catch (Throwable) {
            return [];
        }
    }

    private function quantityLeft(Product $product): int|float|null
    {
        $threshold = (float)$this->scopeConfig->getValue(self::THRESHOLD_PATH, ScopeInterface::SCOPE_STORE);
        if ($threshold <= 0.0) {
            return null;
        }

        try {
            $websiteId = $product->getStore()->getWebsiteId();
            $stockItem = $this->stockRegistry->getStockItem($product->getId(), $websiteId);
            $quantity = (float)$this->stockRegistry->getStockStatus($product->getId(), $websiteId)->getQty();
        } catch (Throwable) {
            return null;
        }

        $left = $quantity - (float)$stockItem->getMinQty();

        return $quantity > 0.0 && $left > 0.0 && $left <= $threshold ? $this->whole($left) : null;
    }

    private function whole(float $value): int|float
    {
        return floor($value) === $value ? (int)$value : $value;
    }
}
