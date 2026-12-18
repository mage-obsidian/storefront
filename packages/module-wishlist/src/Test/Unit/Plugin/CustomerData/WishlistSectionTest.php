<?php
/**
 * This file is part of the MageObsidian - Wishlist project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Wishlist\Test\Unit\Plugin\CustomerData;

use Magento\Framework\App\ObjectManager;
use Magento\Framework\ObjectManagerInterface;
use Magento\Framework\UrlInterface;
use Magento\Wishlist\CustomerData\Wishlist;
use Magento\Wishlist\Helper\Data as WishlistHelper;
use Magento\Wishlist\Model\Wishlist as WishlistModel;
use MageObsidian\ModernFrontend\Service\Theme\ObsidianThemeDetector;
use MageObsidian\Wishlist\Model\SavedProductsReader;
use MageObsidian\Wishlist\Plugin\CustomerData\WishlistSection;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

class WishlistSectionTest extends TestCase
{
    protected function setUp(): void
    {
        if (!class_exists(Wishlist::class)) {
            $this->markTestSkipped('Magento Wishlist is not available in this runtime.');
        }
    }

    private function detector(bool $active): ObsidianThemeDetector
    {
        $detector = $this->createStub(ObsidianThemeDetector::class);
        $detector->method('isActive')->willReturn($active);

        return $detector;
    }

    private function url(): UrlInterface
    {
        $url = $this->createStub(UrlInterface::class);
        $url->method('getUrl')->willReturnCallback(
            static fn (string $route, array $params): string => "/$route/item/{$params['item']}/"
        );

        return $url;
    }

    private function logger(): LoggerInterface
    {
        return $this->createStub(LoggerInterface::class);
    }

    private function wishlist(int $id, array $storeIds): WishlistModel
    {
        $wishlist = $this->createStub(WishlistModel::class);
        $wishlist->method('getId')->willReturn($id);
        $wishlist->method('getSharedStoreIds')->willReturn($storeIds);

        return $wishlist;
    }

    private function subject(array $itemIds, bool $obsidianTheme = true): WishlistSection
    {
        $helper = $this->createStub(WishlistHelper::class);
        $helper->method('getWishlist')->willReturn($this->wishlist(7, [1, 2]));
        $reader = $this->createStub(SavedProductsReader::class);
        $reader->method('read')->willReturn($itemIds);

        return new WishlistSection($helper, $this->url(), $reader, $this->logger(), $this->detector($obsidianTheme));
    }

    public function testLeavesTheSectionUntouchedOutsideAnObsidianTheme(): void
    {
        $helper = $this->createMock(WishlistHelper::class);
        $helper->expects($this->never())->method('getWishlist');
        $reader = $this->createMock(SavedProductsReader::class);
        $reader->expects($this->never())->method('read');
        $plugin = new WishlistSection($helper, $this->url(), $reader, $this->logger(), $this->detector(false));
        $payload = ['counter' => '1 item', 'items' => []];

        $result = $plugin->afterGetSectionData($this->createMock(Wishlist::class), $payload);

        $this->assertSame($payload, $result);
    }

    public function testExposesIdsItemIdsSavedAndCountFromTheReader(): void
    {
        $plugin = $this->subject([12 => 5, 34 => 9]);

        $result = $plugin->afterGetSectionData(
            $this->createMock(Wishlist::class),
            ['counter' => '2 items', 'items' => []]
        );

        $this->assertSame('2 items', $result['counter']);
        $this->assertSame([12, 34], $result['ids']);
        $this->assertSame([12 => 5, 34 => 9], $result['itemIds']);
        $this->assertSame([
            12 => '/wishlist/index/remove/item/5/',
            34 => '/wishlist/index/remove/item/9/',
        ], $result['saved']);
        $this->assertSame(2, $result['count']);
    }

    public function testQueriesTheReaderOnceWithTheWishlistAndItsSharedStores(): void
    {
        $helper = $this->createStub(WishlistHelper::class);
        $helper->method('getWishlist')->willReturn($this->wishlist(7, [1, 2]));
        $reader = $this->createMock(SavedProductsReader::class);
        $reader->expects($this->once())->method('read')->with(7, [1, 2])->willReturn([]);
        $plugin = new WishlistSection($helper, $this->url(), $reader, $this->logger(), $this->detector(true));

        $plugin->afterGetSectionData($this->createStub(Wishlist::class), []);
    }

    public function testListsEverySavedProductBeyondTheSidebarCap(): void
    {
        $itemIds = [];
        foreach (range(1, 8) as $index) {
            $itemIds[$index * 10] = $index;
        }

        $result = $this->subject($itemIds)->afterGetSectionData($this->createStub(Wishlist::class), []);

        $this->assertCount(8, $result['saved']);
        $this->assertCount(8, $result['ids']);
        $this->assertSame(8, $result['count']);
        $this->assertArrayHasKey(80, $result['saved']);
    }

    public function testExposesEmptyCollectionsWhenTheWishlistCannotBeResolved(): void
    {
        $helper = $this->createStub(WishlistHelper::class);
        $helper->method('getWishlist')->willThrowException(new \RuntimeException('no customer'));
        $reader = $this->createMock(SavedProductsReader::class);
        $reader->expects($this->never())->method('read');
        $plugin = new WishlistSection($helper, $this->url(), $reader, $this->logger(), $this->detector(true));

        $result = $plugin->afterGetSectionData($this->createStub(Wishlist::class), ['items' => []]);

        $this->assertSame([], $result['saved']);
        $this->assertSame([], $result['ids']);
        $this->assertSame([], $result['itemIds']);
        $this->assertSame(0, $result['count']);
    }

    public function testLogsTheFailureInsteadOfSwallowingItWhenTheWishlistCannotBeResolved(): void
    {
        $failure = new \RuntimeException('no customer');
        $helper = $this->createStub(WishlistHelper::class);
        $helper->method('getWishlist')->willThrowException($failure);
        $logger = $this->createMock(LoggerInterface::class);
        $logger->expects($this->once())->method('error')->with($failure->getMessage(), ['exception' => $failure]);
        $plugin = new WishlistSection($helper, $this->url(), $this->createStub(SavedProductsReader::class), $logger, $this->detector(true));

        $plugin->afterGetSectionData($this->createStub(Wishlist::class), []);
    }

    public function testResolvesTheThemeDetectorItselfWhenAnOlderCallerOmitsIt(): void
    {
        $this->objectManagerResolving($this->detector(false));
        $helper = $this->createMock(WishlistHelper::class);
        $helper->expects($this->never())->method('getWishlist');
        $payload = ['counter' => '1 item', 'items' => []];

        $plugin = new WishlistSection($helper, $this->url(), $this->createStub(SavedProductsReader::class), $this->logger());

        $this->assertSame($payload, $plugin->afterGetSectionData($this->createStub(Wishlist::class), $payload));
    }

    private function objectManagerResolving(ObsidianThemeDetector $detector): void
    {
        $objectManager = $this->createMock(ObjectManagerInterface::class);
        $objectManager->expects($this->once())
            ->method('get')
            ->with(ObsidianThemeDetector::class)
            ->willReturn($detector);
        ObjectManager::setInstance($objectManager);
    }
}
