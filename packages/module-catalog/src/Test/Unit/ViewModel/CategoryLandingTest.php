<?php
/**
 * This file is part of the MageObsidian - Catalog project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Catalog\Test\Unit\ViewModel;

use Magento\Catalog\Helper\Image as ImageHelper;
use Magento\Catalog\Helper\Output as OutputHelper;
use Magento\Catalog\Model\Category;
use Magento\Catalog\Model\Product;
use Magento\Catalog\Model\ProductFactory;
use Magento\Catalog\Model\ResourceModel\Category\Collection as CategoryCollection;
use Magento\Catalog\Model\ResourceModel\Category\CollectionFactory as CategoryCollectionFactory;
use Magento\Framework\App\CacheInterface;
use Magento\Framework\App\Http\Context as HttpContext;
use Magento\Framework\Module\Manager as ModuleManager;
use Magento\Framework\Registry;
use Magento\Framework\Serialize\Serializer\Json;
use Magento\Store\Model\Store;
use Magento\Store\Model\StoreManagerInterface;
use MageObsidian\Catalog\Model\Category\LandingProductStats;
use MageObsidian\Catalog\ViewModel\CategoryLanding;
use MageObsidian\Storefront\Api\ImageSourceDecoratorInterface;
use MageObsidian\Storefront\Model\Category\PermissionScope;
use MageObsidian\Storefront\Model\Image\ImageSource;
use MageObsidian\Storefront\Model\Image\ImageSourceDecoratorPool;
use PHPUnit\Framework\TestCase;

class CategoryLandingTest extends TestCase
{
    protected function setUp(): void
    {
        if (!class_exists(Category::class)) {
            $this->markTestSkipped('Magento Catalog is not available in this runtime.');
        }
    }

    private function viewModel(
        ?Category $currentCategory,
        ?CategoryCollectionFactory $childrenFactory = null,
        ?LandingProductStats $stats = null,
        ?ImageHelper $imageHelper = null,
        ?OutputHelper $outputHelper = null,
        ?CacheInterface $cache = null,
        ?ImageSourceDecoratorInterface $decorator = null
    ): CategoryLanding {
        $registry = $this->createStub(Registry::class);
        $registry->method('registry')->willReturn($currentCategory);

        $store = $this->createStub(Store::class);
        $store->method('getId')->willReturn(2);
        $store->method('getWebsiteId')->willReturn(1);
        $storeManager = $this->createStub(StoreManagerInterface::class);
        $storeManager->method('getStore')->willReturn($store);

        $httpContext = $this->createStub(HttpContext::class);
        $httpContext->method('getValue')->willReturn(3);

        $productFactory = $this->createStub(ProductFactory::class);
        $productFactory->method('create')->willReturnCallback(fn (): Product => $this->getMockBuilder(Product::class)->disableOriginalConstructor()->onlyMethods([])->getMock());

        if ($cache === null) {
            $cache = $this->createStub(CacheInterface::class);
            $cache->method('load')->willReturn(false);
        }

        return new CategoryLanding(
            $registry,
            $childrenFactory ?? $this->createStub(CategoryCollectionFactory::class),
            $stats ?? $this->createStub(LandingProductStats::class),
            $imageHelper ?? $this->createStub(ImageHelper::class),
            $outputHelper ?? $this->createStub(OutputHelper::class),
            $productFactory,
            $storeManager,
            $cache,
            new Json(),
            $httpContext,
            $decorator ?? new ImageSourceDecoratorPool(),
            new PermissionScope($this->createStub(ModuleManager::class), $this->createStub(HttpContext::class))
        );
    }

    private function child(int $id, string $name, string $url, mixed $active = null): Category
    {
        $child = $this->createStub(Category::class);
        $child->method('getData')->willReturn($active);
        $child->method('getId')->willReturn($id);
        $child->method('getName')->willReturn($name);
        $child->method('getUrl')->willReturn($url);

        return $child;
    }

    private function childrenFactory(array $children, ?CategoryCollection &$collection = null): CategoryCollectionFactory
    {
        $collection = $this->createMock(CategoryCollection::class);
        $collection->method('addAttributeToSelect')->willReturnSelf();
        $collection->method('addAttributeToFilter')->willReturnSelf();
        $collection->method('addIsActiveFilter')->willReturnSelf();
        $collection->method('setOrder')->willReturnSelf();
        $collection->method('getIterator')->willReturn(new \ArrayIterator($children));

        $factory = $this->createStub(CategoryCollectionFactory::class);
        $factory->method('create')->willReturn($collection);

        return $factory;
    }

    private function parent(int $id = 20): Category
    {
        $parent = $this->createStub(Category::class);
        $parent->method('getId')->willReturn($id);

        return $parent;
    }

    public function testNoCurrentCategoryYieldsNoTiles(): void
    {
        $this->assertSame([], $this->viewModel(null)->getItems());
    }

    public function testNoCurrentCategoryYieldsNoDescription(): void
    {
        $this->assertSame('', $this->viewModel(null)->getDescriptionHtml());
    }

    public function testNoCurrentCategoryYieldsNoImage(): void
    {
        $this->assertNull($this->viewModel(null)->getImage());
    }

    public function testCategoryWithoutImageYieldsNoImage(): void
    {
        $category = $this->createStub(Category::class);
        $category->method('getImageUrl')->willReturn('');
        $category->method('getName')->willReturn('Tops');

        $this->assertNull($this->viewModel($category)->getImage());
    }

    public function testCategoryImageCarriesItsUrlAndTheCategoryNameAsAlternativeText(): void
    {
        $category = $this->createStub(Category::class);
        $category->method('getImageUrl')->willReturn('https://shop.test/media/catalog/category/tops.png');
        $category->method('getName')->willReturn('Tops');

        $this->assertSame(
            ['url' => 'https://shop.test/media/catalog/category/tops.png', 'alt' => 'Tops'],
            $this->viewModel($category)->getImage()
        );
    }

    public function testChildrenAreMappedToTilesFromASingleAggregateRead(): void
    {
        $stats = $this->createMock(LandingProductStats::class);
        $stats->expects($this->once())
            ->method('read')
            ->with([31, 32], 2, 1)
            ->willReturn([
                31 => ['count' => 50, 'product_id' => 101, 'image' => '/t/o/tops.jpg'],
                32 => ['count' => 0, 'product_id' => 0, 'image' => ''],
            ]);
        $imageHelper = $this->createMock(ImageHelper::class);
        $imageHelper->expects($this->once())
            ->method('init')
            ->with($this->callback(
                static fn (Product $product): bool => (int)$product->getId() === 101
                    && $product->getData('small_image') === '/t/o/tops.jpg'
            ), 'category_page_grid')
            ->willReturnSelf();
        $imageHelper->method('getUrl')->willReturn('https://shop.test/media/tops.jpg');
        $children = [
            $this->child(31, 'Tops', 'https://shop.test/women/tops.html'),
            $this->child(32, 'Bottoms', 'https://shop.test/women/bottoms.html'),
        ];

        $tiles = $this->viewModel($this->parent(), $this->childrenFactory($children), $stats, $imageHelper)->getItems();

        $this->assertSame([
            [
                'label' => 'Tops',
                'url' => 'https://shop.test/women/tops.html',
                'count' => 50,
                'image' => 'https://shop.test/media/tops.jpg',
            ],
            [
                'label' => 'Bottoms',
                'url' => 'https://shop.test/women/bottoms.html',
                'count' => 0,
                'image' => '',
            ],
        ], $tiles);
    }

    public function testDropsAChildThatCatalogPermissionsMarkedInactive(): void
    {
        $stats = $this->createMock(LandingProductStats::class);
        $stats->expects($this->once())->method('read')->with([32], 2, 1)->willReturn([]);
        $children = [
            $this->child(31, 'Wholesale', 'https://shop.test/women/wholesale.html', 0),
            $this->child(32, 'Bottoms', 'https://shop.test/women/bottoms.html', 1),
        ];

        $tiles = $this->viewModel($this->parent(), $this->childrenFactory($children), $stats)->getItems();

        $this->assertSame(['Bottoms'], array_column($tiles, 'label'));
    }

    public function testChildWithoutStatsRowIsAnEmptyTile(): void
    {
        $stats = $this->createStub(LandingProductStats::class);
        $stats->method('read')->willReturn([]);
        $children = [$this->child(31, 'Tops', 'https://shop.test/women/tops.html')];

        $tiles = $this->viewModel($this->parent(), $this->childrenFactory($children), $stats)->getItems();

        $this->assertSame(0, $tiles[0]['count']);
        $this->assertSame('', $tiles[0]['image']);
    }

    public function testSkipsTheAggregateReadWhenThereAreNoChildren(): void
    {
        $stats = $this->createMock(LandingProductStats::class);
        $stats->expects($this->never())->method('read');

        $this->assertSame([], $this->viewModel($this->parent(), $this->childrenFactory([]), $stats)->getItems());
    }

    public function testCachesTilesByStoreCategoryAndCustomerGroupWithCategoryAndProductTags(): void
    {
        $stats = $this->createStub(LandingProductStats::class);
        $stats->method('read')->willReturn([
            31 => ['count' => 2, 'product_id' => 101, 'image' => ''],
            32 => ['count' => 1, 'product_id' => 102, 'image' => ''],
        ]);
        $imageHelper = $this->createStub(ImageHelper::class);
        $imageHelper->method('init')->willReturnSelf();
        $imageHelper->method('getUrl')->willReturn('https://shop.test/media/p.jpg');
        $cache = $this->createMock(CacheInterface::class);
        $cache->method('load')->willReturn(false);
        $cache->expects($this->once())
            ->method('save')
            ->with(
                $this->isString(),
                'obsidian_category_landing_2_20_3',
                ['cat_c_20', 'cat_c_31', 'cat_p_101', 'cat_c_32', 'cat_p_102']
            );
        $children = [
            $this->child(31, 'Tops', 'https://shop.test/tops.html'),
            $this->child(32, 'Bottoms', 'https://shop.test/bottoms.html'),
        ];

        $this->viewModel($this->parent(), $this->childrenFactory($children), $stats, $imageHelper, null, $cache)
            ->getItems();
    }

    public function testServesCachedTilesWithoutQueryingCategoriesOrProducts(): void
    {
        $tiles = [['label' => 'Tops', 'url' => 'https://shop.test/tops.html', 'count' => 2, 'image' => 'x.jpg']];
        $cache = $this->createMock(CacheInterface::class);
        $cache->method('load')->with('obsidian_category_landing_2_20_3')
            ->willReturn(json_encode(['tiles' => $tiles, 'tags' => ['cat_c_20']]));
        $cache->expects($this->never())->method('save');
        $factory = $this->createMock(CategoryCollectionFactory::class);
        $factory->expects($this->never())->method('create');
        $stats = $this->createMock(LandingProductStats::class);
        $stats->expects($this->never())->method('read');

        $result = $this->viewModel($this->parent(), $factory, $stats, null, null, $cache)->getItems();

        $this->assertSame($tiles, $result);
    }

    private function categoryDescribedAs(?string $description): Category
    {
        $category = $this->createMock(Category::class);
        $category->method('__call')->willReturnCallback(
            static fn (string $method): ?string => $method === 'getDescription' ? $description : null
        );

        return $category;
    }

    public function testDescriptionIsRunThroughOutputFilter(): void
    {
        $category = $this->categoryDescribedAs('<p>Cut clean.</p>');

        $output = $this->createMock(OutputHelper::class);
        $output->expects($this->once())
            ->method('categoryAttribute')
            ->with($category, '<p>Cut clean.</p>', 'description')
            ->willReturn('<p>Cut clean.</p>');

        $vm = $this->viewModel($category, null, null, null, $output);

        $this->assertSame('<p>Cut clean.</p>', $vm->getDescriptionHtml());
    }

    public function testNoDescriptionYieldsEmptyString(): void
    {
        $category = $this->categoryDescribedAs(null);

        $this->assertSame('', $this->viewModel($category)->getDescriptionHtml());
    }

    public function testFiltersActiveChildrenThroughThePermissionAwareFilter(): void
    {
        $collection = null;
        $factory = $this->childrenFactory([], $collection);
        $collection->expects($this->once())->method('addIsActiveFilter')->willReturnSelf();
        $collection->expects($this->exactly(2))->method('addAttributeToFilter')->willReturnCallback(
            function (string $attribute) use ($collection): CategoryCollection {
                $this->assertContains($attribute, ['parent_id', 'include_in_menu']);

                return $collection;
            }
        );

        $this->assertSame([], $this->viewModel($this->parent(), $factory)->getItems());
    }

    public function testTileImagesGoThroughTheImageDecorator(): void
    {
        $stats = $this->createStub(LandingProductStats::class);
        $stats->method('read')->willReturn([31 => ['count' => 2, 'product_id' => 101, 'image' => '']]);
        $imageHelper = $this->createStub(ImageHelper::class);
        $imageHelper->method('init')->willReturnSelf();
        $imageHelper->method('getUrl')->willReturn('/media/tops.jpg');
        $decorator = $this->createStub(ImageSourceDecoratorInterface::class);
        $decorator->method('decorate')->willReturnCallback(
            static fn (ImageSource $source): ImageSource => $source->withSrc('https://cdn.test' . $source->getSrc())
        );
        $children = [$this->child(31, 'Tops', 'https://shop.test/tops.html')];

        $tiles = $this->viewModel(
            $this->parent(),
            $this->childrenFactory($children),
            $stats,
            $imageHelper,
            null,
            null,
            $decorator
        )->getItems();

        $this->assertSame('https://cdn.test/media/tops.jpg', $tiles[0]['image']);
    }
}
