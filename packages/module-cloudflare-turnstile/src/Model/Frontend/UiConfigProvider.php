<?php
/**
 * This file is part of the MageObsidian - CloudflareTurnstile project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\CloudflareTurnstile\Model\Frontend;

use Magento\ReCaptchaUi\Model\UiConfigProviderInterface;
use MageObsidian\CloudflareTurnstile\Model\Config;

class UiConfigProvider implements UiConfigProviderInterface
{
    public function __construct(private readonly Config $config)
    {
    }

    public function get(): array
    {
        return [
            'rendering' => [
                'sitekey' => $this->config->siteKey(),
                'size' => $this->config->size(),
                'theme' => $this->config->theme(),
                'hl' => $this->config->language(),
            ],
            'invisible' => false,
        ];
    }
}
