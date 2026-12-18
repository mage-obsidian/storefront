<?php
/**
 * This file is part of the MageObsidian - CloudflareTurnstile project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\CloudflareTurnstile\Test\Unit\Model\Frontend;

use Magento\Framework\App\Config\ScopeConfigInterface;
use MageObsidian\CloudflareTurnstile\Model\Config;
use MageObsidian\CloudflareTurnstile\Model\Frontend\UiConfigProvider;
use PHPUnit\Framework\TestCase;

class UiConfigProviderTest extends TestCase
{
    public function testHandsTheBrowserTheSiteKeyAndTheRenderingChoices(): void
    {
        $values = [
            'recaptcha_frontend/type_turnstile/public_key' => '0x4AAAA',
            'recaptcha_frontend/type_turnstile/theme' => 'dark',
            'recaptcha_frontend/type_turnstile/size' => 'compact',
            'recaptcha_frontend/type_turnstile/lang' => 'es',
        ];
        $scopeConfig = $this->createStub(ScopeConfigInterface::class);
        $scopeConfig->method('getValue')->willReturnCallback(static fn (string $path): mixed => $values[$path] ?? null);

        $this->assertSame(
            [
                'rendering' => ['sitekey' => '0x4AAAA', 'size' => 'compact', 'theme' => 'dark', 'hl' => 'es'],
                'invisible' => false,
            ],
            (new UiConfigProvider(new Config($scopeConfig)))->get()
        );
    }

    public function testNeverCarriesTheSecretKey(): void
    {
        $values = [
            'recaptcha_frontend/type_turnstile/public_key' => '0x4AAAA',
            'recaptcha_frontend/type_turnstile/private_key' => 'super-secret',
        ];
        $scopeConfig = $this->createStub(ScopeConfigInterface::class);
        $scopeConfig->method('getValue')->willReturnCallback(static fn (string $path): mixed => $values[$path] ?? null);

        $this->assertStringNotContainsString(
            'super-secret',
            json_encode((new UiConfigProvider(new Config($scopeConfig)))->get(), JSON_THROW_ON_ERROR)
        );
    }
}
