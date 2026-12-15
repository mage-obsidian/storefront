<?php
/**
 * This file is part of the MageObsidian - Wishlist project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Wishlist\Test\Unit\Model;

use Magento\Catalog\Model\Product\Visibility;
use Magento\Catalog\Model\ResourceModel\Product\Collection;
use Magento\Catalog\Model\ResourceModel\Product\CollectionFactory;
use Magento\Framework\App\ResourceConnection;
use Magento\Framework\DB\Adapter\AdapterInterface;
use Magento\Framework\DB\Select;
use MageObsidian\Wishlist\Model\SavedProductsReader;
use PHPUnit\Framework\TestCase;

class SavedProductsReaderTest extends TestCase
{
    protected function setUp(): void
    {
        if (!class_exists(Collection::class)) {
            $this->markTestSkipped('Magento Catalog is not available in this runtime.');
        }
    }

    private function resource(array $pairs, ?Select $select = null): ResourceConnection
    {
        if ($select === null) {
            $select = $this->createStub(Select::class);
            foreach (['from', 'where', 'order'] as $method) {
                $select->method($method)->willReturnSelf();
            }
        }
        $connection = $this->createMock(AdapterInterface::class);
        $connection->expects($this->once())->method('select')->willReturn($select);
        $connection->expects($this->once())->method('fetchPairs')->with($select)->willReturn($pairs);
        $resource = $this->createStub(ResourceConnection::class);
        $resource->method('getConnection')->willReturn($connection);
        $resource->method('getTableName')->willReturnArgument(0);

        return $resource;
    }

    private function select(array &$wheres): Select
    {
        $select = $this->createMock(Select::class);
        $select->method('from')->willReturnSelf();
        $select->method('order')->willReturnSelf();
        $select->method('where')->willReturnCallback(
            function (string $condition, mixed $value) use (&$wheres, $select): Select {
                $wheres[$condition] = $value;

                return $select;
            }
        );

        return $select;
    }

    private function visibility(): Visibility
    {
        $visibility = $this->createStub(Visibility::class);
        $visibility->method('getVisibleInSiteIds')->willReturn([2, 3, 4]);

        return $visibility;
    }

    private function products(array $visibleIds, ?Collection &$collection = null): CollectionFactory
    {
        $collection = $this->createMock(Collection::class);
        $collection->method('addIdFilter')->willReturnSelf();
        $collection->method('setVisibility')->willReturnSelf();
        $collection->method('addAttributeToFilter')->willReturnSelf();
        $collection->method('getAllIds')->willReturn($visibleIds);
        $factory = $this->createStub(CollectionFactory::class);
        $factory->method('create')->willReturn($collection);

        return $factory;
    }

    public function testReturnsNothingForAMissingWishlistWithoutTouchingTheDatabase(): void
    {
        $resource = $this->createMock(ResourceConnection::class);
        $resource->expects($this->never())->method('getConnection');
        $factory = $this->createMock(CollectionFactory::class);
        $factory->expects($this->never())->method('create');
        $reader = new SavedProductsReader($resource, $factory, $this->visibility());

        $this->assertSame([], $reader->read(0, [1]));
        $this->assertSame([], $reader->read(5, []));
    }

    public function testFiltersItemsByWishlistAndSharedStores(): void
    {
        $wheres = [];
        $reader = new SavedProductsReader(
            $this->resource([], $this->select($wheres)),
            $this->products([]),
            $this->visibility()
        );

        $this->assertSame([], $reader->read(7, [1, 2]));
        $this->assertSame(['wishlist_id = ?' => 7, 'store_id IN (?)' => [1, 2]], $wheres);
    }

    public function testKeepsOnlyProductsVisibleInTheCatalogWithOneProductQuery(): void
    {
        $factory = $this->products(['12', '34']);
        $reader = new SavedProductsReader(
            $this->resource(['12' => '5', '34' => '9', '56' => '11']),
            $factory,
            $this->visibility()
        );

        $this->assertSame([12 => 5, 34 => 9], $reader->read(7, [1]));
    }

    public function testAppliesVisibilityStatusAndIdFiltersToTheProductCollection(): void
    {
        $collection = null;
        $factory = $this->products([12], $collection);
        $collection->expects($this->once())->method('addIdFilter')->with([12, 34])->willReturnSelf();
        $collection->expects($this->once())->method('setVisibility')->with([2, 3, 4])->willReturnSelf();
        $collection->expects($this->once())->method('addAttributeToFilter')->with('status', 1)->willReturnSelf();
        $reader = new SavedProductsReader($this->resource([12 => 5, 34 => 9]), $factory, $this->visibility());

        $this->assertSame([12 => 5], $reader->read(7, [1]));
    }
}
