<?php
/**
 * This file is part of the MageObsidian - CloudflareTurnstile project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\CloudflareTurnstile\Test\Unit\Plugin;

use Magento\Framework\Validation\ValidationResult;
use Magento\ReCaptchaValidationApi\Api\Data\ValidationConfigInterface;
use Magento\ReCaptchaValidationApi\Api\ValidatorInterface;
use MageObsidian\CloudflareTurnstile\Model\Validation\TurnstileValidationConfig;
use MageObsidian\CloudflareTurnstile\Model\Validator\TurnstileValidator;
use MageObsidian\CloudflareTurnstile\Plugin\RouteTurnstileValidation;
use PHPUnit\Framework\TestCase;

class RouteTurnstileValidationTest extends TestCase
{
    public function testDelegatesToAValidatorOutOfReachOfThePluginOnTheValidatorInterface(): void
    {
        $this->assertNotContains(ValidatorInterface::class, class_implements(TurnstileValidator::class));
    }

    public function testSendsATurnstileConfigurationToTheTurnstileValidator(): void
    {
        $config = new TurnstileValidationConfig('secret', '203.0.113.9', 'failed');
        $expected = new ValidationResult([]);
        $validator = $this->createMock(TurnstileValidator::class);
        $validator->expects($this->once())->method('isValid')->with('token', $config)->willReturn($expected);
        $proceed = static function (): never {
            throw new \LogicException('The core validator must not see a Turnstile token.');
        };

        $result = (new RouteTurnstileValidation($validator))->aroundIsValid(
            $this->createStub(ValidatorInterface::class),
            $proceed,
            'token',
            $config
        );

        $this->assertSame($expected, $result);
    }

    public function testLeavesEveryOtherCaptchaTypeToTheCoreValidator(): void
    {
        $config = $this->createStub(ValidationConfigInterface::class);
        $expected = new ValidationResult(['x' => 'y']);
        $validator = $this->createMock(TurnstileValidator::class);
        $validator->expects($this->never())->method('isValid');
        $received = [];
        $proceed = static function (string $token, ValidationConfigInterface $passed) use (&$received, $expected): ValidationResult {
            $received = [$token, $passed];

            return $expected;
        };

        $result = (new RouteTurnstileValidation($validator))->aroundIsValid(
            $this->createStub(ValidatorInterface::class),
            $proceed,
            'token',
            $config
        );

        $this->assertSame($expected, $result);
        $this->assertSame(['token', $config], $received);
    }
}
