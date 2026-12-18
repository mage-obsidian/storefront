<?php
/**
 * This file is part of the MageObsidian - CloudflareTurnstile project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\CloudflareTurnstile\Plugin;

use Magento\Framework\Validation\ValidationResult;
use Magento\ReCaptchaValidationApi\Api\Data\ValidationConfigInterface;
use Magento\ReCaptchaValidationApi\Api\ValidatorInterface;
use MageObsidian\CloudflareTurnstile\Model\Validation\TurnstileValidationConfig;
use MageObsidian\CloudflareTurnstile\Model\Validator\TurnstileValidator;

class RouteTurnstileValidation
{
    public function __construct(private readonly TurnstileValidator $validator)
    {
    }

    public function aroundIsValid(
        ValidatorInterface $subject,
        callable $proceed,
        string $reCaptchaResponse,
        ValidationConfigInterface $validationConfig
    ): ValidationResult {
        if ($validationConfig instanceof TurnstileValidationConfig) {
            return $this->validator->isValid($reCaptchaResponse, $validationConfig);
        }

        return $proceed($reCaptchaResponse, $validationConfig);
    }
}
