<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\Test\Unit\CustomerData;

use Magento\Customer\CustomerData\SectionPoolInterface;
use MageObsidian\ModernFrontend\ViewModel\SectionDataConfig;
use PHPUnit\Framework\TestCase;
use SimpleXMLElement;

class CheckoutSectionStorageTest extends TestCase
{
    private function items(string $type, string $argument): array
    {
        $di = simplexml_load_file(__DIR__ . '/../../../etc/frontend/di.xml');
        $items = $di->xpath('//type[@name="' . $type . '"]/arguments/argument[@name="' . $argument . '"]/item');

        return array_combine(
            array_map(static fn (SimpleXMLElement $item): string => (string)$item['name'], $items),
            array_map(static fn (SimpleXMLElement $item): string => (string)$item, $items)
        );
    }

    public function testTheCheckoutSectionIsKeptInSessionStorage(): void
    {
        $this->assertSame(
            ['obsidian-checkout' => 'obsidian-checkout'],
            $this->items(SectionDataConfig::class, 'sessionSections')
        );
    }

    public function testTheSessionStoredSectionIsTheOneTheCheckoutRegisters(): void
    {
        $this->assertArrayHasKey(
            'obsidian-checkout',
            $this->items(SectionPoolInterface::class, 'sectionSourceMap')
        );
    }
}
