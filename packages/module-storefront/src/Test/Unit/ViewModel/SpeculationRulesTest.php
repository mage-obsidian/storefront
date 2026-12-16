<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Test\Unit\ViewModel;

use Magento\Framework\App\Config\ScopeConfigInterface;
use MageObsidian\Storefront\Model\PageType;
use MageObsidian\Storefront\Model\PageTypeResolver;
use MageObsidian\Storefront\Model\Speculation\Eagerness;
use MageObsidian\Storefront\Model\Speculation\Mode;
use MageObsidian\Storefront\ViewModel\SpeculationRules;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * The speculation ruleset. We assert the enable gate, that mode and eagerness
 * fall back instead of emitting a value the browser would reject, that every
 * exclusion class lands in the ruleset, and that the logout link — the one GET
 * link that would sign a visitor out — is excluded by default.
 */
class SpeculationRulesTest extends TestCase
{
    private const array DEFAULTS = [
        SpeculationRules::CONFIG_MODE => 'prefetch',
        SpeculationRules::CONFIG_EAGERNESS => 'moderate',
        SpeculationRules::CONFIG_EXCLUDE_PATHS => "customer\ncheckout\nlogout",
        SpeculationRules::CONFIG_EXCLUDE_EXTENSIONS => 'pdf,zip',
        SpeculationRules::CONFIG_EXCLUDE_SELECTORS => '.no-prefetch',
    ];

    private function viewModel(
        array $overrides = [],
        bool $enabled = true,
        PageType $pageType = PageType::Other,
        bool $productPrerender = false
    ): SpeculationRules {
        $values = [...self::DEFAULTS, ...$overrides];

        $scopeConfig = $this->createMock(ScopeConfigInterface::class);
        $scopeConfig->method('isSetFlag')->willReturnCallback(
            static fn(string $path): bool => $path === SpeculationRules::CONFIG_PRODUCT_PRERENDER
                ? $productPrerender
                : $enabled
        );
        $scopeConfig->method('getValue')->willReturnCallback(
            static fn(string $path): ?string => $values[$path] ?? null
        );

        $resolver = $this->createStub(PageTypeResolver::class);
        $resolver->method('resolve')->willReturn($pageType);

        return new SpeculationRules($scopeConfig, $resolver);
    }

    private function conditions(SpeculationRules $viewModel): array
    {
        $rules = $viewModel->getRules();

        return $rules[$viewModel->getMode()->value][0]['where']['and'];
    }

    public function testGateMirrorsConfig(): void
    {
        self::assertTrue($this->viewModel()->isEnabled());
        self::assertFalse($this->viewModel(enabled: false)->isEnabled());
    }

    public function testRulesetIsKeyedByModeAndCarriesEagerness(): void
    {
        $viewModel = $this->viewModel([
            SpeculationRules::CONFIG_MODE => 'prerender',
            SpeculationRules::CONFIG_EAGERNESS => 'eager',
        ]);

        $rules = $viewModel->getRules();

        self::assertSame(Mode::Prerender, $viewModel->getMode());
        self::assertArrayHasKey('prerender', $rules);
        self::assertSame('document', $rules['prerender'][0]['source']);
        self::assertSame('eager', $rules['prerender'][0]['eagerness']);
    }

    public function testUnknownModeAndEagernessFallBack(): void
    {
        $viewModel = $this->viewModel([
            SpeculationRules::CONFIG_MODE => 'teleport',
            SpeculationRules::CONFIG_EAGERNESS => 'frantic',
        ]);

        self::assertSame(Mode::Prefetch, $viewModel->getMode());
        self::assertSame(Eagerness::Moderate, $viewModel->getEagerness());
    }

    public function testLogoutIsExcludedByDefault(): void
    {
        $conditions = $this->conditions($this->viewModel());

        self::assertContains(
            ['not' => ['href_matches' => '/*(customer|checkout|logout)/*']],
            $conditions
        );
    }

    public function testMultiSegmentPathsAreDroppedBecauseTheyCannotCompile(): void
    {
        $viewModel = $this->viewModel([
            SpeculationRules::CONFIG_EXCLUDE_PATHS => "customer\ncatalog/product_compare\n/checkout/",
        ]);

        self::assertSame(['customer', 'checkout'], $viewModel->getExcludedPaths());
    }

