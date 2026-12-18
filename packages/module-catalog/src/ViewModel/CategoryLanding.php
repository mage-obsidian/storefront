<?php
/**
 * This file is part of the MageObsidian - Catalog project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Catalog\ViewModel;

use Magento\Catalog\Api\Data\CategoryInterface;
use Magento\Catalog\Helper\Image as ImageHelper;
use Magento\Catalog\Helper\Output as OutputHelper;
use Magento\Catalog\Model\Category;
use Magento\Catalog\Model\Product;
use Magento\Catalog\Model\ProductFactory;
use Magento\Catalog\Model\ResourceModel\Category\CollectionFactory as CategoryCollectionFactory;
use Magento\Customer\Model\Context as CustomerContext;
use Magento\Framework\App\CacheInterface;
use Magento\Framework\App\Http\Context as HttpContext;
use Magento\Framework\App\ObjectManager;
use Magento\Framework\Registry;
use Magento\Framework\Serialize\SerializerInterface;
use Magento\Framework\View\Element\Block\ArgumentInterface;
use Magento\Store\Model\StoreManagerInterface;
use MageObsidian\Catalog\Model\Category\LandingProductStats;
use MageObsidian\Storefront\Api\ImageSourceDecoratorInterface;
use MageObsidian\Storefront\Model\Category\PermissionScope;
use MageObsidian\Storefront\Model\Image\ImageSource;
use Throwable;

class CategoryLanding implements ArgumentInterface
{
    public const string CACHE_KEY_PREFIX = 'obsidian_category_landing';
    private const TILE_IMAGE_ID = 'category_page_grid';

    private readonly PermissionScope $permissionScope;

    public function __construct(
        private readonly Registry $registry,
        private readonly CategoryCollectionFactory $categoryCollectionFactory,
        private readonly LandingProductStats $stats,
        private readonly ImageHelper $imageHelper,
        private readonly OutputHelper $outputHelper,
        private readonly ProductFactory $productFactory,
        private readonly StoreManagerInterface $storeManager,
        private readonly CacheInterface $cache,
        private readonly SerializerInterface $serializer,
        private readonly HttpContext $httpContext,
        private readonly ImageSourceDecoratorInterface $imageDecorator,
        ?PermissionScope $permissionScope = null
    ) {
        $this->permissionScope = $permissionScope ?? ObjectManager::getInstance()->get(PermissionScope::class);
    }

    public function getDescriptionHtml(): string
    {
        try {
            $category = $this->registry->registry('current_category');
            if (!$category instanceof CategoryInterface || !$category->getDescription()) {
                return '';
            }
            return (string)$this->outputHelper->categoryAttribute(
                $category,
                $category->getDescription(),
                'description'
            );
        } catch (Throwable) {
            return '';
        }
    }

    public function getImage(): ?array
    {
        try {
            $category = $this->registry->registry('current_category');
            if (!$category instanceof Category) {
                return null;
            }
            $url = (string)$category->getImageUrl();
            if ($url === '') {
                return null;
            }
            return ['url' => $url, 'alt' => (string)$category->getName()];
        } catch (Throwable) {
            return null;
        }
    }

    public function getItems(): array
    {
        try {
            $category = $this->registry->registry('current_category');
            if (!$category instanceof CategoryInterface) {
                return [];
            }
            return $this->tiles((int)$category->getId());
        } catch (Throwable) {
            return [];
        }
    }

    private function tiles(int $parentId): array
    {
        $store = $this->storeManager->getStore();
        $key = implode('_', [
            self::CACHE_KEY_PREFIX,
            (int)$store->getId(),
            $parentId,
            (int)$this->httpContext->getValue(CustomerContext::CONTEXT_GROUP),
        ]);

        $cached = $this->cache->load($key);
        if ($cached) {
            $payload = $this->serializer->unserialize($cached);
            if (is_array($payload) && isset($payload['tiles'])) {
                return $payload['tiles'];
            }
        }

        $payload = $this->build($parentId, (int)$store->getId(), (int)$store->getWebsiteId());
        $this->cache->save($this->serializer->serialize($payload), $key, $payload['tags']);

        return $payload['tiles'];
    }

    private function build(int $parentId, int $storeId, int $websiteId): array
    {
        $children = $this->categoryCollectionFactory->create();
        $children->addAttributeToSelect(['name', 'url_key', 'url_path', 'is_anchor'])
            ->addAttributeToFilter('parent_id', $parentId)
            ->addIsActiveFilter()
            ->addAttributeToFilter('include_in_menu', 1)
            ->setOrder('position', 'ASC');

        $categories = [];
        foreach ($children as $child) {
            if ($this->permissionScope->isDenied($child)) {
                continue;
            }
            $categories[(int)$child->getId()] = $child;
        }

        $tags = [Category::CACHE_TAG . '_' . $parentId];
        if ($categories === []) {
            return ['tiles' => [], 'tags' => $tags];
        }

        $stats = $this->stats->read(array_keys($categories), $storeId, $websiteId);

        $tiles = [];
        foreach ($categories as $id => $child) {
            $stat = $stats[$id] ?? ['count' => 0, 'product_id' => 0, 'image' => ''];
            $tags[] = Category::CACHE_TAG . '_' . $id;
            if ($stat['product_id'] > 0) {
                $tags[] = Product::CACHE_TAG . '_' . $stat['product_id'];
            }
            $tiles[] = [
                'label' => (string)$child->getName(),
                'url' => (string)$child->getUrl(),
                'count' => $stat['count'],
                'image' => $stat['count'] > 0 ? $this->imageUrl($stat['product_id'], $stat['image']) : '',
            ];
        }

        return ['tiles' => $tiles, 'tags' => array_values(array_unique($tags))];
    }

    private function imageUrl(int $productId, string $path): string
    {
        $product = $this->productFactory->create();
        $product->setData([
            'entity_id' => $productId,
            LandingProductStats::IMAGE_ATTRIBUTE => $path !== '' ? $path : null,
        ]);

        $url = (string)$this->imageHelper->init($product, self::TILE_IMAGE_ID)->getUrl();

        return $this->imageDecorator->decorate(new ImageSource($url))->getSrc();
    }
}
