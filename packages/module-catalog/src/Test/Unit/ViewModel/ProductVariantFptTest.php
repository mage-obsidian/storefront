<?php
/**
 * This file is part of the MageObsidian - Catalog project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Catalog\Test\Unit\ViewModel;

use Magento\Catalog\Model\Product;
use Magento\ConfigurableProduct\Model\Product\Type\Configurable;
use Magento\Framework\Registry;
use Magento\Framework\Serialize\Serializer\Json;
use MageObsidian\Catalog\Service\Product\VariantFpt;
use MageObsidian\Catalog\ViewModel\ProductVariantFpt;
use PHPUnit\Framework\TestCase;

class ProductVariantFptTest extends TestCase
{
    protected function setUp(): void
    {
        if (!class_exists(Configurable::class)) {
            $this->markTestSkipped('Magento ConfigurableProduct is not available in this runtime.');
        }
    }

    private function viewModel(?Product $product, VariantFpt $service): ProductVariantFpt
    {
        $registry = $this->createStub(Registry::class);
        $registry->method('registry')->with('current_product')->willReturn($product);

        return new ProductVariantFpt($registry, $service, new Json());
    }

    private function configurable(array $children): Product
    {
        $type = $this->createStub(Configurable::class);
        $type->method('getUsedProducts')->willReturn($children);
        $product = $this->createStub(Product::class);
        $product->method('getTypeId')->willReturn('configurable');
        $product->method('getTypeInstance')->willReturn($type);

        return $product;
    }

    public function testBuildsTheMapFromTheConfigurableChildren(): void
    {
        $children = [$this->createStub(Product::class)];
        $service = $this->createMock(VariantFpt::class);
        $service->expects($this->once())->method('build')->with($children)->willReturn([
            'display' => ['lines' => true, 'total' => false],
            'variants' => [10 => ['total' => 2.5, 'lines' => []]],
        ]);

        $json = $this->viewModel($this->configurable($children), $service)->getJson();

        $this->assertSame(
            ['display' => ['lines' => true, 'total' => false], 'variants' => ['10' => ['total' => 2.5, 'lines' => []]]],
            json_decode($json, true)
        );
    }

    public function testNonConfigurableProductsGetAnEmptyMap(): void
    {
        $product = $this->createStub(Product::class);
        $product->method('getTypeId')->willReturn('simple');
        $service = $this->createMock(VariantFpt::class);
        $service->expects($this->once())->method('build')->with([])->willReturn(['display' => [], 'variants' => []]);

        $this->viewModel($product, $service)->getData();
    }

    public function testNoCurrentProductGetsAnEmptyMap(): void
    {
        $service = $this->createMock(VariantFpt::class);
        $service->expects($this->once())->method('build')->with([])->willReturn(['display' => [], 'variants' => []]);

        $this->viewModel(null, $service)->getData();
    }

    public function testAFailingChildLookupDegradesToAnEmptyMap(): void
    {
        $type = $this->createStub(Configurable::class);
        $type->method('getUsedProducts')->willThrowException(new \RuntimeException('boom'));
        $product = $this->createStub(Product::class);
        $product->method('getTypeId')->willReturn('configurable');
        $product->method('getTypeInstance')->willReturn($type);
        $service = $this->createMock(VariantFpt::class);
        $service->expects($this->once())->method('build')->with([])->willReturn(['display' => [], 'variants' => []]);

        $this->viewModel($product, $service)->getData();
    }
}
