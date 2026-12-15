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
use Magento\Catalog\Model\Product;
use Magento\ConfigurableProduct\Model\Product\Type\Configurable;
use Magento\Framework\App\Config\ScopeConfigInterface;
use Magento\InventorySalesApi\Api\AreProductsSalableInterface;
use Magento\InventorySalesApi\Api\Data\SalesChannelInterface;
use Magento\InventorySalesApi\Api\GetProductSalableQtyInterface;
use Magento\InventorySalesApi\Api\StockResolverInterface;
use Magento\Store\Model\ScopeInterface;
use Magento\Store\Model\StoreManagerInterface;
use MageObsidian\Catalog\Api\ProductStockMessageProviderInterface;
use Throwable;

class MsiProductStockMessageProvider implements ProductStockMessageProviderInterface
{
    public const string THRESHOLD_PATH = 'cataloginventory/options/stock_threshold_qty';
    public const string STOCK_CACHE_TAG = 'obsidian_inventory_stock';

    public function __construct(
        private readonly StockResolverInterface $stockResolver,
        private readonly AreProductsSalableInterface $areProductsSalable,
        private readonly GetProductSalableQtyInterface $getProductSalableQty,
        private readonly ScopeConfigInterface $scopeConfig,
        private readonly StoreManagerInterface $storeManager
    ) {
    }

    public function getAvailability(ProductInterface $product): ?array
    {
        try {
            $stockId = $this->stockId();
            $sku = (string)$product->getSku();

            return $this->describe([$sku => $sku], $stockId)[$sku] ?? null;
        } catch (Throwable) {
            return null;
        }
    }

    public function getVariantThresholds(ProductInterface $product): array
    {
        $skus = [];
        foreach ($this->variants($product) as $variant) {
            $skus[(int)$variant->getId()] = (string)$variant->getSku();
        }
        if ($skus === []) {
            return [];
        }

        try {
            $described = $this->describe($skus, $this->stockId());
        } catch (Throwable) {
            return [];
        }

        $thresholds = [];
        foreach ($skus as $id => $sku) {
            if (isset($described[$sku])) {
                $thresholds[$id] = $described[$sku];
            }
        }

        return $thresholds;
    }

    public function getCacheIdentities(ProductInterface $product): array
    {
        $identities = [Product::CACHE_TAG . '_' . $product->getId()];
        foreach ($this->variants($product) as $variant) {
            $identities[] = Product::CACHE_TAG . '_' . $variant->getId();
        }
        try {
            $identities[] = self::STOCK_CACHE_TAG . '_' . $this->stockId();
        } catch (Throwable) {
            $identities[] = self::STOCK_CACHE_TAG;
        }

        return array_values(array_unique($identities));
    }

    private function describe(array $skus, int $stockId): array
    {
        $unique = array_values(array_unique(array_filter($skus, static fn (string $sku): bool => $sku !== '')));
        if ($unique === []) {
            return [];
        }

        $threshold = (float)$this->scopeConfig->getValue(self::THRESHOLD_PATH, ScopeInterface::SCOPE_STORE);
        $described = [];
        foreach ($this->areProductsSalable->execute($unique, $stockId) as $result) {
            $salable = (bool)$result->isSalable();
            $described[(string)$result->getSku()] = [
                'inStock' => $salable,
                'left' => $salable && $threshold > 0.0
                    ? $this->quantityLeft((string)$result->getSku(), $stockId, $threshold)
                    : null,
            ];
        }

        return $described;
    }

    private function quantityLeft(string $sku, int $stockId, float $threshold): int|float|null
    {
        try {
            $quantity = (float)$this->getProductSalableQty->execute($sku, $stockId);
        } catch (Throwable) {
            return null;
        }

        if ($quantity <= 0.0 || $quantity > $threshold) {
            return null;
        }

        return floor($quantity) === $quantity ? (int)$quantity : $quantity;
    }

    private function stockId(): int
    {
        $website = $this->storeManager->getWebsite();
        $stock = $this->stockResolver->execute(SalesChannelInterface::TYPE_WEBSITE, (string)$website->getCode());

        return (int)$stock->getStockId();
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
}
