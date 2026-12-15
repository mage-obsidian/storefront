<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\Model\Payment;

class HeaderAllowlist
{
    private const string TOKEN = '/^[A-Za-z0-9][A-Za-z0-9-]*$/';

    private const array RESERVED = [
        'authorization',
        'proxy-authorization',
        'cookie',
        'set-cookie',
        'host',
        'origin',
        'referer',
        'content-type',
        'content-length',
        'accept',
        'x-requested-with',
        'x-recaptcha',
        'x-forwarded-for',
        'x-forwarded-host',
        'x-forwarded-proto',
    ];

    private array $allowed;

    public function __construct(array $allowed = [])
    {
        $this->allowed = array_map(
            static fn (mixed $name): string => strtolower(trim((string)$name)),
            array_values($allowed)
        );
    }

    public function normalize(array $requested): array
    {
        $accepted = [];

        foreach ($requested as $name) {
            $name = trim((string)$name);
            $key = strtolower($name);
            if (preg_match(self::TOKEN, $name) !== 1
                || in_array($key, self::RESERVED, true)
                || !in_array($key, $this->allowed, true)
            ) {
                continue;
            }
            $accepted[$key] ??= $name;
        }

        return array_values($accepted);
    }
}
