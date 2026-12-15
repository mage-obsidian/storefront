<?php
/**
 * This file is part of the MageObsidian - Catalog project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Catalog\Test\Unit\ViewModel;

use Magento\Catalog\Block\Product\View\Attributes as AttributesBlock;
use Magento\Catalog\Helper\Output as OutputHelper;
use Magento\Catalog\Model\Product;
use Magento\Catalog\Model\Product\Type\AbstractType;
use Magento\Framework\App\Request\Http as Request;
use Magento\Framework\DataObject;
use Magento\Framework\Pricing\Amount\AmountInterface;
use Magento\Framework\Pricing\Price\PriceInterface;
use Magento\Framework\Pricing\PriceCurrencyInterface;
use Magento\Framework\Pricing\PriceInfoInterface;
use Magento\Framework\Pricing\Render as PriceRender;
use Magento\Framework\Registry;
use Magento\Framework\Url\Helper\Data as UrlHelper;
use Magento\Framework\UrlInterface;
use Magento\Framework\View\LayoutInterface;
use Magento\Tax\Helper\Data as TaxHelper;
use MageObsidian\Catalog\Model\Product\ProductFormRegistry;
use MageObsidian\Catalog\Service\Product\ConfigurableInitialState;
use MageObsidian\Catalog\ViewModel\ProductView;
use MageObsidian\Storefront\Model\MoneyFormatter;
use PHPUnit\Framework\TestCase;

/**
 * Buy-box ViewModel for the PDP. We assert the decisions the template relies on:
 * the quick-add vs. options discriminator (canConfigure), the sale test
 * (regular > final), the configurable flag, the WYSIWYG-filtered description and
 * graceful degradation off a product page. Needs Magento Catalog/Pricing types,
 * so it runs in a Magento root (see phpunit.ci.xml).
 */
class ProductViewTest extends TestCase
{
    protected function setUp(): void
    {
        if (!class_exists(Product::class)) {
            $this->markTestSkipped('Magento Catalog is not available in this runtime.');
        }
    }

    private function viewModel(
        ?Product $product,
        ?OutputHelper $output = null,
        ?LayoutInterface $layout = null,
        ?Request $request = null,
        ?TaxHelper $tax = null,
        ?ProductFormRegistry $formRegistry = null
    ): ProductView {
        $registry = $this->createMock(Registry::class);
        $registry->method('registry')->with('current_product')->willReturn($product);

        $url = $this->createMock(UrlInterface::class);
        $url->method('getUrl')->willReturnCallback(
            static fn (string $route): string => "https://shop.test/$route"
        );

        $urlHelper = $this->createMock(UrlHelper::class);
        $urlHelper->method('getEncodedUrl')->willReturn('ENC');

        $priceCurrency = $this->createMock(PriceCurrencyInterface::class);
        $moneyFormatter = $this->createMock(MoneyFormatter::class);
        $moneyFormatter->method('format')->willReturn('$10.00');

        if ($request === null) {
            $request = $this->createMock(Request::class);
            $request->method('getFullActionName')->willReturn('catalog_product_view');
        }

        return new ProductView(
            $registry,
            $output ?? $this->createMock(OutputHelper::class),
            $url,
            $urlHelper,
            $priceCurrency,
            $moneyFormatter,
            $layout ?? $this->createMock(LayoutInterface::class),
            $request,
            new ConfigurableInitialState(),
            $tax ?? $this->createMock(TaxHelper::class),
            $formRegistry ?? new ProductFormRegistry()
        );
    }

    private function product(string $typeId, bool $canConfigure): Product
    {
        $type = $this->createMock(AbstractType::class);
        $type->method('canConfigure')->willReturn($canConfigure);

        $product = $this->createMock(Product::class);
        $product->method('getTypeId')->willReturn($typeId);
        $product->method('getTypeInstance')->willReturn($type);

        return $product;
    }

    private function priceInfo(float $final, float $regular, ?float $finalBase = null): PriceInfoInterface
    {
        $finalPrice = $this->createMock(PriceInterface::class);
        $finalPrice->method('getAmount')->willReturn($this->amount($final, $finalBase));
        $regularPrice = $this->createMock(PriceInterface::class);
        $regularPrice->method('getAmount')->willReturn($this->amount($regular));

        $info = $this->createMock(PriceInfoInterface::class);
        $info->method('getPrice')->willReturnMap([
            ['final_price', $finalPrice],
            ['regular_price', $regularPrice],
        ]);

        return $info;
    }

