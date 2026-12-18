<?php
/**
 * This file is part of the MageObsidian - CloudflareTurnstile project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\CloudflareTurnstile\Test\Unit\Model;

use Magento\Framework\App\Config\ScopeConfigInterface;
use Magento\Store\Model\ScopeInterface;
use MageObsidian\CloudflareTurnstile\Model\Config;
use PHPUnit\Framework\TestCase;

class ConfigTest extends TestCase
{
    public function testReadsTheKeysFromTheWebsiteScopeAndTrimsThem(): void
    {
        $config = $this->config([
            'recaptcha_frontend/type_turnstile/public_key' => ' 0x4AAAA ',
            'recaptcha_frontend/type_turnstile/private_key' => "secret\n",
        ]);

        $this->assertSame('0x4AAAA', $config->siteKey());
        $this->assertSame('secret', $config->secretKey());
    }

    public function testReadsTheLanguageFromTheStoreScope(): void
    {
        $scopeConfig = $this->createMock(ScopeConfigInterface::class);
        $scopeConfig->expects($this->once())
            ->method('getValue')
            ->with('recaptcha_frontend/type_turnstile/lang', ScopeInterface::SCOPE_STORE)
            ->willReturn(' es ');

        $this->assertSame('es', (new Config($scopeConfig))->language());
    }

    public function testFallsBackToAutoThemeAndNormalSizeForUnknownValues(): void
    {
        $config = $this->config([
            'recaptcha_frontend/type_turnstile/theme' => 'neon',
            'recaptcha_frontend/type_turnstile/size' => 'huge',
        ]);

        $this->assertSame('auto', $config->theme());
        $this->assertSame('normal', $config->size());
    }

    public function testKeepsTheSupportedThemesAndSizes(): void
    {
        $config = $this->config([
            'recaptcha_frontend/type_turnstile/theme' => 'dark',
            'recaptcha_frontend/type_turnstile/size' => 'flexible',
        ]);

        $this->assertSame('dark', $config->theme());
        $this->assertSame('flexible', $config->size());
    }

    public function testIsSelectedWhenAFormUsesTurnstileAndASiteKeyExists(): void
    {
        $config = $this->config([
            'recaptcha_frontend/type_for' => ['customer_login' => 'turnstile', 'contact' => null],
            'recaptcha_frontend/type_turnstile/public_key' => '0x4AAAA',
        ]);

        $this->assertTrue($config->isSelectedForAnyForm());
    }

    public function testIsNotSelectedWhenNoFormUsesTurnstile(): void
    {
        $config = $this->config([
            'recaptcha_frontend/type_for' => ['customer_login' => 'invisible'],
            'recaptcha_frontend/type_turnstile/public_key' => '0x4AAAA',
        ]);

        $this->assertFalse($config->isSelectedForAnyForm());
    }

    public function testIsNotSelectedWithoutASiteKey(): void
    {
        $config = $this->config(['recaptcha_frontend/type_for' => ['customer_login' => 'turnstile']]);

        $this->assertFalse($config->isSelectedForAnyForm());
    }

    public function testIsNotSelectedWhenTheTypeMapIsMissing(): void
    {
        $this->assertFalse($this->config(['recaptcha_frontend/type_turnstile/public_key' => '0x4AAAA'])->isSelectedForAnyForm());
    }

    public function testNamesTheCaptchaTypeTheFrontendResolverComposes(): void
    {
        $this->assertSame('frontend_turnstile', Config::CAPTCHA_TYPE);
    }

    /**
     * @param array<string, mixed> $values
     */
    private function config(array $values): Config
    {
        $scopeConfig = $this->createStub(ScopeConfigInterface::class);
        $scopeConfig->method('getValue')->willReturnCallback(
            static fn (string $path): mixed => $values[$path] ?? null
        );

        return new Config($scopeConfig);
    }
}
