<?php
/**
 * This file is part of the MageObsidian - CloudflareTurnstile project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\CloudflareTurnstile\Test\Unit\Plugin;

use Magento\ReCaptchaUi\Model\ValidationConfigResolverInterface;
use Magento\ReCaptchaValidationApi\Api\Data\ValidationConfigInterface;
use MageObsidian\CloudflareTurnstile\Model\Validation\TurnstileValidationConfig;
use MageObsidian\CloudflareTurnstile\Plugin\BindActionToForm;
use PHPUnit\Framework\TestCase;

class BindActionToFormTest extends TestCase
{
    public function testExpectsTheTokenToBeIssuedForTheFormBeingValidated(): void
    {
        $config = new TurnstileValidationConfig('secret', '203.0.113.9', 'failed');

        $result = (new BindActionToForm())->afterGet(
            $this->createStub(ValidationConfigResolverInterface::class),
            $config,
            'customer_login'
        );

        $this->assertInstanceOf(TurnstileValidationConfig::class, $result);
        $this->assertSame('customer_login', $result->getExpectedAction());
        $this->assertSame('secret', $result->getPrivateKey());
        $this->assertSame('203.0.113.9', $result->getRemoteIp());
        $this->assertSame('failed', $result->getValidationFailureMessage());
        $this->assertSame('', $config->getExpectedAction());
    }

    public function testLeavesTheConfigurationOfAnotherCaptchaTypeAlone(): void
    {
        $config = $this->createStub(ValidationConfigInterface::class);

        $this->assertSame(
            $config,
            (new BindActionToForm())->afterGet(
                $this->createStub(ValidationConfigResolverInterface::class),
                $config,
                'customer_login'
            )
        );
    }
}