    private function amount(float $value, ?float $base = null): AmountInterface
    {
        $amount = $this->createMock(AmountInterface::class);
        $amount->method('getValue')->willReturn($value);
        $amount->method('getBaseAmount')->willReturn($base ?? $value);

        return $amount;
    }

    public function testNoProductDegradesGracefully(): void
    {
        $view = $this->viewModel(null);

        $this->assertSame('', $view->getName());
        $this->assertSame('', $view->getSku());
        $this->assertFalse($view->isSaleable());
        $this->assertFalse($view->needsOptions());
        $this->assertSame(0, $view->getProductId());
        $this->assertSame('', $view->getDescriptionHtml());
    }

    public function testSimpleProductNeedsNoOptions(): void
    {
        $this->assertFalse($this->viewModel($this->product('simple', false))->needsOptions());
    }

    public function testConfigurableProductNeedsOptionsAndIsConfigurable(): void
    {
        $view = $this->viewModel($this->product('configurable', true));

        $this->assertTrue($view->needsOptions());
        $this->assertTrue($view->isConfigurable());
    }

    public function testDownloadableProductIsDownloadable(): void
    {
        $view = $this->viewModel($this->product('downloadable', false));

        $this->assertTrue($view->isDownloadable());
        $this->assertFalse($view->isConfigurable());
    }

    public function testGroupedProductIsGrouped(): void
    {
        $view = $this->viewModel($this->product('grouped', true));

        $this->assertTrue($view->isGrouped());
        $this->assertFalse($view->isDownloadable());
    }

    public function testBundleProductIsBundle(): void
    {
        $view = $this->viewModel($this->product('bundle', true));

        $this->assertTrue($view->isBundle());
        $this->assertFalse($view->isGrouped());
    }

    public function testOnSaleWhenRegularExceedsFinal(): void
    {
        $product = $this->product('simple', false);
        $product->method('getPriceInfo')->willReturn($this->priceInfo(8.0, 10.0));

        $view = $this->viewModel($product);

        $this->assertTrue($view->isOnSale());
        $this->assertSame(8.0, $view->getFinalPrice());
        $this->assertSame(10.0, $view->getRegularPrice());
    }

    public function testFinalPriceExcludingTaxIsTheBaseAmount(): void
    {
        $product = $this->product('configurable', true);
        $product->method('getPriceInfo')->willReturn($this->priceInfo(56.16, 56.16, 52.0));

        $view = $this->viewModel($product);

        $this->assertSame(56.16, $view->getFinalPrice());
        $this->assertSame(52.0, $view->getFinalPriceExcludingTax());
    }

    public function testFinalPriceExcludingTaxDegradesOffAProductPage(): void
    {
        $this->assertSame(0.0, $this->viewModel(null)->getFinalPriceExcludingTax());
    }

    public static function displayModes(): array
    {
        return [
            'both' => [true, false, 'both'],
            'including' => [false, true, 'incl'],
            'excluding' => [false, false, 'excl'],
        ];
    }

    #[\PHPUnit\Framework\Attributes\DataProvider('displayModes')]
    public function testPriceDisplayModeFollowsTheCatalogSetting(bool $both, bool $including, string $expected): void
    {
        $tax = $this->createMock(TaxHelper::class);
        $tax->method('displayBothPrices')->willReturn($both);
        $tax->method('displayPriceIncludingTax')->willReturn($including);

        $this->assertSame($expected, $this->viewModel(null, null, null, null, $tax)->getPriceDisplayMode());
    }

    public function testNotOnSaleWhenPricesMatch(): void
    {
        $product = $this->product('simple', false);
        $product->method('getPriceInfo')->willReturn($this->priceInfo(10.0, 10.0));

        $this->assertFalse($this->viewModel($product)->isOnSale());
    }

    public function testOptionYearsSpanCurrentYearThroughPlusTwenty(): void
    {
        $years = $this->viewModel($this->product('simple', false))->getOptionYears();

        $this->assertCount(21, $years);
        $this->assertSame((int)date('Y'), $years[0]);
        $this->assertSame((int)date('Y') + 20, $years[20]);
    }

    public function testCurrencyFormatComesFromTheStoreCurrency(): void
    {
        $currency = new class {
            public function getOutputFormat(): string
            {
                return '$%s';
            }
        };

        $registry = $this->createMock(Registry::class);
        $priceCurrency = $this->createMock(PriceCurrencyInterface::class);
        $priceCurrency->method('getCurrency')->willReturn($currency);

        $view = new ProductView(
            $registry,
            $this->createMock(OutputHelper::class),
            $this->createMock(UrlInterface::class),
            $this->createMock(UrlHelper::class),
            $priceCurrency,
            $this->createMock(MoneyFormatter::class),
            $this->createMock(LayoutInterface::class),
            $this->createMock(Request::class),
            new ConfigurableInitialState(),
            $this->createMock(TaxHelper::class),
            new ProductFormRegistry()
        );

        $this->assertSame('$%s', $view->getCurrencyFormat());
    }

