<?php
/**
 * This file is part of the MageObsidian - InventoryCatalog project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\InventoryCatalog\Test\Unit\Model;

require_once __DIR__ . '/../Stub/MultiSourceInventory.php';

use Magento\Catalog\Model\Product;
use Magento\ConfigurableProduct\Model\Product\Type\Configurable;
use Magento\Framework\App\Config\ScopeConfigInterface;
use Magento\InventoryApi\Api\Data\StockInterface;
use Magento\InventorySalesApi\Api\AreProductsSalableInterface;
use Magento\InventorySalesApi\Api\Data\IsProductSalableResultInterface;
use Magento\InventorySalesApi\Api\GetProductSalableQtyInterface;
use Magento\InventorySalesApi\Api\StockResolverInterface;
use Magento\Store\Api\Data\WebsiteInterface;
use Magento\Store\Model\StoreManagerInterface;
use MageObsidian\Catalog\Api\ProductStockMessageProviderInterface;
use MageObsidian\InventoryCatalog\Model\MsiProductStockMessageProvider;
use PHPUnit\Framework\TestCase;

class MsiProductStockMessageProviderTest extends TestCase
{
    protected function setUp(): void
    {
        if (!class_exists(Product::class)) {
            $this->markTestSkipped('Magento Catalog is not available in this runtime.');
        }
    }

    private function product(int $id, string $sku, ?array $children = null): Product
    {
        $product = $this->createStub(Product::class);
        $product->method('getId')->willReturn($id);
        $product->method('getSku')->willReturn($sku);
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

    private function salability(string $sku, bool $salable): IsProductSalableResultInterface
    {
        $result = $this->createStub(IsProductSalableResultInterface::class);
        $result->method('getSku')->willReturn($sku);
        $result->method('isSalable')->willReturn($salable);

        return $result;
    }

    private function provider(
        array $salable,
        array $quantities = [],
        float $threshold = 5.0,
        ?AreProductsSalableInterface $areSalable = null,
        ?GetProductSalableQtyInterface $salableQty = null,
        ?StockResolverInterface $resolver = null
    ): MsiProductStockMessageProvider {
        if ($resolver === null) {
            $stock = $this->createStub(StockInterface::class);
            $stock->method('getStockId')->willReturn(3);
            $resolver = $this->createStub(StockResolverInterface::class);
            $resolver->method('execute')->willReturn($stock);
        }
        if ($areSalable === null) {
            $areSalable = $this->createStub(AreProductsSalableInterface::class);
            $areSalable->method('execute')->willReturnCallback(
                fn (array $skus): array => array_map(
                    fn (string $sku): IsProductSalableResultInterface => $this->salability($sku, $salable[$sku] ?? false),
                    $skus
                )
            );
        }
        if ($salableQty === null) {
            $salableQty = $this->createStub(GetProductSalableQtyInterface::class);
            $salableQty->method('execute')->willReturnCallback(
                static fn (string $sku): float => $quantities[$sku] ?? 100.0
            );
        }
        $website = $this->createStub(WebsiteInterface::class);
        $website->method('getCode')->willReturn('base');
        $storeManager = $this->createStub(StoreManagerInterface::class);
        $storeManager->method('getWebsite')->willReturn($website);
        $config = $this->createStub(ScopeConfigInterface::class);
        $config->method('getValue')->willReturn((string)$threshold);

        return new MsiProductStockMessageProvider($resolver, $areSalable, $salableQty, $config, $storeManager);
    }

    public function testItImplementsTheNeutralSeam(): void
    {
        $this->assertInstanceOf(ProductStockMessageProviderInterface::class, $this->provider([]));
    }

    public function testASalableProductAboveTheThresholdHasNothingLeftToSay(): void
    {
        $provider = $this->provider(['TEE' => true], ['TEE' => 100.0]);

        $this->assertSame(['inStock' => true, 'left' => null], $provider->getAvailability($this->product(7, 'TEE')));
    }

    public function testASalableProductAtTheThresholdReportsTheSalableQuantityLeft(): void
    {
        $provider = $this->provider(['TEE' => true], ['TEE' => 3.0]);

        $this->assertSame(['inStock' => true, 'left' => 3], $provider->getAvailability($this->product(7, 'TEE')));
    }

    public function testAnUnsalableProductIsOutOfStockAndItsQuantityIsNotRead(): void
    {
        $salableQty = $this->createMock(GetProductSalableQtyInterface::class);
        $salableQty->expects($this->never())->method('execute');
        $provider = $this->provider(['TEE' => false], [], 5.0, null, $salableQty);

        $this->assertSame(['inStock' => false, 'left' => null], $provider->getAvailability($this->product(7, 'TEE')));
    }

    public function testAZeroThresholdNeverReadsQuantities(): void
    {
        $salableQty = $this->createMock(GetProductSalableQtyInterface::class);
        $salableQty->expects($this->never())->method('execute');
        $provider = $this->provider(['TEE' => true], [], 0.0, null, $salableQty);

        $this->assertSame(['inStock' => true, 'left' => null], $provider->getAvailability($this->product(7, 'TEE')));
    }

    public function testTheStockIsTheOneOfTheWebsiteSalesChannel(): void
    {
        $stock = $this->createStub(StockInterface::class);
        $stock->method('getStockId')->willReturn(9);
        $resolver = $this->createMock(StockResolverInterface::class);
        $resolver->expects($this->once())->method('execute')->with('website', 'base')->willReturn($stock);
        $areSalable = $this->createMock(AreProductsSalableInterface::class);
        $areSalable->expects($this->once())->method('execute')->with(['TEE'], 9)->willReturn([$this->salability('TEE', true)]);
        $provider = $this->provider([], [], 5.0, $areSalable, null, $resolver);

        $provider->getAvailability($this->product(7, 'TEE'));
    }

    public function testEveryVariantIsResolvedInASingleSalabilityPass(): void
    {
        $areSalable = $this->createMock(AreProductsSalableInterface::class);
        $areSalable->expects($this->once())->method('execute')->with(['RED-S', 'RED-M', 'BLUE-S'], 3)->willReturn([
            $this->salability('RED-S', true),
            $this->salability('RED-M', true),
            $this->salability('BLUE-S', false),
        ]);
        $parent = $this->product(10, 'TEE', [
            $this->product(11, 'RED-S'),
            $this->product(12, 'RED-M'),
            $this->product(13, 'BLUE-S'),
        ]);
        $provider = $this->provider([], ['RED-S' => 2.0, 'RED-M' => 80.0], 5.0, $areSalable);

        $this->assertSame([
            11 => ['inStock' => true, 'left' => 2],
            12 => ['inStock' => true, 'left' => null],
            13 => ['inStock' => false, 'left' => null],
        ], $provider->getVariantThresholds($parent));
    }

    public function testAProductThatIsNotConfigurableHasNoVariantThresholds(): void
    {
        $areSalable = $this->createMock(AreProductsSalableInterface::class);
        $areSalable->expects($this->never())->method('execute');

        $this->assertSame([], $this->provider([], [], 5.0, $areSalable)->getVariantThresholds($this->product(7, 'TEE')));
    }

    public function testAFailingInventoryServiceDegradesWithoutBreakingThePage(): void
    {
        $areSalable = $this->createStub(AreProductsSalableInterface::class);
        $areSalable->method('execute')->willThrowException(new \RuntimeException('no stock'));
        $provider = $this->provider([], [], 5.0, $areSalable);
        $parent = $this->product(10, 'TEE', [$this->product(11, 'RED-S')]);

        $this->assertNull($provider->getAvailability($this->product(7, 'TEE')));
        $this->assertSame([], $provider->getVariantThresholds($parent));
    }

    public function testTheCacheIdentitiesCarryTheProductVariantAndStockTags(): void
    {
        $parent = $this->product(10, 'TEE', [$this->product(11, 'RED-S'), $this->product(12, 'RED-M')]);

        $this->assertSame(
            ['cat_p_10', 'cat_p_11', 'cat_p_12', 'obsidian_inventory_stock_3'],
            $this->provider([])->getCacheIdentities($parent)
        );
    }

    public function testTheCacheIdentitiesStillCoverTheProductWhenTheStockCannotBeResolved(): void
    {
        $resolver = $this->createStub(StockResolverInterface::class);
        $resolver->method('execute')->willThrowException(new \RuntimeException('no channel'));

        $this->assertSame(
            ['cat_p_7', 'obsidian_inventory_stock'],
            $this->provider([], [], 5.0, null, null, $resolver)->getCacheIdentities($this->product(7, 'TEE'))
        );
    }
}
