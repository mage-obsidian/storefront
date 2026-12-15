<?php
/**
 * This file is part of the MageObsidian - GoogleAnalytics project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\GoogleAnalytics\Test\Unit\ViewModel;

use Magento\Cookie\Helper\Cookie as CookieHelper;
use Magento\GoogleAdwords\Helper\Data as AdwordsHelper;
use Magento\Store\Api\Data\WebsiteInterface;
use Magento\Store\Model\StoreManagerInterface;
use MageObsidian\GoogleAnalytics\ViewModel\LegacyAdsConfig;
use PHPUnit\Framework\TestCase;

class LegacyAdsConfigTest extends TestCase
{
    private function viewModel(
        bool $active = true,
        string $jsSrc = 'https://www.googleadservices.com/pagead/conversion.js',
        string $imgSrc = 'https://www.googleadservices.com/pagead/conversion/123/?label=lbl&script=0',
        bool $dynamic = true,
        bool $sendCurrency = true,
        bool $restricted = false,
        bool $declined = false
    ): LegacyAdsConfig {
        $helper = $this->createStub(AdwordsHelper::class);
        $helper->method('isGoogleAdwordsActive')->willReturn($active);
        $helper->method('getConversionId')->willReturn(123456);
        $helper->method('getConversionLanguage')->willReturn('en');
        $helper->method('getConversionFormat')->willReturn(2);
        $helper->method('getConversionColor')->willReturn('FFFFFF');
        $helper->method('getConversionLabel')->willReturn('lbl');
        $helper->method('getConversionValue')->willReturn(55.5);
        $helper->method('isDynamicConversionValue')->willReturn($dynamic);
        $helper->method('hasSendConversionValueCurrency')->willReturn($sendCurrency);
        $helper->method('getConversionValueCurrency')->willReturn($sendCurrency ? 'EUR' : false);
        $helper->method('getConversionJsSrc')->willReturn($jsSrc);
        $helper->method('getConversionImgSrc')->willReturn($imgSrc);

        $cookies = $this->createStub(CookieHelper::class);
        $cookies->method('isCookieRestrictionModeEnabled')->willReturn($restricted);
        $cookies->method('isUserNotAllowSaveCookie')->willReturn($declined);

        $website = $this->createStub(WebsiteInterface::class);
        $website->method('getId')->willReturn(1);
        $stores = $this->createStub(StoreManagerInterface::class);
        $stores->method('getWebsite')->willReturn($website);

        return new LegacyAdsConfig($helper, $cookies, $stores);
    }

    public function testBuildsLegacyAdwordsConversionPayloadAndPixel(): void
    {
        $vm = $this->viewModel();

        $this->assertTrue($vm->isEnabled());
        $payload = $vm->toArray();
        $this->assertSame('https://www.googleadservices.com/pagead/conversion.js', $payload['src']);
        $this->assertTrue($payload['dynamicValue']);
        $this->assertSame(123456, $payload['variables']['google_conversion_id']);
        $this->assertSame('EUR', $payload['variables']['google_conversion_currency']);
        $this->assertStringContainsString('label=lbl', $vm->pixelUrl());
    }

    public function testRefusesUntrustedConversionHostAndSuppressesPixelWithoutConsent(): void
    {
        $untrusted = $this->viewModel(jsSrc: 'https://evil.example/conversion.js', imgSrc: 'https://evil.example/p.gif');
        $this->assertFalse($untrusted->isEnabled());
        $this->assertSame('', $untrusted->toJson());
        $this->assertSame('', $untrusted->pixelUrl());

        $declined = $this->viewModel(restricted: true, declined: true);
        $this->assertSame('', $declined->pixelUrl());
    }
}
