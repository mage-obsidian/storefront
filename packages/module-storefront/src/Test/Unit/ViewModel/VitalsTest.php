<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Test\Unit\ViewModel;

use Magento\Cookie\Helper\Cookie as CookieHelper;
use Magento\Framework\App\Config\ScopeConfigInterface;
use Magento\Store\Api\Data\WebsiteInterface;
use Magento\Store\Model\StoreManagerInterface;
use MageObsidian\Storefront\Model\PageType;
use MageObsidian\Storefront\Model\PageTypeResolver;
use MageObsidian\Storefront\ViewModel\Vitals;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class VitalsTest extends TestCase
{
    protected function setUp(): void
    {
        if (!class_exists(CookieHelper::class) || !class_exists(PageTypeResolver::class)) {
            $this->markTestSkipped('Magento Cookie and Framework are not available in this runtime.');
        }
    }

    private function viewModel(
        bool $enabled = true,
        mixed $sampleRate = '100',
        PageType $pageType = PageType::Category,
        bool $restricted = false
    ): Vitals {
        $scopeConfig = $this->createStub(ScopeConfigInterface::class);
        $scopeConfig->method('isSetFlag')->willReturn($enabled);
        $scopeConfig->method('getValue')->willReturn($sampleRate);

        $resolver = $this->createStub(PageTypeResolver::class);
        $resolver->method('resolve')->willReturn($pageType);

        $cookies = $this->createStub(CookieHelper::class);
        $cookies->method('isCookieRestrictionModeEnabled')->willReturn($restricted);

        $website = $this->createStub(WebsiteInterface::class);
        $website->method('getId')->willReturn('3');
        $stores = $this->createStub(StoreManagerInterface::class);
        $stores->method('getWebsite')->willReturn($website);

        return new Vitals($scopeConfig, $resolver, $cookies, $stores);
    }

    public function testItMirrorsTheEnableFlag(): void
    {
        self::assertTrue($this->viewModel()->isEnabled());
        self::assertFalse($this->viewModel(enabled: false)->isEnabled());
    }

    public static function sampleRates(): array
    {
        return [
            'in range' => ['10', 10],
            'zero' => ['0', 0],
            'full' => ['100', 100],
            'above' => ['250', 100],
            'below' => ['-4', 0],
            'decimal' => ['12.9', 12],
            'unset' => [null, 100],
            'garbage' => ['all of them', 100],
        ];
    }

    #[DataProvider('sampleRates')]
    public function testSampleRateIsClampedToAPercentage(mixed $configured, int $expected): void
    {
        self::assertSame($expected, $this->viewModel(sampleRate: $configured)->getSampleRate());
    }

    public function testConfigCarriesTheRateThePageTypeAndTheConsentRule(): void
    {
        $config = $this->viewModel(sampleRate: '25', pageType: PageType::Product, restricted: true)->getConfig();

        self::assertSame(
            [
                'sampleRate' => 25,
                'pageType' => 'product',
                'consent' => [
                    'isCookieRestrictionModeEnabled' => true,
                    'currentWebsite' => 3,
                    'cookieName' => CookieHelper::IS_USER_ALLOWED_SAVE_COOKIE,
                ],
            ],
            $config
        );
    }

    public function testConfigHoldsNoAddressTextOrIdentifier(): void
    {
        $json = $this->viewModel()->getConfigJson();

        self::assertSame(['sampleRate', 'pageType', 'consent'], array_keys(json_decode($json, true, 512, JSON_THROW_ON_ERROR)));
        self::assertStringNotContainsString('http', $json);
    }

    public function testJsonCannotCloseTheScriptItIsEmbeddedIn(): void
    {
        $json = $this->viewModel()->getConfigJson();

        self::assertStringNotContainsString('<', $json);
        self::assertStringNotContainsString('>', $json);
    }
}
