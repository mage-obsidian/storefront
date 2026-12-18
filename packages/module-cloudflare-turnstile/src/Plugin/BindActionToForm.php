<?php
/**
 * This file is part of the MageObsidian - CloudflareTurnstile project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\CloudflareTurnstile\Plugin;

use Magento\ReCaptchaUi\Model\ValidationConfigResolverInterface;
use Magento\ReCaptchaValidationApi\Api\Data\ValidationConfigInterface;
use MageObsidian\CloudflareTurnstile\Model\Validation\FormAction;
use MageObsidian\CloudflareTurnstile\Model\Validation\TurnstileValidationConfig;

class BindActionToForm
{
    public function afterGet(
        ValidationConfigResolverInterface $subject,
        ValidationConfigInterface $result,
        string $key
    ): ValidationConfigInterface {
        if (!$result instanceof TurnstileValidationConfig) {
            return $result;
        }

        return $result->withExpectedAction(FormAction::forForm($key));
    }
}
