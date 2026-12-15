<?php
/**
 * This file is part of the MageObsidian - Wishlist project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Wishlist\Model;

use Magento\Catalog\Model\Product\Attribute\Source\Status;
use Magento\Catalog\Model\Product\Visibility;
use Magento\Catalog\Model\ResourceModel\Product\CollectionFactory;
use Magento\Framework\App\ResourceConnection;

class SavedProductsReader
{
    public function __construct(
        private readonly ResourceConnection $resource,
        private readonly CollectionFactory $productCollectionFactory,
        private readonly Visibility $visibility
    ) {
    }

    public function read(int $wishlistId, array $storeIds): array
    {
        if ($wishlistId <= 0 || $storeIds === []) {
            return [];
        }

        $connection = $this->resource->getConnection();
        $select = $connection->select()
            ->from($this->resource->getTableName('wishlist_item'), ['product_id', 'wishlist_item_id'])
            ->where('wishlist_id = ?', $wishlistId)
            ->where('store_id IN (?)', $storeIds)
            ->order('wishlist_item_id ASC');

        $pairs = [];
        foreach ($connection->fetchPairs($select) as $productId => $itemId) {
            $pairs[(int)$productId] = (int)$itemId;
        }
        if ($pairs === []) {
            return [];
        }

        $visibleIds = $this->productCollectionFactory->create()
            ->addIdFilter(array_keys($pairs))
            ->setVisibility($this->visibility->getVisibleInSiteIds())
            ->addAttributeToFilter('status', Status::STATUS_ENABLED)
            ->getAllIds();

        return array_intersect_key($pairs, array_flip(array_map('intval', $visibleIds)));
    }
}
