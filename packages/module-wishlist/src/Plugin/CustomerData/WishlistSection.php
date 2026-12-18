<?php
/**
 * This file is part of the MageObsidian - Wishlist project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Wishlist\Plugin\CustomerData;

use Magento\Framework\App\ObjectManager;
use Magento\Framework\UrlInterface;
use Magento\Wishlist\CustomerData\Wishlist;
use Magento\Wishlist\Helper\Data as WishlistHelper;
use MageObsidian\ModernFrontend\Service\Theme\ObsidianThemeDetector;
use MageObsidian\Wishlist\Model\SavedProductsReader;
use Psr\Log\LoggerInterface;
use Throwable;

class WishlistSection
{
    private readonly ObsidianThemeDetector $themeDetector;

    public function __construct(
        private readonly WishlistHelper $wishlistHelper,
        private readonly UrlInterface $url,
        private readonly SavedProductsReader $reader,
        private readonly LoggerInterface $logger,
        ?ObsidianThemeDetector $themeDetector = null
    ) {
        $this->themeDetector = $themeDetector ?? ObjectManager::getInstance()->get(ObsidianThemeDetector::class);
    }

    public function afterGetSectionData(Wishlist $subject, array $result): array
    {
        if (!$this->themeDetector->isActive()) {
            return $result;
        }

        $itemIds = $this->resolveItemIds();
        $saved = [];
        foreach ($itemIds as $productId => $itemId) {
            $saved[$productId] = $this->url->getUrl('wishlist/index/remove', ['item' => $itemId]);
        }

        $result['ids'] = array_keys($itemIds);
        $result['itemIds'] = $itemIds;
        $result['saved'] = $saved;
        $result['count'] = count($itemIds);

        return $result;
    }

    /**
     * @return array<int, int>
     */
    private function resolveItemIds(): array
    {
        try {
            $wishlist = $this->wishlistHelper->getWishlist();

            return $this->reader->read(
                (int)$wishlist->getId(),
                array_map('intval', (array)$wishlist->getSharedStoreIds())
            );
        } catch (Throwable $exception) {
            $this->logger->error($exception->getMessage(), ['exception' => $exception]);

            return [];
        }
    }
}
