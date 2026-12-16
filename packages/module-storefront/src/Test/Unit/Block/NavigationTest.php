<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Test\Unit\Block;

use Magento\Catalog\Model\Category;
use Magento\Framework\App\State;
use Magento\Framework\UrlInterface;
use Magento\Framework\View\Element\Template\Context;
use Magento\Framework\View\Element\Template\File\Resolver;
use Magento\Store\Api\Data\StoreInterface;
use Magento\Store\Model\StoreManagerInterface;
use MageObsidian\ModernFrontend\Service\Vue\IslandMarkup;
use MageObsidian\ModernFrontend\ViewModel\Image;
use MageObsidian\ModernFrontend\ViewModel\SchemaOrg;
use MageObsidian\ModernFrontend\ViewModel\ViteResolver;
use MageObsidian\Storefront\Block\Navigation;
use MageObsidian\Storefront\Model\Header\Mode;
use MageObsidian\Storefront\Model\Navigation\MenuTree;
use MageObsidian\Storefront\ViewModel\HeaderMode;
use PHPUnit\Framework\MockObject\MockObject;
use PHPUnit\Framework\MockObject\Stub;
use PHPUnit\Framework\TestCase;
use RuntimeException;

/**
 * Host block for a navigation island. Its only job beyond the base Template is to
 * carry the categories' cache tags, so that giving it a layout `ttl` does not
 * produce a menu no category save can purge. Needs Magento and MageObsidian
 * engine types, so it runs in a Magento root (see phpunit.ci.xml).
 */
class NavigationTest extends TestCase
{
    private MenuTree&MockObject $menuTree;
    private Context&Stub $context;

    protected function setUp(): void
    {
        if (!class_exists(Category::class) || !class_exists(ViteResolver::class)) {
            $this->markTestSkipped('Magento Catalog or the MageObsidian engine is not available.');
        }
        $this->menuTree = $this->createMock(MenuTree::class);
        $store = $this->createStub(StoreInterface::class);
        $store->method('getCode')->willReturn('default');
        $storeManager = $this->createStub(StoreManagerInterface::class);
        $storeManager->method('getStore')->willReturn($store);
        $this->context = $this->createStub(Context::class);
        $this->context->method('getStoreManager')->willReturn($storeManager);
        $state = $this->createStub(State::class);
        $state->method('getAreaCode')->willReturn('frontend');
        $this->context->method('getAppState')->willReturn($state);
        $resolver = $this->createStub(Resolver::class);
        $resolver->method('getTemplateFileName')->willReturn('/themes/default/navigation.twig');
        $this->context->method('getResolver')->willReturn($resolver);
        $urlBuilder = $this->createStub(UrlInterface::class);
        $urlBuilder->method('getBaseUrl')->willReturn('https://shop.test/');
        $this->context->method('getUrlBuilder')->willReturn($urlBuilder);
    }

    /**
     * @param array<string, mixed> $data
     */
    private function subject(array $data = []): Navigation
    {
        return new Navigation(
            $this->context,
            $this->createMock(ViteResolver::class),
            $this->createMock(SchemaOrg::class),
            $this->createMock(Image::class),
            new IslandMarkup(),
            $this->menuTree,
            $data
        );
    }

    public function testTagsEveryCategoryTheIslandRenders(): void
    {
        $this->menuTree->expects($this->once())
            ->method('getIdentities')
            ->with(2)
            ->willReturn(['cat_c_10', 'cat_c_20', 'cat_c']);

        $this->assertSame(['cat_c_10', 'cat_c_20', 'cat_c'], $this->subject(['max_depth' => 2])->getIdentities());
    }

    public function testDefaultsToTopLevelWhenTheLayoutSetsNoDepth(): void
    {
        $this->menuTree->expects($this->once())->method('getIdentities')->with(1)->willReturn([]);

        $this->subject()->getIdentities();
    }

    /**
     * The ViewModel falls back to a demo menu on the same failure, and a demo menu
     * has no categories to tag. Throwing here would take the whole page down.
     */
    public function testTagsNothingWhenTheTreeFails(): void
    {
        $this->menuTree->method('getIdentities')->willThrowException(new RuntimeException('cache down'));

        $this->assertSame([], $this->subject(['max_depth' => 2])->getIdentities());
    }

    private function headerMode(Mode $mode): HeaderMode
    {
        $headerMode = $this->createStub(HeaderMode::class);
        $headerMode->method('getMode')->willReturn($mode);

        return $headerMode;
    }

    public function testTheCacheKeySeparatesTheTwoHeaderModes(): void
    {
        $native = $this->subject(['header_mode' => $this->headerMode(Mode::Native)])->getCacheKeyInfo();
        $islands = $this->subject(['header_mode' => $this->headerMode(Mode::Islands)])->getCacheKeyInfo();

        $this->assertSame('native', $native['header_mode']);
        $this->assertSame('islands', $islands['header_mode']);
        $this->assertNotSame($native, $islands);
    }

    public function testTheCacheKeyIsUntouchedWithoutAHeaderMode(): void
    {
        $this->assertArrayNotHasKey('header_mode', $this->subject()->getCacheKeyInfo());
    }
}
