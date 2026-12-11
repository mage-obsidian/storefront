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
use Magento\Framework\DB\Select;
use Magento\Framework\UrlInterface;
use Magento\Wishlist\CustomerData\Wishlist;
use Magento\Wishlist\Helper\Data as WishlistHelper;
use MageObsidian\ModernFrontend\Service\Theme\ObsidianThemeDetector;
use Throwable;

/**
 * Attaches `saved` (product id → remove url) to the wishlist section so the
 * heart reflects every membership; the native `items` cap at three. (Price
 * rendering itself is handled now that product.price.render.default is restored.)
 */
class WishlistSection
{
    private readonly ObsidianThemeDetector $themeDetector;

    public function __construct(
        private readonly WishlistHelper $wishlistHelper,
        private readonly UrlInterface $url,
        ?ObsidianThemeDetector $themeDetector = null
    ) {
        $this->themeDetector = $themeDetector ?? ObjectManager::getInstance()->get(ObsidianThemeDetector::class);
    }

    /**
     * Attach the `saved` map to the section payload.
     *
     * @param Wishlist $subject
     * @param array $result
     * @return array
     */
    public function afterGetSectionData(Wishlist $subject, array $result): array
    {
        if (!$this->themeDetector->isActive()) {
            return $result;
        }

        $result['saved'] = $this->buildSaved();

        return $result;
    }

    /**
     * Map every saved product id to its native remove url.
     *
     * @return array<int, string>
     */
    private function buildSaved(): array
    {
        $saved = [];
        try {
            $collection = clone $this->wishlistHelper->getWishlistItemCollection();
            $collection->clear()->setPageSize(false)->getSelect()
                ->reset(Select::LIMIT_COUNT)
                ->reset(Select::LIMIT_OFFSET);
            foreach ($collection as $item) {
                $saved[(int)$item->getProductId()] = $this->url->getUrl(
                    'wishlist/index/remove',
                    ['item' => (int)$item->getId()]
                );
            }
        } catch (Throwable) {
            $saved = [];
        }

        return $saved;
    }
}
