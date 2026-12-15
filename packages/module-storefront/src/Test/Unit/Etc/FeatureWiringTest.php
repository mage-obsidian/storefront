<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Test\Unit\Etc;

use DOMDocument;
use DOMElement;
use DOMXPath;
use PHPUnit\Framework\TestCase;

final class FeatureWiringTest extends TestCase
{
    private const FEATURES = [
        'wishlist',
        'compare',
        'registration',
        'reviews',
        'newsletter',
        'contact',
        'login_as_customer',
        'order_cancellation',
    ];

    private function xpath(): DOMXPath
    {
        $dom = new DOMDocument();
        $this->assertTrue($dom->load(dirname(__DIR__, 3) . '/etc/di.xml'));

        return new DOMXPath($dom);
    }

    public function testEveryFeatureHasACheckRegisteredByName(): void
    {
        $names = [];
        $query = '//type[@name="MageObsidian\Storefront\Model\FeatureAvailability"]'
            . '/arguments/argument[@name="checks"]/item';
        foreach ($this->xpath()->query($query) ?: [] as $item) {
            if ($item instanceof DOMElement) {
                $names[] = $item->getAttribute('name');
            }
        }

        $this->assertEqualsCanonicalizing(self::FEATURES, $names);
    }

    public function testTheInterfaceIsBoundToItsImplementation(): void
    {
        $query = '//preference[@for="MageObsidian\Storefront\Api\FeatureAvailabilityInterface"]';
        $nodes = $this->xpath()->query($query);

        $this->assertNotFalse($nodes);
        $this->assertSame(1, $nodes->length);
        $this->assertSame(
            'MageObsidian\Storefront\Model\FeatureAvailability',
            $nodes->item(0)?->attributes?->getNamedItem('type')?->nodeValue
        );
    }

    public function testTheTwigFunctionIsRegisteredOnTheSharedEnvironment(): void
    {
        $query = '//type[@name="MageObsidian\ModernFrontendTwig\Model\Template\EnvironmentFactory"]'
            . '//item[@name="storefront_feature"]';

        $this->assertSame(1, $this->xpath()->query($query)?->length);
    }
}
