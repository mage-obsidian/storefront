<?php
/**
 * This file is part of the MageObsidian - CloudflareTurnstile project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\CloudflareTurnstile\Model\Csp;

use Magento\Csp\Model\Collector\DynamicCollector;
use Magento\Csp\Model\Policy\FetchPolicy;

class TurnstilePolicy
{
    public const string ORIGIN = 'https://challenges.cloudflare.com';

    public const array DIRECTIVES = ['script-src', 'frame-src', 'connect-src'];

    public function __construct(private readonly DynamicCollector $collector)
    {
    }

    public function allow(): void
    {
        foreach (self::DIRECTIVES as $directive) {
            $this->collector->add(new FetchPolicy($directive, false, [self::ORIGIN]));
        }
    }
}
