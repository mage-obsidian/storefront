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
        private readonly string $validationFailureMessage,
        private readonly string $expectedAction = ''
    ) {
    }

    public function getExpectedAction(): string
    {
        return $this->expectedAction;
    }

    public function withExpectedAction(string $expectedAction): self
    {
        return new self($this->privateKey, $this->remoteIp, $this->validationFailureMessage, $expectedAction);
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
