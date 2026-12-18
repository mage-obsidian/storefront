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
            foreach (['from', 'where', 'order', 'limit'] as $method) {
                $select->method($method)->willReturnSelf();
            }
        }
        $connection = $this->createMock(AdapterInterface::class);
        $connection->expects($this->once())->method('select')->willReturn($select);
        $rows = [];
        foreach (array_reverse($pairs, true) as $productId => $itemId) {
            $rows[] = ['product_id' => (string)$productId, 'wishlist_item_id' => (string)$itemId];
        }
        $connection->expects($this->once())->method('fetchAll')->with($select)->willReturn($rows);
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
        $select->method('limit')->willReturnSelf();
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

    public function testBoundsTheRowsReadAndKeepsTheNewestItems(): void
    {
        $select = $this->createMock(Select::class);
        $select->method('from')->willReturnSelf();
        $select->method('where')->willReturnSelf();
        $select->expects($this->once())->method('order')->with('wishlist_item_id DESC')->willReturnSelf();
        $select->expects($this->once())->method('limit')->with(SavedProductsReader::MAX_ITEMS)->willReturnSelf();
        $reader = new SavedProductsReader($this->resource([], $select), $this->products([]), $this->visibility());

        $this->assertSame([], $reader->read(7, [1]));
    }

    public function testHasAFiniteLimitLargeEnoughForARealWishlist(): void
    {
        $this->assertGreaterThanOrEqual(100, SavedProductsReader::MAX_ITEMS);
        $this->assertLessThanOrEqual(1000, SavedProductsReader::MAX_ITEMS);
    }

    public function testReturnsItemsInAscendingItemOrderWhateverOrderTheDatabaseReturned(): void
    {
        $reader = new SavedProductsReader(
            $this->resource([56 => 3, 12 => 5, 34 => 9]),
            $this->products([12, 34, 56]),
            $this->visibility()
        );

        $this->assertSame([56 => 3, 12 => 5, 34 => 9], $reader->read(7, [1]));
    }

    public function testKeepsTheHighestItemIdWhenAProductIsSavedMoreThanOnce(): void
    {
        $connection = $this->createMock(AdapterInterface::class);
        $select = $this->createStub(Select::class);
        foreach (['from', 'where', 'order', 'limit'] as $method) {
            $select->method($method)->willReturnSelf();
        }
        $connection->method('select')->willReturn($select);
        $connection->method('fetchAll')->willReturn([
            ['product_id' => '12', 'wishlist_item_id' => '9'],
            ['product_id' => '12', 'wishlist_item_id' => '5'],
        ]);
        $resource = $this->createStub(ResourceConnection::class);
        $resource->method('getConnection')->willReturn($connection);
        $resource->method('getTableName')->willReturnArgument(0);
        $reader = new SavedProductsReader($resource, $this->products([12]), $this->visibility());

        $this->assertSame([12 => 9], $reader->read(7, [1]));
    }
}
