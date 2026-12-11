<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */

declare(strict_types=1);

namespace MageObsidian\Monorepo\Test;

use PHPUnit\Framework\TestCase;

final class ThemeBaseHygieneTest extends TestCase
{
    public function testThemeBaseColorTokensUseValidTailwindV4CssValues(): void
    {
        $css = (string) file_get_contents(dirname(__DIR__, 2) . '/packages/theme-base/web/css/theme.source.css');

        preg_match_all('/--color-[a-z0-9-]+\s*:\s*([^;]+);/i', $css, $matches);
        self::assertNotEmpty($matches[1]);

        foreach ($matches[1] as $value) {
            self::assertDoesNotMatchRegularExpression('/^\d+\s+\d+\s+\d+$/', trim($value));
        }
    }

    public function testNoPackageUsesUnboundGreaterOrEqualConstraintsForNonPhpDependencies(): void
    {
        $root = dirname(__DIR__, 2);
        $violations = [];

        foreach (glob($root . '/packages/*/composer.json') ?: [] as $manifestPath) {
            $manifest = json_decode((string) file_get_contents($manifestPath), true, 512, JSON_THROW_ON_ERROR);
            foreach ($manifest['require'] ?? [] as $dependency => $constraint) {
                if ($dependency === 'php') {
                    continue;
                }
                if (is_string($constraint) && str_starts_with(trim($constraint), '>=')) {
                    $violations[] = sprintf('%s requires %s %s', basename(dirname($manifestPath)), $dependency, $constraint);
                }
            }
        }

        self::assertSame([], $violations);
    }

    public function testThemeBaseHasNoRemovedScaffoldBlocks(): void
    {
        $themeBase = dirname(__DIR__, 2) . '/packages/theme-base';
        $searchLayout = (string) file_get_contents($themeBase . '/Magento_Search/layout/default.xml');

        self::assertStringNotContainsString('search.panel.content', $searchLayout);
        self::assertFileDoesNotExist($themeBase . '/Magento_Catalog/layout/default.xml');
        self::assertFileDoesNotExist($themeBase . '/Magento_Directory/layout/default.xml');
        self::assertFileDoesNotExist($themeBase . '/Magento_Store/layout/default.xml');
        self::assertFileDoesNotExist($themeBase . '/Magento_Search/templates/form.mini.phtml');
    }

    public function testThemeBaseEnablesVueRuntimeOnly(): void
    {
        $configPath = dirname(__DIR__, 2) . '/packages/theme-base/web/theme.config.js';
        $source = (string) file_get_contents($configPath);

        self::assertMatchesRegularExpression('/\bvue\s*:\s*\{[^}]*\bruntimeOnly\s*:\s*true\b/s', $source);
    }
}
