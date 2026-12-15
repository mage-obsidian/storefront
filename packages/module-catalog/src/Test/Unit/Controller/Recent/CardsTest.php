<?php
/**
 * This file is part of the MageObsidian - Catalog project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Catalog\Test\Unit\Controller\Recent;

use Magento\Catalog\Model\Product;
use Magento\Framework\App\ObjectManager;
use Magento\Framework\App\RequestInterface;
use Magento\Framework\Controller\Result\Raw;
use Magento\Framework\Controller\Result\RawFactory;
use Magento\Framework\ObjectManagerInterface;
use Magento\Framework\View\LayoutInterface;
use Magento\Framework\View\Result\Page;
use Magento\Framework\View\Result\PageFactory;
use MageObsidian\Catalog\Block\Recent\Cards as CardsBlock;
use MageObsidian\Catalog\Controller\Recent\Cards;
use MageObsidian\Catalog\Model\Recent\ProductSelection;
use MageObsidian\ModernFrontend\Service\Theme\ObsidianThemeDetector;
use PHPUnit\Framework\TestCase;

class CardsTest extends TestCase
{
    private ?string $contents = null;

    private ?int $code = null;

    private array $headers = [];

    protected function setUp(): void
    {
        if (!class_exists(Raw::class)) {
            $this->markTestSkipped('Magento Framework is not available in this runtime.');
        }
    }

    private function raw(): Raw
    {
        $raw = $this->createStub(Raw::class);
        $raw->method('setHeader')->willReturnCallback(function (string $name, string $value) use ($raw): Raw {
            $this->headers[$name] = $value;

            return $raw;
        });
        $raw->method('setHttpResponseCode')->willReturnCallback(function (int $code) use ($raw): Raw {
            $this->code = $code;

            return $raw;
        });
        $raw->method('setContents')->willReturnCallback(function (string $contents) use ($raw): Raw {
            $this->contents = $contents;

            return $raw;
        });

        return $raw;
    }

    private ProductSelection $selection;

    private PageFactory $pageFactory;

    private function controller(
        array $params,
        array $found,
        mixed $block = null,
        bool $watch = false,
        bool $obsidianTheme = true
    ): Cards {
        $request = $this->createStub(RequestInterface::class);
        $request->method('getParam')->willReturnCallback(static fn(string $name, mixed $default = null): mixed => $params[$name] ?? $default);

        $rawFactory = $this->createStub(RawFactory::class);
        $rawFactory->method('create')->willReturn($this->raw());

        $layout = $this->createStub(LayoutInterface::class);
        $layout->method('getBlock')->willReturn($block);
        $page = $this->createStub(Page::class);
        $page->method('getLayout')->willReturn($layout);
        $this->pageFactory = $watch ? $this->createMock(PageFactory::class) : $this->createStub(PageFactory::class);
        $this->pageFactory->method('create')->willReturn($page);

        $this->selection = $watch ? $this->createMock(ProductSelection::class) : $this->createStub(ProductSelection::class);
        if (!$watch) {
            $this->selection->method('load')->willReturn($found);
        }

        $detector = $this->createStub(ObsidianThemeDetector::class);
        $detector->method('isActive')->willReturn($obsidianTheme);

        return new Cards($request, $rawFactory, $this->pageFactory, $this->selection, $detector);
    }

    public function testReturnsNotFoundWithoutLoadingProductsOutsideAnObsidianTheme(): void
    {
        $controller = $this->controller(['ids' => '1,2'], [], null, true, false);
        $this->selection->expects($this->never())->method('load');

        $controller->execute();

        $this->assertSame(404, $this->code);
        $this->assertSame('', $this->contents);
        $this->assertStringContainsString('no-store', $this->headers['Cache-Control']);
    }

    public function testNothingIsRenderedWhenNoProductSurvives(): void
    {
        $this->controller(['ids' => '1,2'], [])->execute();

        $this->assertSame('', $this->contents);
        $this->assertNull($this->code);
    }

    public function testTheCardsBlockIsRenderedWithTheProductsFound(): void
    {
        $products = [$this->createStub(Product::class)];
        $block = $this->createMock(CardsBlock::class);
        $block->expects($this->once())->method('setData')->with('products', $products)->willReturnSelf();
        $block->method('toHtml')->willReturn('<ol>cards</ol>');

        $this->controller(['ids' => '1'], $products, $block)->execute();

        $this->assertSame('<ol>cards</ol>', $this->contents);
    }

    public function testTheIdsAreLoadedInTheOrderTheyArrivedWithoutRepeats(): void
    {
        $controller = $this->controller(['ids' => '9,4,9'], [], watch: true);
        $this->selection->expects($this->once())->method('load')->with([9, 4], Cards::DEFAULT_COUNT)->willReturn([]);

        $controller->execute();
    }

    public function testTheAnswerIsNotPubliclyBrowserCachedAndIsTaggedWithEveryRequestedProduct(): void
    {
        $this->controller(['ids' => '9,4'], [])->execute();

        $this->assertSame('no-store, private', $this->headers['Cache-Control']);
        $this->assertStringNotContainsString('public', $this->headers['Cache-Control']);
        $this->assertStringNotContainsString('max-age', $this->headers['Cache-Control']);
        $this->assertSame('cat_p_9,cat_p_4', $this->headers['X-Magento-Tags']);
    }

    public function testARenderedAnswerDoesNotEmitUnvariedPublicBrowserMaxAge(): void
    {
        $products = [$this->createStub(Product::class)];
        $block = $this->createStub(CardsBlock::class);
        $block->method('setData')->willReturnSelf();
        $block->method('toHtml')->willReturn('<ol>cards</ol>');

        $this->controller(['ids' => '1'], $products, $block)->execute();

        $this->assertSame('no-store, private', $this->headers['Cache-Control']);
        $this->assertStringNotContainsString('public', $this->headers['Cache-Control']);
        $this->assertSame('cat_p_1', $this->headers['X-Magento-Tags']);
    }

    public function testALayoutWithoutTheCardsBlockIsAServerErrorThatIsNeverStored(): void
    {
        $this->controller(['ids' => '1'], [$this->createStub(Product::class)], null)->execute();

        $this->assertSame(500, $this->code);
        $this->assertStringContainsString('no-store', $this->headers['Cache-Control']);
    }

    public static function malformedRequests(): array
    {
        return [
            'no ids' => [[]],
            'ids as an array' => [['ids' => ['1']]],
            'empty ids' => [['ids' => '']],
            'an empty token' => [['ids' => '1,,2']],
            'a word' => [['ids' => '1,abc']],
            'a negative id' => [['ids' => '-1']],
            'a zero id' => [['ids' => '0']],
            'a padded id' => [['ids' => ' 1']],
            'a decimal id' => [['ids' => '1.5']],
            'an id too large for an integer' => [['ids' => '99999999999']],
            'more ids than the endpoint serves' => [['ids' => implode(',', range(1, ProductSelection::MAX_IDS + 1))]],
            'a count that is a word' => [['ids' => '1', 'count' => 'all']],
            'a zero count' => [['ids' => '1', 'count' => '0']],
            'a negative count' => [['ids' => '1', 'count' => '-5']],
            'a count as an array' => [['ids' => '1', 'count' => ['5']]],
        ];
    }

    #[\PHPUnit\Framework\Attributes\DataProvider('malformedRequests')]
    public function testAMalformedRequestIsRefusedBeforeAnyLayoutIsBuilt(array $params): void
    {
        $controller = $this->controller($params, [], watch: true);
        $this->selection->expects($this->never())->method('load');
        $this->pageFactory->expects($this->never())->method('create');

        $controller->execute();

        $this->assertSame(400, $this->code);
        $this->assertSame('', $this->contents);
        $this->assertStringContainsString('no-store', $this->headers['Cache-Control']);
    }

    public function testTheMostIdsTheEndpointServesAreAccepted(): void
    {
        $ids = range(1, ProductSelection::MAX_IDS);
        $controller = $this->controller(['ids' => implode(',', $ids)], [], watch: true);
        $this->selection->expects($this->once())->method('load')->with($ids, Cards::DEFAULT_COUNT)->willReturn([]);

        $controller->execute();

        $this->assertNull($this->code);
    }

    public function testTheCountIsClampedToWhatTheEndpointServes(): void
    {
        $controller = $this->controller(['ids' => '1', 'count' => '500'], [], null, true);
        $this->selection->expects($this->once())->method('load')->with([1], ProductSelection::MAX_IDS)->willReturn([]);

        $controller->execute();
    }

    public function testTheCountDefaultsWhenNoneIsGiven(): void
    {
        $controller = $this->controller(['ids' => '1'], [], null, true);
        $this->selection->expects($this->once())->method('load')->with([1], Cards::DEFAULT_COUNT)->willReturn([]);

        $controller->execute();
    }

    public function testResolvesTheThemeDetectorItselfWhenAnOlderCallerOmitsIt(): void
    {
        $detector = $this->createStub(ObsidianThemeDetector::class);
        $detector->method('isActive')->willReturn(false);
        $this->objectManagerResolving($detector);
        $request = $this->createStub(RequestInterface::class);
        $rawFactory = $this->createStub(RawFactory::class);
        $rawFactory->method('create')->willReturn($this->raw());
        $selection = $this->createMock(ProductSelection::class);
        $selection->expects($this->never())->method('load');

        (new Cards(
            $request,
            $rawFactory,
            $this->createStub(PageFactory::class),
            $selection
        ))->execute();

        $this->assertSame(404, $this->code);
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
