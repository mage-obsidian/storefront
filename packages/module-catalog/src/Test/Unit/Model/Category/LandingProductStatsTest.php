<?php
/**
 * This file is part of the MageObsidian - Catalog project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Catalog\Test\Unit\Model\Category;

use Magento\Catalog\Model\Indexer\Category\Product\TableMaintainer;
use Magento\Catalog\Model\Product\Visibility;
use Magento\Catalog\Model\ResourceModel\Product\Collection;
use Magento\Catalog\Model\ResourceModel\Product\CollectionFactory;
use Magento\CatalogInventory\Helper\Stock as StockHelper;
use Magento\Eav\Model\Config as EavConfig;
use Magento\Eav\Model\Entity\Attribute\AbstractAttribute;
use Magento\Framework\App\ResourceConnection;
use Magento\Framework\DB\Adapter\AdapterInterface;
use Magento\Framework\DB\Select;
use Magento\Framework\EntityManager\EntityMetadataInterface;
use Magento\Framework\EntityManager\MetadataPool;
use MageObsidian\Catalog\Model\Category\LandingProductStats;
use PHPUnit\Framework\TestCase;

class LandingProductStatsTest extends TestCase
{
    protected function setUp(): void
    {
        if (!class_exists(Collection::class)) {
            $this->markTestSkipped('Magento Catalog is not available in this runtime.');
        }
    }

    private function subject(array $rows, ?StockHelper $stockHelper = null, ?CollectionFactory $factory = null): array
    {
        $calls = new \ArrayObject();
        $aggregate = $this->createMock(Select::class);
        foreach (['reset', 'join', 'where', 'columns', 'group'] as $method) {
            $aggregate->method($method)->willReturnCallback(
                function (mixed ...$arguments) use ($calls, $method, $aggregate): Select {
                    $calls[$method][] = $arguments;

                    return $aggregate;
                }
            );
        }

        $outer = $this->createMock(Select::class);
        $outer->method('from')->willReturnCallback(
            function (mixed ...$arguments) use ($calls, $outer): Select {
                $calls['from'][] = $arguments;

                return $outer;
            }
        );
        $outer->method('joinLeft')->willReturnCallback(
            function (mixed ...$arguments) use ($calls, $outer): Select {
                $calls['joinLeft'][] = $arguments;

                return $outer;
            }
        );

        $connection = $this->createMock(AdapterInterface::class);
        $connection->method('quoteInto')->willReturnCallback(
            static fn (string $text, mixed $value): string => str_replace('?', (string)$value, $text)
        );
        $connection->method('select')->willReturn($outer);
        $connection->expects($this->once())->method('fetchAll')->with($outer)->willReturn($rows);

        $collection = $this->createMock(Collection::class);
        $collection->expects($this->once())->method('addWebsiteFilter')->with(1)->willReturnSelf();
        $collection->method('getConnection')->willReturn($connection);
        $collection->method('getSelect')->willReturn($aggregate);

        $factory ??= $this->createStub(CollectionFactory::class);
        if ($factory instanceof \PHPUnit\Framework\MockObject\Stub) {
            $factory->method('create')->willReturn($collection);
        }

        $visibility = $this->createStub(Visibility::class);
        $visibility->method('getVisibleInCatalogIds')->willReturn([2, 4]);

        $stock = $stockHelper ?? $this->createStub(StockHelper::class);

        $tableMaintainer = $this->createStub(TableMaintainer::class);
        $tableMaintainer->method('getMainTable')->willReturn('catalog_category_product_index_store2');

        $resource = $this->createStub(ResourceConnection::class);
        $resource->method('getTableName')->willReturnArgument(0);

        $attribute = $this->createStub(AbstractAttribute::class);
        $attribute->method('getAttributeId')->willReturn(87);
        $eav = $this->createStub(EavConfig::class);
        $eav->method('getAttribute')->willReturn($attribute);

        $metadata = $this->createStub(EntityMetadataInterface::class);
        $metadata->method('getLinkField')->willReturn('entity_id');
        $pool = $this->createStub(MetadataPool::class);
        $pool->method('getMetadata')->willReturn($metadata);

        $stats = new LandingProductStats($factory, $visibility, $stock, $tableMaintainer, $resource, $eav, $pool);

        return [$stats, $calls, $collection, $connection];
    }

    public function testReturnsNothingWithoutCategoriesAndRunsNoQuery(): void
    {
        $factory = $this->createMock(CollectionFactory::class);
        $factory->expects($this->never())->method('create');
        $stats = new LandingProductStats(
            $factory,
            $this->createStub(Visibility::class),
            $this->createStub(StockHelper::class),
            $this->createStub(TableMaintainer::class),
            $this->createStub(ResourceConnection::class),
            $this->createStub(EavConfig::class),
            $this->createStub(MetadataPool::class)
        );

        $this->assertSame([], $stats->read([], 2, 1));
    }

    public function testMapsTheSingleAggregateRowsByCategory(): void
    {
        [$stats] = $this->subject([
            ['category_id' => '31', 'product_count' => '12', 'representative_id' => '101', 'image' => '/t/o/tops.jpg'],
            ['category_id' => '32', 'product_count' => '1', 'representative_id' => '102', 'image' => null],
        ]);

        $this->assertSame([
            31 => ['count' => 12, 'product_id' => 101, 'image' => '/t/o/tops.jpg'],
            32 => ['count' => 1, 'product_id' => 102, 'image' => ''],
        ], $stats->read([31, 32], 2, 1));
    }

    public function testFiltersByWebsiteStockVisibilityAndChildCategoriesInOneSelect(): void
    {
        $stock = $this->createMock(StockHelper::class);
        $stock->expects($this->once())->method('addIsInStockFilterToCollection');
        [$stats, $calls] = $this->subject([], $stock);

        $stats->read([31, 32], 2, 1);

        $wheres = array_column($calls['where'], 1, 0);
        $this->assertSame([31, 32], $wheres['landing_index.category_id IN (?)']);
        $this->assertSame([2, 4], $wheres['landing_index.visibility IN (?)']);
        $this->assertSame('catalog_category_product_index_store2', $calls['join'][0][0]['landing_index']);
        $this->assertStringContainsString('landing_index.store_id = 2', $calls['join'][0][1]);
        $this->assertSame([['landing_index.category_id']], $calls['group']);
    }

    public function testReadsTheRepresentativeImageInTheSameStatement(): void
    {
        [$stats, $calls] = $this->subject([]);

        $stats->read([31], 2, 1);

        $this->assertCount(1, $calls['from']);
        $this->assertCount(2, $calls['joinLeft']);
        $this->assertStringContainsString('attribute_id = 87', $calls['joinLeft'][1][1]);
        $this->assertStringContainsString('store_id = 0', $calls['joinLeft'][1][1]);
    }
}
