<?php
/**
 * This file is part of the MageObsidian - Catalog project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Catalog\Test\Unit\Model\Stock;

use Magento\Catalog\Api\Data\ProductInterface;
use Magento\Catalog\Model\Product;
use Magento\CatalogInventory\Api\Data\StockItemInterface;
use Magento\CatalogInventory\Api\Data\StockStatusInterface;
use Magento\CatalogInventory\Api\StockRegistryInterface;
use Magento\ConfigurableProduct\Model\Product\Type\Configurable;
use Magento\Framework\App\Config\ScopeConfigInterface;
use Magento\Store\Model\Store;
use MageObsidian\Catalog\Api\ProductStockMessageProviderInterface;
use MageObsidian\Catalog\Model\Stock\LegacyProductStockMessageProvider;
use PHPUnit\Framework\TestCase;

class LegacyProductStockMessageProviderTest extends TestCase
{
    protected function setUp(): void
    {
        if (!class_exists(Product::class) || !interface_exists(StockRegistryInterface::class)) {
            $this->markTestSkipped('Magento Catalog Inventory is not available in this runtime.');
        }
    }

    private function product(int $id, bool $available = true, ?array $children = null): Product
    {
        $store = $this->createStub(Store::class);
        $store->method('getWebsiteId')->willReturn(1);
        $product = $this->createStub(Product::class);
        $product->method('getId')->willReturn($id);
        $product->method('getStore')->willReturn($store);
        $product->method('isAvailable')->willReturn($available);
        if ($children !== null) {
            $type = $this->createStub(Configurable::class);
            $type->method('getUsedProducts')->willReturn($children);
            $product->method('getTypeId')->willReturn('configurable');
            $product->method('getTypeInstance')->willReturn($type);
        } else {
            $product->method('getTypeId')->willReturn('simple');
        }

        return $product;
    }

    private function provider(array $quantities = [], float $threshold = 5.0, float $minQty = 0.0): LegacyProductStockMessageProvider
    {
        $registry = $this->createStub(StockRegistryInterface::class);
        $registry->method('getStockItem')->willReturnCallback(
            function () use ($minQty): StockItemInterface {
                $item = $this->createStub(StockItemInterface::class);
                $item->method('getMinQty')->willReturn($minQty);

                return $item;
            }
        );
        $registry->method('getStockStatus')->willReturnCallback(
            function (int $id) use ($quantities): StockStatusInterface {
                $status = $this->createStub(StockStatusInterface::class);
                $status->method('getQty')->willReturn($quantities[$id] ?? 100.0);

                return $status;
            }
        );
        $config = $this->createStub(ScopeConfigInterface::class);
        $config->method('getValue')->willReturn((string)$threshold);

        return new LegacyProductStockMessageProvider($registry, $config);
    }

    public function testTheProviderIsTheNeutralSeam(): void
    {
        $this->assertInstanceOf(ProductStockMessageProviderInterface::class, $this->provider());
    }

    public function testAnAvailableProductAboveTheThresholdHasNothingLeftToSay(): void
    {
        $this->assertSame(
            ['inStock' => true, 'left' => null],
            $this->provider([7 => 100.0])->getAvailability($this->product(7))
        );
    }

    public function testAnAvailableProductAtTheThresholdReportsTheQuantityLeft(): void
    {
        $this->assertSame(
            ['inStock' => true, 'left' => 3],
            $this->provider([7 => 3.0])->getAvailability($this->product(7))
        );
    }

    public function testTheStockMinimumIsSubtractedFromTheQuantityLeft(): void
    {
        $this->assertSame(
            ['inStock' => true, 'left' => 2],
            $this->provider([7 => 4.0], 5.0, 2.0)->getAvailability($this->product(7))
        );
    }

    public function testAnUnavailableProductReportsNothingLeft(): void
    {
        $this->assertSame(
            ['inStock' => false, 'left' => null],
            $this->provider([7 => 0.0])->getAvailability($this->product(7, false))
        );
    }

    public function testAZeroThresholdNeverReportsAQuantity(): void
    {
        $this->assertSame(
            ['inStock' => true, 'left' => null],
            $this->provider([7 => 1.0], 0.0)->getAvailability($this->product(7))
        );
    }

    public function testEveryVariantOfAConfigurableGetsItsOwnThreshold(): void
    {
        $children = [$this->product(11), $this->product(12), $this->product(13, false)];
        $parent = $this->product(10, true, $children);

        $thresholds = $this->provider([11 => 2.0, 12 => 50.0, 13 => 0.0])->getVariantThresholds($parent);

        $this->assertSame([
            11 => ['inStock' => true, 'left' => 2],
            12 => ['inStock' => true, 'left' => null],
            13 => ['inStock' => false, 'left' => null],
        ], $thresholds);
    }

    public function testAProductThatIsNotConfigurableHasNoVariantThresholds(): void
    {
        $this->assertSame([], $this->provider()->getVariantThresholds($this->product(7)));
    }

    public function testAFailingVariantLookupDegradesToNoThresholds(): void
    {
        $type = $this->createStub(Configurable::class);
        $type->method('getUsedProducts')->willThrowException(new \RuntimeException('boom'));
        $product = $this->createStub(Product::class);
        $product->method('getTypeId')->willReturn('configurable');
        $product->method('getTypeInstance')->willReturn($type);

        $this->assertSame([], $this->provider()->getVariantThresholds($product));
    }

    public function testTheCacheIdentitiesCoverTheProductAndItsVariants(): void
    {
        $parent = $this->product(10, true, [$this->product(11), $this->product(12)]);

        $this->assertSame(['cat_p_10', 'cat_p_11', 'cat_p_12'], $this->provider()->getCacheIdentities($parent));
    }

    public function testASimpleProductIdentifiesItselfOnly(): void
    {
        $this->assertSame(['cat_p_7'], $this->provider()->getCacheIdentities($this->product(7)));
    }

    public function testAProductThatIsNotAModelIdentifiesItselfOnly(): void
    {
        $product = $this->createStub(ProductInterface::class);
        $product->method('getId')->willReturn(9);

        $this->assertSame(['cat_p_9'], $this->provider()->getCacheIdentities($product));
        $this->assertSame([], $this->provider()->getVariantThresholds($product));
    }
}
