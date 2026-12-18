<?php
/**
 * This file is part of the MageObsidian - CloudflareTurnstile project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\CloudflareTurnstile\Test\Unit\Model\Csp;

use Magento\Csp\Model\Collector\DynamicCollector;
use Magento\Csp\Model\Policy\FetchPolicy;
use MageObsidian\CloudflareTurnstile\Test\Unit\CollectorFactory;
use MageObsidian\CloudflareTurnstile\Model\Csp\TurnstilePolicy;
use PHPUnit\Framework\TestCase;

class TurnstilePolicyTest extends TestCase
{
    public function testAuthorizesTheCloudflareOriginForScriptsFramesAndConnections(): void
    {
        $collector = CollectorFactory::create();

        (new TurnstilePolicy($collector))->allow();

        $collected = [];
        foreach ($collector->collect() as $policy) {
            $collected[$policy->getId()] = $policy;
        }
        $this->assertSame(['script-src', 'frame-src', 'connect-src'], array_keys($collected));
        foreach ($collected as $policy) {
            $this->assertInstanceOf(FetchPolicy::class, $policy);
            $this->assertSame(['https://challenges.cloudflare.com'], $policy->getHostSources());
            $this->assertFalse($policy->isNoneAllowed());
            $this->assertFalse($policy->isSelfAllowed());
            $this->assertFalse($policy->isInlineAllowed());
            $this->assertFalse($policy->isEvalAllowed());
            $this->assertSame([], $policy->getNonceValues());
            $this->assertSame([], $policy->getHashes());
        }
    }

    public function testAddsNothingUntilAWidgetAsksForIt(): void
    {
        $collector = CollectorFactory::create();

        new TurnstilePolicy($collector);

        $this->assertSame([], $collector->collect());
    }

    public function testAskingTwiceDoesNotDuplicateTheOrigin(): void
    {
        $collector = CollectorFactory::create();
        $policy = new TurnstilePolicy($collector);

        $policy->allow();
        $policy->allow();

        foreach ($collector->collect() as $collected) {
            $this->assertSame(['https://challenges.cloudflare.com'], array_values(array_unique($collected->getHostSources())));
        }
    }

    public function testNeverWidensAnyOtherDirective(): void
    {
        $this->assertSame(['script-src', 'frame-src', 'connect-src'], TurnstilePolicy::DIRECTIVES);
    }
}
