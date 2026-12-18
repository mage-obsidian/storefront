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
use Magento\Framework\HTTP\PhpEnvironment\RemoteAddress;
use MageObsidian\CloudflareTurnstile\Model\Config;
use MageObsidian\CloudflareTurnstile\Model\Frontend\ValidationConfigProvider;
use MageObsidian\CloudflareTurnstile\Model\Validation\TurnstileValidationConfig;
use PHPUnit\Framework\TestCase;

class ValidationConfigProviderTest extends TestCase
{
    public function testCarriesTheSecretTheVisitorAddressAndTheFailureMessage(): void
    {
        $values = [
            'recaptcha_frontend/type_turnstile/private_key' => 'secret',
            'recaptcha_frontend/type_turnstile/validation_failure_message' => 'Nope',
        ];
        $scopeConfig = $this->createStub(ScopeConfigInterface::class);
        $scopeConfig->method('getValue')->willReturnCallback(static fn (string $path): mixed => $values[$path] ?? null);
        $remoteAddress = $this->createStub(RemoteAddress::class);
        $remoteAddress->method('getRemoteAddress')->willReturn('203.0.113.9');

        $validationConfig = (new ValidationConfigProvider(new Config($scopeConfig), $remoteAddress))->get();

        $this->assertInstanceOf(TurnstileValidationConfig::class, $validationConfig);
        $this->assertSame('secret', $validationConfig->getPrivateKey());
        $this->assertSame('203.0.113.9', $validationConfig->getRemoteIp());
        $this->assertSame('Nope', $validationConfig->getValidationFailureMessage());
        $this->assertNull($validationConfig->getExtensionAttributes());
    }

    public function testToleratesAnUnknownVisitorAddress(): void
    {
        $remoteAddress = $this->createStub(RemoteAddress::class);
        $remoteAddress->method('getRemoteAddress')->willReturn(false);

        $validationConfig = (new ValidationConfigProvider(
            new Config($this->createStub(ScopeConfigInterface::class)),
            $remoteAddress
        ))->get();

        $this->assertSame('', $validationConfig->getRemoteIp());
    }
}
