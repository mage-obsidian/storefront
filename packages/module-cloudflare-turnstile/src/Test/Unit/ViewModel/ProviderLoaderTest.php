<?php
/**
 * This file is part of the MageObsidian - CloudflareTurnstile project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\CloudflareTurnstile\Test\Unit\ViewModel;

use Magento\Framework\App\Config\ScopeConfigInterface;
use MageObsidian\CloudflareTurnstile\Model\Config;
use MageObsidian\CloudflareTurnstile\ViewModel\ProviderLoader;
use PHPUnit\Framework\TestCase;

class ProviderLoaderTest extends TestCase
{
    public function testIsNeededOnlyWhenTheStoreSelectedTurnstileForAForm(): void
    {
        $this->assertTrue($this->loader(['customer_login' => 'turnstile'], '0x4AAAA')->isNeeded());
        $this->assertFalse($this->loader(['customer_login' => 'recaptcha'], '0x4AAAA')->isNeeded());
        $this->assertFalse($this->loader(['customer_login' => 'turnstile'], '')->isNeeded());
    }

    /**
     * @param array<string, string> $typeFor
     */
    private function loader(array $typeFor, string $siteKey): ProviderLoader
    {
        $scopeConfig = $this->createStub(ScopeConfigInterface::class);
        $scopeConfig->method('getValue')->willReturnCallback(
            static fn (string $path): mixed => match ($path) {
                'recaptcha_frontend/type_for' => $typeFor,
                'recaptcha_frontend/type_turnstile/public_key' => $siteKey,
                default => null,
            }
        );

        return new ProviderLoader(new Config($scopeConfig));
    }
}
