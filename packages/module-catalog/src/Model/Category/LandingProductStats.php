<?php
/**
 * This file is part of the MageObsidian - Catalog project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Catalog\Model\Category;

use Magento\Catalog\Api\Data\ProductInterface;
use Magento\Catalog\Model\Indexer\Category\Product\TableMaintainer;
use Magento\Catalog\Model\Product;
use Magento\Catalog\Model\Product\Visibility;
use Magento\Catalog\Model\ResourceModel\Product\CollectionFactory;
use Magento\CatalogInventory\Helper\Stock as StockHelper;
use Magento\Eav\Model\Config as EavConfig;
use Magento\Framework\App\ResourceConnection;
use Magento\Framework\DB\Select;
use Magento\Framework\EntityManager\MetadataPool;

class LandingProductStats
{
    public const string IMAGE_ATTRIBUTE = 'small_image';

    public function __construct(
        private readonly CollectionFactory $productCollectionFactory,
        private readonly Visibility $visibility,
        private readonly StockHelper $stockHelper,
        private readonly TableMaintainer $tableMaintainer,
        private readonly ResourceConnection $resource,
        private readonly EavConfig $eavConfig,
        private readonly MetadataPool $metadataPool
    ) {
    }

    public function read(array $categoryIds, int $storeId, int $websiteId): array
    {
        if ($categoryIds === []) {
            return [];
        }

        $products = $this->productCollectionFactory->create();
        $products->addWebsiteFilter($websiteId);
        $this->stockHelper->addIsInStockFilterToCollection($products);

        $connection = $products->getConnection();
        $index = $this->tableMaintainer->getMainTable($storeId);
        $aggregate = $products->getSelect()
            ->reset(Select::COLUMNS)
            ->join(
                ['landing_index' => $index],
                $connection->quoteInto('landing_index.product_id = e.entity_id AND landing_index.store_id = ?', $storeId),
                []
            )
            ->where('landing_index.category_id IN (?)', $categoryIds)
            ->where('landing_index.visibility IN (?)', $this->visibility->getVisibleInCatalogIds())
            ->columns([
                'category_id' => 'landing_index.category_id',
                'product_count' => new \Zend_Db_Expr('COUNT(DISTINCT e.entity_id)'),
                'representative_id' => new \Zend_Db_Expr('MIN(e.entity_id)'),
            ])
            ->group('landing_index.category_id');

        $linkField = $this->metadataPool->getMetadata(ProductInterface::class)->getLinkField();
        $imageAttributeId = (int)$this->eavConfig
            ->getAttribute(Product::ENTITY, self::IMAGE_ATTRIBUTE)
            ->getAttributeId();

        $select = $connection->select()
            ->from(['landing_stats' => $aggregate], ['category_id', 'product_count', 'representative_id'])
            ->joinLeft(
                ['landing_entity' => $this->resource->getTableName('catalog_product_entity')],
                'landing_entity.entity_id = landing_stats.representative_id',
                []
            )
            ->joinLeft(
                ['landing_image' => $this->resource->getTableName('catalog_product_entity_varchar')],
                $connection->quoteInto(
                    'landing_image.' . $linkField . ' = landing_entity.' . $linkField
                    . ' AND landing_image.store_id = 0 AND landing_image.attribute_id = ?',
                    $imageAttributeId
                ),
                ['image' => 'value']
            );

        $stats = [];
        foreach ($connection->fetchAll($select) as $row) {
            $stats[(int)$row['category_id']] = [
                'count' => (int)$row['product_count'],
                'product_id' => (int)$row['representative_id'],
                'image' => (string)($row['image'] ?? ''),
            ];
        }

        return $stats;
    }
}