    public function testExtensionsAndSelectorsBecomeConditions(): void
    {
        $conditions = $this->conditions($this->viewModel());

        self::assertContains(['not' => ['href_matches' => '*.pdf']], $conditions);
        self::assertContains(['not' => ['href_matches' => '*.zip']], $conditions);
        self::assertContains(['not' => ['selector_matches' => '.no-prefetch']], $conditions);
    }

    public function testUnsafeSelectorsAreAlwaysExcluded(): void
    {
        $conditions = $this->conditions($this->viewModel([
            SpeculationRules::CONFIG_EXCLUDE_SELECTORS => '',
        ]));

        foreach (['[rel=nofollow]', '[target=_blank]', '[target=_parent]', '[target=_top]'] as $selector) {
            self::assertContains(['not' => ['selector_matches' => $selector]], $conditions);
        }
    }

    public function testEmptyExclusionsStillProduceAValidRulesetWithFixedMutatingRouteExclusions(): void
    {
        $viewModel = $this->viewModel([
            SpeculationRules::CONFIG_EXCLUDE_PATHS => '',
            SpeculationRules::CONFIG_EXCLUDE_EXTENSIONS => '',
            SpeculationRules::CONFIG_EXCLUDE_SELECTORS => '',
        ]);

        $conditions = $this->conditions($viewModel);

        self::assertSame(['href_matches' => '/*'], $conditions[0]);
        foreach (SpeculationRules::FIXED_EXCLUDED_PATTERNS as $pattern) {
            self::assertContains(['not' => ['href_matches' => $pattern]], $conditions);
        }
        self::assertCount(5 + count(SpeculationRules::FIXED_EXCLUDED_PATTERNS), $conditions);
    }

    public function testJsonKeepsSlashesReadable(): void
    {
        $json = $this->viewModel()->getRulesJson();

        self::assertStringContainsString('"href_matches":"/*"', $json);
        self::assertStringNotContainsString('\\/', $json);
        self::assertIsArray(json_decode($json, true, 512, JSON_THROW_ON_ERROR));
    }

    public function testASelectorCannotCloseTheScriptItIsEmbeddedIn(): void
    {
        $selector = 'a</script><script>alert(1)</script>';
        $json = $this->viewModel([SpeculationRules::CONFIG_EXCLUDE_SELECTORS => $selector])->getRulesJson();

        self::assertStringNotContainsString('<', $json);
        self::assertStringNotContainsString('>', $json);
        self::assertStringContainsString('\\u003C/script\\u003E', $json);
        $decoded = json_decode($json, true, 512, JSON_THROW_ON_ERROR);
        self::assertContains(
            ['not' => ['selector_matches' => $selector]],
            $decoded['prefetch'][0]['where']['and']
        );
    }

    public function testGeneralRulePagesCarryOnlyTheGeneralRule(): void
    {
        foreach ([PageType::Home, PageType::Product, PageType::Cart, PageType::Cms, PageType::Other] as $type) {
            $rules = $this->viewModel(pageType: $type, productPrerender: true)->getRules();

            self::assertSame(['prefetch'], array_keys($rules), $type->value);
            self::assertCount(1, $rules['prefetch'], $type->value);
        }
    }

    public function testListingsAddAnEagerRuleForTheFirstTwoCardsByDefault(): void
    {
        $rules = $this->viewModel(pageType: PageType::Category)->getRules();

        self::assertCount(2, $rules['prefetch']);
        self::assertSame('moderate', $rules['prefetch'][0]['eagerness']);
        self::assertSame('eager', $rules['prefetch'][1]['eagerness']);
        self::assertContains(
            ['selector_matches' => '.products-grid > :nth-child(-n+2) .product-card__media'],
            $rules['prefetch'][1]['where']['and']
        );
    }

    public function testSearchResultsAreListingsToo(): void
    {
        $rules = $this->viewModel(pageType: PageType::Search)->getRules();

        self::assertCount(2, $rules['prefetch']);
    }

    #[DataProvider('cardCounts')]
    public function testCardCountIsClampedBetweenZeroAndFour(?string $configured, int $expected): void
    {
        $overrides = $configured === null ? [] : [SpeculationRules::CONFIG_LISTING_EAGER_CARDS => $configured];

        self::assertSame($expected, $this->viewModel($overrides)->getListingEagerCards());
    }

    public static function cardCounts(): array
    {
        return [
            'unset falls back to two' => [null, 2],
            'zero' => ['0', 0],
            'one' => ['1', 1],
            'four' => ['4', 4],
            'above the maximum' => ['9', 4],
            'negative' => ['-3', 0],
            'garbage falls back to two' => ['many', 2],
        ];
    }

