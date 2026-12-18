<?php
/**
 * This file is part of the MageObsidian - CloudflareTurnstile project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\CloudflareTurnstile\Model\Frontend;

use Magento\Framework\HTTP\PhpEnvironment\RemoteAddress;
use Magento\ReCaptchaUi\Model\ValidationConfigProviderInterface;
use Magento\ReCaptchaValidationApi\Api\Data\ValidationConfigInterface;
use MageObsidian\CloudflareTurnstile\Model\Config;
use MageObsidian\CloudflareTurnstile\Model\Validation\TurnstileValidationConfig;

class ValidationConfigProvider implements ValidationConfigProviderInterface
{
    public function __construct(
        private readonly Config $config,
        private readonly RemoteAddress $remoteAddress
    ) {
    }

    public function get(): ValidationConfigInterface
    {
        return new TurnstileValidationConfig(
            $this->config->secretKey(),
            (string)$this->remoteAddress->getRemoteAddress(),
            $this->config->failureMessage()
        );
    }
}
