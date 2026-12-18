<?php
/**
 * This file is part of the MageObsidian - CloudflareTurnstile project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\CloudflareTurnstile\Model\Validation;

final class FormAction
{
    public const int MAX_LENGTH = 32;

    public static function forForm(string $formKey): string
    {
        return substr((string)preg_replace('/[^A-Za-z0-9_-]/', '-', $formKey), 0, self::MAX_LENGTH);
    }
}