    private function optionPriceView(PriceCurrencyInterface $priceCurrency, MoneyFormatter $moneyFormatter): ProductView
    {
        return new ProductView(
            $this->createMock(Registry::class),
            $this->createMock(OutputHelper::class),
            $this->createMock(UrlInterface::class),
            $this->createMock(UrlHelper::class),
            $priceCurrency,
            $moneyFormatter,
            $this->createMock(LayoutInterface::class),
            $this->createMock(Request::class),
            new ConfigurableInitialState(),
            $this->createMock(TaxHelper::class),
            new ProductFormRegistry()
        );
    }

    public function testAFixedOptionPriceIsConvertedToTheDisplayCurrencyBeforeFormatting(): void
    {
        $priceCurrency = $this->createMock(PriceCurrencyInterface::class);
        $priceCurrency->expects($this->once())->method('convert')->with(10.0)->willReturn(9.2);
        $moneyFormatter = $this->createMock(MoneyFormatter::class);
        $moneyFormatter->expects($this->once())->method('format')->with(9.2, false)->willReturn('9,20 €');

        $this->assertSame('9,20 €', $this->optionPriceView($priceCurrency, $moneyFormatter)->formatOptionPrice(10.0));
    }

    public function testAPercentOptionPriceIsNeverConverted(): void
    {
        $priceCurrency = $this->createMock(PriceCurrencyInterface::class);
        $priceCurrency->expects($this->never())->method('convert');
        $moneyFormatter = $this->createMock(MoneyFormatter::class);
        $moneyFormatter->expects($this->never())->method('format');
        $view = $this->optionPriceView($priceCurrency, $moneyFormatter);

        $this->assertSame('10%', $view->formatOptionPrice(10.0, 'percent'));
        $this->assertSame('12.5%', $view->formatOptionPrice(12.5, 'percent'));
    }

    public function testFormatPriceDelegatesToTheMoneyFormatterWithoutContainer(): void
    {
        $moneyFormatter = $this->createMock(MoneyFormatter::class);
        $moneyFormatter->expects($this->once())->method('format')->with(1234.0, false)->willReturn('￥1,234');

        $view = $this->optionPriceView($this->createMock(PriceCurrencyInterface::class), $moneyFormatter);

        $this->assertSame('￥1,234', $view->formatPrice(1234.0));
    }

    public function testConfigureModeSwitchesActionAndLabel(): void
    {
        $request = $this->createMock(Request::class);
        $request->method('getFullActionName')->willReturn('checkout_cart_configure');
        $request->method('getParam')->with('id')->willReturn('15');

        $view = $this->viewModel($this->product('configurable', true), null, null, $request);

        $this->assertTrue($view->isConfigureMode());
        $this->assertSame(15, $view->getConfiguredItemId());
        $this->assertStringContainsString('checkout/cart/updateItemOptions', $view->getAddToCartAction());
        $this->assertSame('Update Cart', $view->getSubmitLabel());
    }

    public function testNormalModeUsesAddAction(): void
    {
        $view = $this->viewModel($this->product('simple', false));

        $this->assertFalse($view->isConfigureMode());
        $this->assertStringContainsString('checkout/cart/add', $view->getAddToCartAction());
        $this->assertSame('Add to Cart', $view->getSubmitLabel());
    }

    public function testWishlistConfigureModeSwitchesActionAndLabel(): void
    {
        $request = $this->createMock(Request::class);
        $request->method('getFullActionName')->willReturn('wishlist_index_configure');
        $request->method('getParam')->with('id')->willReturn('22');

        $view = $this->viewModel($this->product('configurable', true), null, null, $request);

        $this->assertTrue($view->isConfigureMode());
        $this->assertTrue($view->isWishlistConfigureMode());
        $this->assertSame(22, $view->getConfiguredItemId());
        $this->assertStringContainsString('wishlist/index/updateItemOptions', $view->getAddToCartAction());
        $this->assertSame('Update Wish List', $view->getSubmitLabel());
    }

    public function testPreconfiguredOptionsReturnsTheSavedOptionMap(): void
    {
        $product = $this->product('simple', true);
        $product->method('getPreconfiguredValues')
            ->willReturn(new DataObject(['options' => [7 => 'Monogram', 9 => ['1', '2']]]));

        $this->assertSame(
            [7 => 'Monogram', 9 => ['1', '2']],
            $this->viewModel($product)->getPreconfiguredOptions()
        );
    }

