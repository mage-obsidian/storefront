<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Test\Unit\Etc;

use DOMDocument;
use DOMXPath;
use PHPUnit\Framework\TestCase;

final class WebRestrictionsTest extends TestCase
{
    public function testDeclaresGenericWebRestrictionsForPublicObsidianEndpoints(): void
    {
        $path = dirname(__DIR__, 3) . '/etc/webrestrictions.xml';
        $this->assertFileExists($path);

        $dom = new DOMDocument();
        $this->assertTrue($dom->load($path));

        $xpath = new DOMXPath($dom);
        $actions = [];
        foreach ($xpath->query('/config/action') ?: [] as $node) {
            if ($node instanceof \DOMElement) {
                $actions[$node->getAttribute('path')] = $node->getAttribute('type');
            }
        }

        $this->assertSame('generic', $actions['mage_obsidian_storefront_manifest_index'] ?? null);
        $this->assertSame('generic', $actions['mage_obsidian_cms_css'] ?? null);
    }
}
