<?php
/**
 * This file is part of the MageObsidian - Catalog project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Catalog\Controller\Recent;

use Magento\Catalog\Model\Product;
use Magento\Framework\App\Action\HttpGetActionInterface;
use Magento\Framework\App\ObjectManager;
use Magento\Framework\App\RequestInterface;
use Magento\Framework\Controller\Result\Raw;
use Magento\Framework\Controller\Result\RawFactory;
use Magento\Framework\Controller\ResultInterface;
use Magento\Framework\View\Result\PageFactory;
use Magento\PageCache\Model\Config as PageCacheConfig;
use MageObsidian\Catalog\Block\Recent\Cards as CardsBlock;
use MageObsidian\Catalog\Model\Recent\ProductSelection;
use MageObsidian\ModernFrontend\Service\Theme\ObsidianThemeDetector;

class Cards implements HttpGetActionInterface
{
    public const string BLOCK_NAME = 'recent.cards';

    public const int DEFAULT_COUNT = 5;

    private const string POSITIVE_INTEGER = '/^[1-9][0-9]{0,9}$/';

    private readonly ObsidianThemeDetector $themeDetector;

    public function __construct(
        private readonly RequestInterface $request,
        private readonly RawFactory $rawFactory,
        private readonly PageFactory $pageFactory,
        private readonly ProductSelection $selection,
        private readonly PageCacheConfig $pageCacheConfig,
        ?ObsidianThemeDetector $themeDetector = null
    ) {
        $this->themeDetector = $themeDetector ?? ObjectManager::getInstance()->get(ObsidianThemeDetector::class);
    }

    public function execute(): ResultInterface
    {
        $result = $this->rawFactory->create();
        $result->setHeader('Content-Type', 'text/html; charset=UTF-8', true);

        if (!$this->themeDetector->isActive()) {
            return $this->neverStored($result)->setHttpResponseCode(404)->setContents('');
        }

        $ids = $this->ids();
        $count = $this->count();
        if ($ids === null || $count === null) {
            return $this->neverStored($result)->setHttpResponseCode(400)->setContents('');
        }

        $products = $this->selection->load($ids, $count);
        if ($products === []) {
            return $this->cachedFor($result, $ids)->setContents('');
        }

        $block = $this->pageFactory->create()->getLayout()->getBlock(self::BLOCK_NAME);
        if (!$block instanceof CardsBlock) {
            return $this->neverStored($result)->setHttpResponseCode(500)->setContents('');
        }

        return $this->cachedFor($result, $ids)->setContents($block->setData('products', $products)->toHtml());
    }

    private function ids(): ?array
    {
        $raw = $this->request->getParam('ids');
        if (!is_string($raw)) {
            return null;
        }

        $tokens = explode(',', $raw);
        if (count($tokens) > ProductSelection::MAX_IDS) {
            return null;
        }

        $ids = [];
        foreach ($tokens as $token) {
            if (!preg_match(self::POSITIVE_INTEGER, $token)) {
                return null;
            }
            $ids[(int)$token] = (int)$token;
        }

        return array_values($ids);
    }

    private function count(): ?int
    {
        $raw = $this->request->getParam('count');
        if ($raw === null) {
            return self::DEFAULT_COUNT;
        }

        if (!is_string($raw) || !preg_match(self::POSITIVE_INTEGER, $raw)) {
            return null;
        }

        return min(ProductSelection::MAX_IDS, (int)$raw);
    }

    private function neverStored(Raw $result): Raw
    {
        $result->setHeader('Cache-Control', 'no-store, private', true);

        return $result;
    }

    private function cachedFor(Raw $result, array $ids): Raw
    {
        $ttl = max(0, (int)$this->pageCacheConfig->getTtl());
        $result->setHeader('Cache-Control', sprintf('public, max-age=%1$d, s-maxage=%1$d', $ttl), true);
        $result->setHeader('Pragma', 'cache', true);
        $result->setHeader(
            'X-Magento-Tags',
            implode(',', array_map(static fn(int $id): string => Product::CACHE_TAG . '_' . $id, $ids)),
            true
        );

        return $result;
    }
}
