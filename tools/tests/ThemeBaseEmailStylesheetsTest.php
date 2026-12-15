<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */

declare(strict_types=1);

namespace MageObsidian\Monorepo\Test;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class ThemeBaseEmailStylesheetsTest extends TestCase
{
    private const CSS_DIRECTORY = '/packages/theme-base/web/css/';

    public static function stylesheets(): array
    {
        return [
            'responsive stylesheet' => ['email.css'],
            'inlined stylesheet' => ['email-inline.css'],
        ];
    }

    private function read(string $file): string
    {
        return (string) file_get_contents(dirname(__DIR__, 2) . self::CSS_DIRECTORY . $file);
    }

    private function withoutComments(string $css): string
    {
        return (string) preg_replace('#/\*.*?\*/#s', '', $css);
    }

    #[DataProvider('stylesheets')]
    public function testBothStylesheetsShipWithThemeBase(string $file): void
    {
        self::assertFileExists(dirname(__DIR__, 2) . self::CSS_DIRECTORY . $file);
        self::assertNotSame('', trim($this->read($file)));
    }

    #[DataProvider('stylesheets')]
    public function testNoRuleDependsOnAnUnresolvedCustomProperty(string $file): void
    {
        $css = $this->withoutComments($this->read($file));

        self::assertStringNotContainsString('var(', $css);
        self::assertDoesNotMatchRegularExpression('/(^|[;{\s])--[a-z0-9-]+\s*:/i', $css);
        self::assertStringNotContainsString(':root', $css);
    }

    #[DataProvider('stylesheets')]
    public function testStylesheetsAreBalancedAndFreeOfBuildDirectives(string $file): void
    {
        $css = $this->withoutComments($this->read($file));

        self::assertSame(substr_count($css, '{'), substr_count($css, '}'));
        self::assertStringNotContainsString('@import', $css);
        self::assertStringNotContainsString('@apply', $css);
        self::assertStringNotContainsString('@theme', $css);
    }

    public function testInlinedStylesheetCarriesNoMediaQueriesTheInlinerWouldDrop(): void
    {
        self::assertStringNotContainsString('@media', $this->read('email-inline.css'));
    }

    public function testResponsiveStylesheetCarriesTheMediaQueries(): void
    {
        self::assertMatchesRegularExpression(
            '/@media\s+only\s+screen\s+and\s+\(max-width:\s*\d+px\)/',
            $this->read('email.css')
        );
    }

    public function testInlinedStylesheetStylesTablesButtonsAndTotals(): void
    {
        $css = $this->read('email-inline.css');

        foreach (['table', '.button', '.email-totals', '.grand_total', '.gift-message', '.pickup-details'] as $selector) {
            self::assertStringContainsString($selector, $css);
        }
    }

    public function testInlinedColoursAreConcreteValues(): void
    {
        $css = $this->withoutComments($this->read('email-inline.css'));

        preg_match_all('/(?:color|background-color|border[a-z-]*)\s*:\s*([^;]+);/i', $css, $matches);

        self::assertNotEmpty($matches[1]);
        foreach ($matches[1] as $value) {
            self::assertDoesNotMatchRegularExpression('/\b(var|calc|color-mix)\(/', $value);
        }
    }
}
