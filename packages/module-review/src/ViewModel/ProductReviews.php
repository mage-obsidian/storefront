<?php
/**
 * This file is part of the MageObsidian - Review project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Review\ViewModel;

use Magento\Framework\App\RequestInterface;
use Magento\Framework\Registry;
use Magento\Framework\View\Element\Block\ArgumentInterface;
use Magento\Review\Model\Review;
use Magento\Review\Model\ResourceModel\Review\Collection;
use Magento\Review\Model\ResourceModel\Review\CollectionFactory;
use Magento\Store\Model\StoreManagerInterface;
use MageObsidian\Review\Service\RatingSummaryReader;
use Throwable;

class ProductReviews implements ArgumentInterface
{
    public const string PAGE_PARAM = 'review_page';
    public const int PAGE_SIZE = 5;

    private ?array $items = null;

    private ?array $summary = null;

    public function __construct(
        private readonly Registry $registry,
        private readonly CollectionFactory $collectionFactory,
        private readonly StoreManagerInterface $storeManager,
        private readonly RequestInterface $request,
        private readonly RatingSummaryReader $summaryReader
    ) {
    }

    public function getItems(): array
    {
        if ($this->items !== null) {
            return $this->items;
        }

        $this->items = [];
        try {
            $productId = $this->productId();
            if ($productId === 0 || $this->getCount() === 0) {
                return $this->items;
            }
            $collection = $this->collection($productId)
                ->setDateOrder()
                ->setPageSize(self::PAGE_SIZE)
                ->setCurPage($this->getPage())
                ->addRateVotes();

            foreach ($collection as $review) {
                $this->items[] = [
                    'title' => (string)$review->getTitle(),
                    'detail' => (string)$review->getDetail(),
                    'nickname' => (string)$review->getNickname(),
                    'created_at' => (string)$review->getCreatedAt(),
                    'percent' => $this->averagePercent($review),
                ];
            }
        } catch (Throwable) {
            $this->items = [];
        }

        return $this->items;
    }

    public function hasReviews(): bool
    {
        return $this->getCount() > 0;
    }

    public function getCount(): int
    {
        return $this->summary()['count'];
    }

    public function getPageCount(): int
    {
        return max(1, (int)ceil($this->getCount() / self::PAGE_SIZE));
    }

    public function getPage(): int
    {
        return min(max(1, (int)$this->request->getParam(self::PAGE_PARAM, 1)), $this->getPageCount());
    }

    public function getPageItems(): array
    {
        return $this->getItems();
    }

    public function getPageUrl(int $page): string
    {
        $url = $this->getProductUrl();

        return $page <= 1 ? $url : $url . '?' . self::PAGE_PARAM . '=' . $page . '#reviews';
    }

    public function getProductName(): string
    {
        $product = $this->registry->registry('current_product');

        return $product ? (string)$product->getName() : '';
    }

    public function getProductUrl(): string
    {
        $product = $this->registry->registry('current_product');

        return $product ? (string)$product->getProductUrl() : '';
    }

    public function getAverageStars(): float
    {
        return round($this->getAveragePercent() / 20, 1);
    }

    public function getAveragePercent(): int
    {
        return $this->summary()['percent'];
    }

    private function summary(): array
    {
        if ($this->summary !== null) {
            return $this->summary;
        }

        $this->summary = ['percent' => 0, 'count' => 0];
        try {
            $productId = $this->productId();
            if ($productId === 0) {
                return $this->summary;
            }
            $summaries = $this->summaryReader->read([$productId], $this->storeId());
            $this->summary = $summaries[$productId] ?? $this->summary;
            if (!isset($summaries[$productId])) {
                $this->summary['count'] = (int)$this->collection($productId)->getSize();
            }
        } catch (Throwable) {
            $this->summary = ['percent' => 0, 'count' => 0];
        }

        return $this->summary;
    }

    private function collection(int $productId): Collection
    {
        return $this->collectionFactory->create()
            ->addStoreFilter($this->storeId())
            ->addStatusFilter(Review::STATUS_APPROVED)
            ->addEntityFilter('product', $productId);
    }

    private function productId(): int
    {
        $product = $this->registry->registry('current_product');

        return $product ? (int)$product->getId() : 0;
    }

    private function storeId(): int
    {
        return (int)$this->storeManager->getStore()->getId();
    }

    private function averagePercent(object $review): int
    {
        $votes = $review->getRatingVotes();
        if (!$votes || count($votes) === 0) {
            return 0;
        }
        $sum = 0;
        foreach ($votes as $vote) {
            $sum += (int)$vote->getPercent();
        }

        return (int)round($sum / count($votes));
    }
}
