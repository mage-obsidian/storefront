<?php
/**
 * This file is part of the MageObsidian - CloudflareTurnstile project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\CloudflareTurnstile\Model\Validation;

use Magento\ReCaptchaValidationApi\Api\Data\ValidationConfigExtensionInterface;
use Magento\ReCaptchaValidationApi\Api\Data\ValidationConfigInterface;

class TurnstileValidationConfig implements ValidationConfigInterface
{
    public function __construct(
        private readonly string $privateKey,
        private readonly string $remoteIp,
        private readonly string $validationFailureMessage
    ) {
    }

    public function getPrivateKey(): string
    {
        return $this->privateKey;
    }

    public function getRemoteIp(): string
    {
        return $this->remoteIp;
    }

    public function getValidationFailureMessage(): string
    {
        return $this->validationFailureMessage;
    }

    public function getExtensionAttributes(): ?ValidationConfigExtensionInterface
    {
        return null;
    }
}