    public function testZeroCardsEmitsExactlyTheVersion45Ruleset(): void
    {
        $viewModel = $this->viewModel(
            [SpeculationRules::CONFIG_LISTING_EAGER_CARDS => '0'],
            pageType: PageType::Category
        );
        $general = $this->viewModel(pageType: PageType::Home)->getRules();

        self::assertSame($general, $viewModel->getRules());
    }

    public function testEagerRuleFollowsTheConfiguredCount(): void
    {
        $rules = $this->viewModel(
            [SpeculationRules::CONFIG_LISTING_EAGER_CARDS => '4'],
            pageType: PageType::Category
        )->getRules();

        self::assertContains(
            ['selector_matches' => '.products-grid > :nth-child(-n+4) .product-card__media'],
            $rules['prefetch'][1]['where']['and']
        );
    }

    public function testProductPrerenderIsOffByDefault(): void
    {
        $rules = $this->viewModel(pageType: PageType::Category)->getRules();

        self::assertArrayNotHasKey('prerender', $rules);
    }

    public function testProductPrerenderTargetsCardLinksOnListingsOnly(): void
    {
        $listing = $this->viewModel(pageType: PageType::Category, productPrerender: true)->getRules();
        $product = $this->viewModel(pageType: PageType::Product, productPrerender: true)->getRules();

        self::assertSame('moderate', $listing['prerender'][0]['eagerness']);
        self::assertContains(
            ['selector_matches' => '.products-grid .product-card__media'],
            $listing['prerender'][0]['where']['and']
        );
        self::assertArrayNotHasKey('prerender', $product);
    }

    public function testProductPrerenderDoesNotDuplicateAGeneralPrerenderMode(): void
    {
        $rules = $this->viewModel(
            [SpeculationRules::CONFIG_MODE => 'prerender'],
            pageType: PageType::Category,
            productPrerender: true
        )->getRules();

        self::assertCount(1, $rules['prerender']);
    }

    public function testNoSurfaceRuleCanSkipAnExclusion(): void
    {
        $rules = $this->viewModel(pageType: PageType::Category, productPrerender: true)->getRules();
        $surfaceRules = [$rules['prefetch'][1], $rules['prerender'][0]];

        foreach ($surfaceRules as $rule) {
            $conditions = $rule['where']['and'];
            foreach (SpeculationRules::FIXED_EXCLUDED_PATTERNS as $pattern) {
                self::assertContains(['not' => ['href_matches' => $pattern]], $conditions);
            }
            self::assertContains(['not' => ['href_matches' => '/*(customer|checkout|logout)/*']], $conditions);
            self::assertContains(['not' => ['href_matches' => '*.pdf']], $conditions);
            self::assertContains(['not' => ['selector_matches' => '.no-prefetch']], $conditions);
            foreach (['[rel=nofollow]', '[target=_blank]', '[target=_parent]', '[target=_top]'] as $selector) {
                self::assertContains(['not' => ['selector_matches' => $selector]], $conditions);
            }
        }
    }

    public function testSurfaceRulesRefuseLinksWithAnAnchor(): void
    {
        $rules = $this->viewModel(pageType: PageType::Category, productPrerender: true)->getRules();

        foreach ([$rules['prefetch'][1], $rules['prerender'][0]] as $rule) {
            self::assertContains(['not' => ['selector_matches' => '[href*="#"]']], $rule['where']['and']);
        }
    }

    public function testCartCheckoutAndAccountLinksAreOutOfReachOfEveryRule(): void
    {
        $rules = $this->viewModel(pageType: PageType::Category, productPrerender: true)->getRules();

        foreach ($rules as $ruleList) {
            foreach ($ruleList as $rule) {
                self::assertContains(['not' => ['href_matches' => '/*checkout/*']], $rule['where']['and']);
                self::assertContains(['not' => ['href_matches' => '/*customer/account/logout*']], $rule['where']['and']);
                self::assertContains(['not' => ['href_matches' => '/*(customer|checkout|logout)/*']], $rule['where']['and']);
            }
        }
    }

    public function testJsonStaysValidWithSeveralRules(): void
    {
        $json = $this->viewModel(pageType: PageType::Category, productPrerender: true)->getRulesJson();
        $decoded = json_decode($json, true, 512, JSON_THROW_ON_ERROR);

        self::assertSame(['prefetch', 'prerender'], array_keys($decoded));
        self::assertStringNotContainsString('\\/', $json);
    }
}
