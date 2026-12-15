<?php
/**
 * This file is part of the MageObsidian - GoogleAnalytics project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\GoogleAnalytics\Test\Unit\ViewModel;

use DOMDocument;
use DOMXPath;
use Magento\Cookie\Helper\Cookie as CookieHelper;
use Magento\GoogleGtag\Model\Config\GtagConfig;
use Magento\Store\Api\Data\WebsiteInterface;
use Magento\Store\Model\StoreManagerInterface;
use MageObsidian\GoogleAnalytics\ViewModel\GoogleAnalyticsConfig;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Twig\Environment;
use Twig\Loader\FilesystemLoader;
use Twig\TwigFilter;
use Twig\TwigFunction;

class GoogleAnalyticsConfigTest extends TestCase
{
    private function viewModel(
        bool $gaAvailable = true,
        string $measurementId = 'G-OBSIDIAN45',
        bool $adsConfigurable = true,
        bool $adsActive = true,
        string $conversionId = 'AW-987654',
        string $conversionLabel = 'purchase_lbl',
        string $adsSrc = 'https://www.googletagmanager.com/gtag/js?id=AW-987654',
        bool $restricted = false,
        int $websiteId = 1
    ): GoogleAnalyticsConfig {
        $gtag = $this->createStub(GtagConfig::class);
        $gtag->method('isGoogleAnalyticsAvailable')->willReturn($gaAvailable);
        $gtag->method('getMeasurementId')->willReturn($measurementId);
        $gtag->method('isGoogleAdwordsConfigurable')->willReturn($adsConfigurable);
        $gtag->method('isGoogleAdwordsActive')->willReturn($adsActive);
        $gtag->method('getConversionId')->willReturn($conversionId);
        $gtag->method('getConversionLabel')->willReturn($conversionLabel);
        $gtag->method('getConversionGtagGlobalSiteTagSrc')->willReturn($adsSrc);

        $cookies = $this->createStub(CookieHelper::class);
        $cookies->method('isCookieRestrictionModeEnabled')->willReturn($restricted);

        $website = $this->createStub(WebsiteInterface::class);
        $website->method('getId')->willReturn($websiteId);
        $stores = $this->createStub(StoreManagerInterface::class);
        $stores->method('getWebsite')->willReturn($website);

        return new GoogleAnalyticsConfig($gtag, $cookies, $stores);
    }

    public function testExposesGa4AndAdsConfigWithConsentRules(): void
    {
        $vm = $this->viewModel(restricted: true, websiteId: 3);

        $this->assertTrue($vm->isEnabled());
        $this->assertSame([
            'consent' => [
                'isCookieRestrictionModeEnabled' => true,
                'currentWebsite' => 3,
                'cookieName' => CookieHelper::IS_USER_ALLOWED_SAVE_COOKIE,
            ],
            'ga4' => [
                'measurementId' => 'G-OBSIDIAN45',
                'src' => 'https://www.googletagmanager.com/gtag/js?id=G-OBSIDIAN45',
            ],
            'ads' => [
                'conversionId' => 'AW-987654',
                'conversionLabel' => 'purchase_lbl',
                'src' => 'https://www.googletagmanager.com/gtag/js?id=AW-987654',
            ],
        ], $vm->toArray());

        $json = $vm->toJson();
        $this->assertNotSame('', $json);
        $this->assertSame($vm->toArray(), json_decode($json, true, 512, JSON_THROW_ON_ERROR));
    }

    public function testDisablesWhenNeitherGa4NorAdsIsConfigured(): void
    {
        $vm = $this->viewModel(gaAvailable: false, adsConfigurable: false);

        $this->assertFalse($vm->isEnabled());
        $this->assertSame('', $vm->toJson());
    }

    public static function untrustedSources(): array
    {
        return [
            ['http://www.googletagmanager.com/gtag/js?id=AW-1'],
            ['https://evil.example/gtag.js'],
            ['https://www.googletagmanager.com.evil.example/gtag.js'],
            ['https://www.googletagmanager.com:8443/gtag/js?id=AW-1'],
            ['https://user@www.googletagmanager.com/gtag/js?id=AW-1'],
            ['javascript:alert(1)'],
            ['/local/gtag.js'],
            [''],
        ];
    }

    #[DataProvider('untrustedSources')]
    public function testRejectsUntrustedOrNonHttpsSources(string $src): void
    {
        $this->assertNull(GoogleAnalyticsConfig::permittedSource($src));

        $vm = $this->viewModel(gaAvailable: false, adsConfigurable: true, adsSrc: $src);
        $this->assertFalse($vm->isEnabled());
    }

    public function testLayoutsRemoveLegacyCoreBlocksAndDeclareDeferNowOnSuccess(): void
    {
        $packageRoot = dirname(__DIR__, 4);

        $defaultDom = new DOMDocument();
        $this->assertTrue($defaultDom->load($packageRoot . '/src/view/frontend/layout/default.xml'));
        $defaultXpath = new DOMXPath($defaultDom);
        $this->assertSame(1, $defaultXpath->query('//referenceBlock[@name="google_gtag_analytics" and @remove="true"]')->length);
        $this->assertSame(1, $defaultXpath->query('//referenceBlock[@name="gtag_google_adwords" and @remove="true"]')->length);
        $this->assertSame(1, $defaultXpath->query('//block[@name="obsidian.google_analytics"]')->length);

        $successDom = new DOMDocument();
        $this->assertTrue($successDom->load($packageRoot . '/src/view/frontend/layout/checkout_onepage_success.xml'));
        $successXpath = new DOMXPath($successDom);
        $this->assertSame(1, $successXpath->query('//referenceBlock[@name="gtag.google.adwords" and @remove="true"]')->length);
        $this->assertSame(1, $successXpath->query('//referenceBlock[@name="google.adwords.code" and @remove="true"]')->length);
        $this->assertSame(
            'now',
            $successXpath->evaluate('string(//referenceBlock[@name="obsidian.google_analytics"]/arguments/argument[@name="defer_until"])')
        );

        $twig = new Environment(new FilesystemLoader($packageRoot . '/src/view/frontend/templates'));
        $twig->addFilter(new TwigFilter('escape_html_attr', static fn (string $v): string => htmlspecialchars($v, ENT_QUOTES)));
        $scripts = [];
        $twig->addFunction(new TwigFunction('script', static function (string $specifier) use (&$scripts): string {
            $scripts[] = $specifier;
            return '';
        }, ['is_safe' => ['html']]));

        $vm = $this->viewModel();
        $block = new class ($vm) {
            public function __construct(private readonly GoogleAnalyticsConfig $cfg)
            {
            }

            public function getGoogleAnalytics(): GoogleAnalyticsConfig
            {
                return $this->cfg;
            }

            public function getDeferUntil(): string
            {
                return 'now';
            }

            public function getDeferReason(): string
            {
                return 'purchase';
            }
        };

        $html = $twig->render('analytics.twig', ['block' => $block]);
        $this->assertStringContainsString('data-google-analytics-consumer', $html);
        $this->assertStringContainsString('data-until="now"', $html);
        $this->assertSame([
            'MageObsidian_Storefront::js/deferred-scripts',
            'MageObsidian_GoogleAnalytics::js/google-analytics',
        ], $scripts);
    }
}
