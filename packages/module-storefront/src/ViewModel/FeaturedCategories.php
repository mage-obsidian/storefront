<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\ViewModel;

use Magento\Catalog\Model\ResourceModel\Category\CollectionFactory;
use Magento\Framework\App\ObjectManager;
use Magento\Framework\View\Element\Block\ArgumentInterface;
use Magento\Store\Model\StoreManagerInterface;
use MageObsidian\Storefront\Model\Category\PermissionScope;
use MageObsidian\Storefront\Model\Category\RequestPathResolver;
use Throwable;

/**
 * Category tiles for the designed home: the store's top-level, in-menu
 * categories with their image, capped at a small count. Consumed from Twig as
 * `block.getFeatured().getItems()`. Shares the nav's category source, adding the
 * image; on a store with no menu categories (or any failure) it returns an empty
 * list and the home simply renders without the grid.
 */
class FeaturedCategories implements ArgumentInterface
{
    private readonly PermissionScope $permissionScope;

    /**
     * @param CollectionFactory $categoryCollectionFactory
     * @param StoreManagerInterface $storeManager
     * @param RequestPathResolver $requestPathResolver
     * @param int $limit
     * @param PermissionScope|null $permissionScope
     */
    public function __construct(
        private readonly CollectionFactory $categoryCollectionFactory,
        private readonly StoreManagerInterface $storeManager,
        private readonly RequestPathResolver $requestPathResolver,
        private readonly int $limit = 4,
        ?PermissionScope $permissionScope = null
    ) {
        $this->permissionScope = $permissionScope ?? ObjectManager::getInstance()->get(PermissionScope::class);
    }

    /**
     * Top-level menu categories as tiles, capped at the configured limit.
     *
     * @return array<int, array{label: string, url: string, image: string}>
     */
    public function getItems(): array
    {
        try {
            return $this->loadCategories();
        } catch (Throwable) {
            return [];
        }
    }

    /**
     * Load top-level, in-menu categories with their image, capped at the limit.
     *
     * @return array<int, array{label: string, url: string, image: string}>
     */
    private function loadCategories(): array
    {
        $store = $this->storeManager->getStore();

        $collection = $this->categoryCollectionFactory->create();
        $collection->addAttributeToSelect(['name', 'url_key', 'url_path', 'image'])
            ->addAttributeToFilter('parent_id', (int)$store->getRootCategoryId())
            ->addIsActiveFilter()
            ->addAttributeToFilter('include_in_menu', 1)
            ->setOrder('position', 'ASC')
            ->setPageSize($this->limit);

        $categoriesById = [];
        foreach ($collection as $category) {
            if ($this->permissionScope->isDenied($category)) {
                continue;
            }
            $categoriesById[(int)$category->getId()] = $category;
        }

        $this->requestPathResolver->seed($categoriesById, (int)$store->getId());

        $items = [];
        foreach ($categoriesById as $category) {
            $items[] = [
                'label' => (string)$category->getName(),
                'url' => (string)$category->getUrl(),
                'image' => (string)$category->getImageUrl(),
            ];
        }

        return $items;
    }
}
