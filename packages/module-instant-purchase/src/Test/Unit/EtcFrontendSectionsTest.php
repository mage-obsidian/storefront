<?php
/**
 * This file is part of the MageObsidian - InstantPurchase project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\InstantPurchase\Test\Unit;

use PHPUnit\Framework\TestCase;
use SimpleXMLElement;

class EtcFrontendSectionsTest extends TestCase
{
    private const string FILE = __DIR__ . '/../../etc/frontend/sections.xml';

    private function sectionsOf(string $action): array
    {
        $xml = new SimpleXMLElement((string)file_get_contents(self::FILE));
        $sections = [];
        foreach ($xml->action as $node) {
            if ((string)$node['name'] === $action) {
                foreach ($node->section as $section) {
                    $sections[] = (string)$section['name'];
                }
            }
        }

        return $sections;
    }

    public function testThePurchaseInvalidatesTheSectionsItMoves(): void
    {
        $this->assertEqualsCanonicalizing(
            ['cart', 'checkout-data', 'instant-purchase'],
            $this->sectionsOf('instantpurchase/button/placeOrder')
        );
    }

    public function testTheFileIsWellFormed(): void
    {
        $this->assertNotFalse(simplexml_load_file(self::FILE));
    }
}
