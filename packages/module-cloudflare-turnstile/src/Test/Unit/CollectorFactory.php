<?php
/**
 * This file is part of the MageObsidian - CloudflareTurnstile project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\CloudflareTurnstile\Test\Unit;

use Magento\Csp\Model\Collector\CompositeMerger;
use Magento\Csp\Model\Collector\DynamicCollector;
use Magento\Csp\Model\Collector\FetchPolicyMerger;

final class CollectorFactory
{
    public static function create(): DynamicCollector
    {
        return new DynamicCollector(new CompositeMerger([new FetchPolicyMerger()]));
    }
}
