<?php
/**
 * This file is part of the MageObsidian - Catalog project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Catalog\Test\Unit\Plugin\ConfigurableProduct;

use Magento\Catalog\Model\Product;
use Magento\ConfigurableProduct\Model\Product\Type\Configurable;
use Magento\Framework\App\ResourceConnection;
use Magento\Framework\DB\Adapter\AdapterInterface;
use Magento\Framework\DB\Select;
use MageObsidian\Catalog\Model\Weee\TaxBatch;
use MageObsidian\Catalog\Plugin\ConfigurableProduct\ExpectWeeeTaxForUsedProducts;
use PHPUnit\Framework\TestCase;

class ExpectWeeeTaxForUsedProductsTest extends TestCase
{
    private int $queries = 0;

    private Configurable $subject;

    protected function setUp(): void
    {
        if (!class_exists(Configurable::class)) {
            $this->markTestSkipped('Magento ConfigurableProduct is not available in this runtime.');
        }
        $this->subject = $this->createMock(Configurable::class);
    }

    public function testWarmsEveryVariantInOneStatementWhateverTheLoadPath(): void
    {
        $batch = new TaxBatch($this->resource());
        $plugin = new ExpectWeeeTaxForUsedProducts($batch);
        $variants = [$this->product(11), $this->product(12), $this->product(13)];

        $this->assertSame($variants, $plugin->afterGetUsedProducts($this->subject, $variants));
        $this->assertSame([], $batch->rowsFor('US', '0', 1, 1, 11));
        $this->assertSame([], $batch->rowsFor('US', '0', 1, 1, 12));
        $this->assertSame([], $batch->rowsFor('US', '0', 1, 1, 13));
        $this->assertSame(1, $this->queries);
    }

    public function testCoversTheSalableVariantsToo(): void
    {
        $batch = new TaxBatch($this->resource());
        $plugin = new ExpectWeeeTaxForUsedProducts($batch);
        $variants = [$this->product(21), $this->product(22)];

        $this->assertSame($variants, $plugin->afterGetSalableUsedProducts($this->subject, $variants));
        $this->assertSame([], $batch->rowsFor('US', '0', 1, 1, 22));
        $this->assertSame(1, $this->queries);
    }

    public function testRecordsNothingForAConfigurableWithoutVariants(): void
    {
        $batch = new TaxBatch($this->resource());
        $plugin = new ExpectWeeeTaxForUsedProducts($batch);

        $this->assertSame([], $plugin->afterGetUsedProducts($this->subject, []));
        $this->assertNull($batch->rowsFor('US', '0', 1, 1, 11));
        $this->assertSame(0, $this->queries);
    }

    private function product(int $id): Product
    {
        $product = $this->createMock(Product::class);
        $product->method('getId')->willReturn((string)$id);

        return $product;
    }

    private function resource(): ResourceConnection
    {
        $select = $this->createMock(Select::class);
        foreach (['from', 'joinLeft', 'joinInner', 'where', 'order'] as $method) {
            $select->method($method)->willReturnSelf();
        }

        $connection = $this->createMock(AdapterInterface::class);
        $connection->method('select')->willReturn($select);
        $connection->method('fetchAll')->willReturnCallback(function (): array {
            $this->queries++;

            return [];
        });

        $resource = $this->createMock(ResourceConnection::class);
        $resource->method('getConnection')->willReturn($connection);
        $resource->method('getTableName')->willReturnArgument(0);

        return $resource;
    }
}
