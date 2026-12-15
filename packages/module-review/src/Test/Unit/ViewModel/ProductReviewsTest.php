<?php
/**
 * This file is part of the MageObsidian - Review project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Review\Test\Unit\ViewModel;

use Magento\Framework\App\RequestInterface;
use Magento\Framework\Registry;
use Magento\Review\Model\ResourceModel\Review\Collection;
use Magento\Review\Model\ResourceModel\Review\CollectionFactory;
use Magento\Store\Model\Store;
use Magento\Store\Model\StoreManagerInterface;
use MageObsidian\Review\Service\RatingSummaryReader;
use MageObsidian\Review\ViewModel\ProductReviews;
use PHPUnit\Framework\TestCase;

class ProductReviewsTest extends TestCase
{
    protected function setUp(): void
    {
        if (!class_exists(Collection::class)) {
            $this->markTestSkipped('Magento Review is not available in this runtime.');
        }
    }

    private function vote(int $percent): object
    {
        return new class ($percent) {
            public function __construct(private readonly int $percent)
            {
            }

            public function getPercent(): int
            {
                return $this->percent;
            }
        };
    }

    private function review(string $title, array $votePercents): object
    {
        return new class ($title, array_map(fn ($p) => $this->vote($p), $votePercents)) {
            public function __construct(private readonly string $title, private readonly array $votes)
            {
            }

            public function getTitle(): string
            {
                return $this->title;
            }

            public function getDetail(): string
            {
                return 'Body';
            }

            public function getNickname(): string
            {
                return 'Ada';
            }

            public function getCreatedAt(): string
            {
                return '2026-06-21 00:00:00';
            }

            public function getRatingVotes(): array
            {
                return $this->votes;
            }
        };
    }

    private function product(): object
    {
        return new class {
            public function getId(): int
            {
                return 682;
            }

            public function getName(): string
            {
                return 'Helios Tank';
            }

            public function getProductUrl(): string
            {
                return 'https://shop.test/helios.html';
            }
        };
    }

    private function collectionOf(array $reviews, array &$calls): Collection
    {
        $collection = $this->createMock(Collection::class);
        foreach (['addStoreFilter', 'addStatusFilter', 'addEntityFilter', 'setDateOrder'] as $method) {
            $collection->method($method)->willReturnSelf();
        }
        foreach (['setPageSize', 'setCurPage', 'addRateVotes'] as $method) {
            $collection->method($method)->willReturnCallback(
                function (mixed ...$arguments) use (&$calls, $method, $collection): Collection {
                    $calls[] = [$method, ...$arguments];

                    return $collection;
                }
            );
        }
        $collection->method('getSize')->willReturn(count($reviews));
        $collection->method('getIterator')->willReturnCallback(
            function () use (&$calls, $reviews): \ArrayIterator {
                $calls[] = ['load'];
                $pageSize = 5;
                $page = 1;
                foreach ($calls as $call) {
                    if ($call[0] === 'setPageSize') {
                        $pageSize = $call[1];
                    }
                    if ($call[0] === 'setCurPage') {
                        $page = $call[1];
                    }
                }

                return new \ArrayIterator(array_slice($reviews, ($page - 1) * $pageSize, $pageSize));
            }
        );

        return $collection;
    }

    private function subject(
        ?object $product,
        array $reviews,
        int $page = 1,
        ?array $summary = null,
        array &$calls = []
    ): ProductReviews {
        $registry = $this->createStub(Registry::class);
        $registry->method('registry')->willReturn($product);

        $factory = $this->createStub(CollectionFactory::class);
        $factory->method('create')->willReturn($this->collectionOf($reviews, $calls));

        $store = $this->createStub(Store::class);
        $store->method('getId')->willReturn(1);
        $storeManager = $this->createStub(StoreManagerInterface::class);
        $storeManager->method('getStore')->willReturn($store);

        $request = $this->createStub(RequestInterface::class);
        $request->method('getParam')->willReturn((string)$page);

        $percents = $reviews === [] ? 0 : (int)round(array_sum(array_map(
            static fn (object $review): int => $review->getRatingVotes()[0]->getPercent(),
            $reviews
        )) / count($reviews));
        $summary ??= ['percent' => $percents, 'count' => count($reviews)];
        $reader = $this->createStub(RatingSummaryReader::class);
        $reader->method('read')->willReturn($reviews === [] && $summary['count'] === 0 ? [] : [682 => $summary]);

        return new ProductReviews($registry, $factory, $storeManager, $request, $reader);
    }

    private function reviews(int $count): array
    {
        return array_map(fn (int $n) => $this->review('Review ' . $n, [100]), range(1, $count));
    }

    public function testMapsTheCurrentPageWithEachReviewsAverageVotePercent(): void
    {
        $vm = $this->subject($this->product(), [
            $this->review('Great', [100, 80]),
            $this->review('Good', [60, 60]),
        ]);

        $items = $vm->getItems();

        $this->assertCount(2, $items);
        $this->assertSame('Great', $items[0]['title']);
        $this->assertSame(90, $items[0]['percent']);
        $this->assertSame(60, $items[1]['percent']);
        $this->assertTrue($vm->hasReviews());
        $this->assertSame(2, $vm->getCount());
    }

    public function testReadsTheAverageAndTotalFromTheAggregateSummary(): void
    {
        $vm = $this->subject($this->product(), $this->reviews(2), 1, ['percent' => 75, 'count' => 120]);

        $this->assertSame(75, $vm->getAveragePercent());
        $this->assertSame(3.8, $vm->getAverageStars());
        $this->assertSame(120, $vm->getCount());
        $this->assertSame(24, $vm->getPageCount());
        $this->assertSame('Helios Tank', $vm->getProductName());
    }

    public function testDegradesToEmptyOffAProductPage(): void
    {
        $vm = $this->subject(null, []);

        $this->assertSame([], $vm->getItems());
        $this->assertFalse($vm->hasReviews());
        $this->assertSame(0, $vm->getAveragePercent());
        $this->assertSame('', $vm->getProductName());
    }

    public function testPagesInTheCollectionAndLoadsVotesOnlyAfterPaging(): void
    {
        $calls = [];
        $vm = $this->subject($this->product(), $this->reviews(12), 2, null, $calls);

        $titles = array_column($vm->getPageItems(), 'title');

        $this->assertSame(['Review 6', 'Review 7', 'Review 8', 'Review 9', 'Review 10'], $titles);
        $this->assertSame(
            [['setPageSize', 5], ['setCurPage', 2], ['addRateVotes'], ['load']],
            $calls
        );
    }

    public function testLoadsTheCollectionOncePerRequest(): void
    {
        $calls = [];
        $vm = $this->subject($this->product(), $this->reviews(7), 1, null, $calls);

        $vm->getItems();
        $vm->getPageItems();
        $vm->getItems();

        $this->assertCount(1, array_filter($calls, static fn (array $call): bool => $call[0] === 'addRateVotes'));
    }

    public function testDoesNotQueryReviewsWhenTheSummaryHasNone(): void
    {
        $calls = [];
        $vm = $this->subject($this->product(), [], 1, ['percent' => 0, 'count' => 0], $calls);

        $this->assertSame([], $vm->getItems());
        $this->assertSame([], $calls);
    }

    public function testCountsFromTheCollectionWhenNoSummaryRowExistsYet(): void
    {
        $registry = $this->createStub(Registry::class);
        $registry->method('registry')->willReturn($this->product());
        $calls = [];
        $factory = $this->createStub(CollectionFactory::class);
        $factory->method('create')->willReturn($this->collectionOf($this->reviews(3), $calls));
        $store = $this->createStub(Store::class);
        $store->method('getId')->willReturn(1);
        $storeManager = $this->createStub(StoreManagerInterface::class);
        $storeManager->method('getStore')->willReturn($store);
        $request = $this->createStub(RequestInterface::class);
        $request->method('getParam')->willReturn('1');
        $reader = $this->createStub(RatingSummaryReader::class);
        $reader->method('read')->willReturn([]);

        $vm = new ProductReviews($registry, $factory, $storeManager, $request, $reader);

        $this->assertSame(3, $vm->getCount());
        $this->assertSame(0, $vm->getAveragePercent());
    }

    public function testCountsThePagesFromTheSummaryTotal(): void
    {
        $vm = $this->subject($this->product(), $this->reviews(7));

        $this->assertSame(7, $vm->getCount());
        $this->assertSame(2, $vm->getPageCount());
        $this->assertSame(1, $vm->getPage());
        $this->assertCount(5, $vm->getPageItems());
    }

    public function testServesTheRemainingReviewsOnTheLastPage(): void
    {
        $vm = $this->subject($this->product(), $this->reviews(7), 2);

        $this->assertSame(2, $vm->getPage());
        $this->assertSame(['Review 6', 'Review 7'], array_column($vm->getPageItems(), 'title'));
    }

    public function testClampsAPageOutsideTheRange(): void
    {
        $beyond = $this->subject($this->product(), $this->reviews(7), 9);
        $below = $this->subject($this->product(), $this->reviews(7), -3);

        $this->assertSame(2, $beyond->getPage());
        $this->assertSame(1, $below->getPage());
    }

    public function testBuildsPageLinksOnTheProductUrl(): void
    {
        $vm = $this->subject($this->product(), $this->reviews(7));

        $this->assertSame('https://shop.test/helios.html', $vm->getPageUrl(1));
        $this->assertSame('https://shop.test/helios.html?review_page=2#reviews', $vm->getPageUrl(2));
    }

    public function testAverageComesFromTheSummaryNotFromTheVisiblePage(): void
    {
        $vm = $this->subject($this->product(), $this->reviews(5), 1, ['percent' => 77, 'count' => 7]);

        $this->assertSame(77, $vm->getAveragePercent());
    }
}
