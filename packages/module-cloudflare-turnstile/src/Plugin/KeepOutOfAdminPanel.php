<?php
/**
 * This file is part of the MageObsidian - CloudflareTurnstile project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\CloudflareTurnstile\Plugin;

use Magento\ReCaptchaUi\Model\CaptchaTypeResolverInterface;
use MageObsidian\CloudflareTurnstile\Model\Config;

class KeepOutOfAdminPanel
{
    public function afterGetCaptchaTypeFor(CaptchaTypeResolverInterface $subject, ?string $result): ?string
    {
        return $result === Config::TYPE ? null : $result;
    }
}