    public function testPreconfiguredOptionsIsEmptyWithoutSavedValues(): void
    {
        $product = $this->product('simple', false);
        $product->method('getPreconfiguredValues')->willReturn(new DataObject());

        $this->assertSame([], $this->viewModel($product)->getPreconfiguredOptions());
        $this->assertSame([], $this->viewModel(null)->getPreconfiguredOptions());
    }

    public function testPriceHtmlRendersFinalPriceThroughTheRenderBlock(): void
    {
        $product = $this->product('simple', false);

        $priceRender = $this->createMock(PriceRender::class);
        $priceRender->expects($this->once())
            ->method('render')
            ->with('final_price', $product, $this->arrayHasKey('zone'))
            ->willReturn('<span class="price">$8.00</span>');

        $layout = $this->createMock(LayoutInterface::class);
        $layout->method('getBlock')->with('product.price.render.default')->willReturn($priceRender);

        $view = $this->viewModel($product, null, $layout);

        $this->assertSame('<span class="price">$8.00</span>', $view->getPriceHtml());
    }

    public function testPriceHtmlIsEmptyWithoutTheRenderBlock(): void
    {
        $layout = $this->createMock(LayoutInterface::class);
        $layout->method('getBlock')->willReturn(null);

        $view = $this->viewModel($this->product('simple', false), null, $layout);

        $this->assertSame('', $view->getPriceHtml());
    }

    public function testDescriptionRunsThroughOutputFilter(): void
    {
        $product = $this->product('simple', false);
        $product->method('getData')->with('description')->willReturn('<p>Cut clean.</p>');

        $output = $this->createMock(OutputHelper::class);
        $output->expects($this->once())
            ->method('productAttribute')
            ->with($product, '<p>Cut clean.</p>', 'description')
            ->willReturn('<p>Cut clean.</p>');

        $this->assertSame('<p>Cut clean.</p>', $this->viewModel($product, $output)->getDescriptionHtml());
    }

    public function testSpecificationsRunEveryValueThroughTheCatalogOutputFilter(): void
    {
        $product = $this->product('simple', false);

        $attributes = $this->createMock(AttributesBlock::class);
        $attributes->method('getAdditionalData')->willReturn([
            'material' => ['label' => 'Material', 'value' => 'Cotton & linen', 'code' => 'material'],
            'care' => ['label' => 'Care', 'value' => '<b>Hand wash</b>', 'code' => 'care'],
        ]);

        $layout = $this->createMock(LayoutInterface::class);
        $layout->method('getBlock')->with('product.attributes')->willReturn($attributes);

        $output = $this->createMock(OutputHelper::class);
        $output->method('productAttribute')->willReturnCallback(
            static fn (mixed $subject, mixed $value, string $code): string => "filtered($code):$value"
        );

        $this->assertSame(
            [
                ['label' => 'Material', 'html' => 'filtered(material):Cotton & linen'],
                ['label' => 'Care', 'html' => 'filtered(care):<b>Hand wash</b>'],
            ],
            $this->viewModel($product, $output, $layout)->getSpecifications()
        );
    }

    public function testSpecificationsAreEmptyWithoutTheAttributesBlock(): void
    {
        $layout = $this->createMock(LayoutInterface::class);
        $layout->method('getBlock')->with('product.attributes')->willReturn(false);

        $this->assertSame([], $this->viewModel($this->product('simple', false), null, $layout)->getSpecifications());
    }

    public function testSpecificationsAreEmptyOffAProductPage(): void
    {
        $this->assertSame([], $this->viewModel(null)->getSpecifications());
    }

    public function testResolvesTheFormTemplateFromTheRegistryByTypeId(): void
    {
        $product = $this->createMock(Product::class);
        $product->method('getTypeId')->willReturn('bundle');
        $registry = new ProductFormRegistry(['simple' => 'a.twig', 'bundle' => 'b.twig']);

        $this->assertSame('b.twig', $this->viewModel($product, null, null, null, null, $registry)->getFormTemplate());
    }

    public function testFallsBackToTheSimpleFormForAnUnregisteredType(): void
    {
        $product = $this->createMock(Product::class);
        $product->method('getTypeId')->willReturn('giftcard');
        $registry = new ProductFormRegistry(['simple' => 'a.twig']);

        $this->assertSame('a.twig', $this->viewModel($product, null, null, null, null, $registry)->getFormTemplate());
    }
}
