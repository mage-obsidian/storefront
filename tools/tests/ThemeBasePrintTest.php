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

final class ThemeBasePrintTest extends TestCase
{
    private const TEMPLATE = '/packages/theme-base/Magento_Theme/templates/html/print.phtml';

    private function render(object $secureRenderer): string
    {
        ob_start();
        (static function (object $secureRenderer, string $template): void {
            include $template;
        })($secureRenderer, dirname(__DIR__, 2) . self::TEMPLATE);

        return (string) ob_get_clean();
    }

    private function recordingRenderer(): object
    {
        return new class {
            public array $calls = [];

            public function renderTag(string $tag, array $attributes, ?string $content, bool $escape): string
            {
                $this->calls[] = [$tag, $attributes, $content, $escape];

                return sprintf('<%1$s type="%2$s">%3$s</%1$s>', $tag, $attributes['type'] ?? '', (string) $content);
            }
        };
    }

    public function testOpensThePrintDialogFromAModuleScriptTheCspRendererEmits(): void
    {
        $renderer = $this->recordingRenderer();

        $html = $this->render($renderer);

        self::assertCount(1, $renderer->calls);
        self::assertSame('script', $renderer->calls[0][0]);
        self::assertSame(['type' => 'module'], $renderer->calls[0][1]);
        self::assertFalse($renderer->calls[0][3]);
        self::assertStringContainsString('window.print();', $renderer->calls[0][2]);
        self::assertStringStartsWith('<script type="module">', trim($html));
    }

    public function testWaitsForTheDeferredSheetsAndWindowLoadBeforePrinting(): void
    {
        $renderer = $this->recordingRenderer();

        $this->render($renderer);
        $script = $renderer->calls[0][2];

        self::assertStringContainsString('[data-obsidian-sheet]', $script);
        self::assertStringContainsString("document.readyState !== 'complete'", $script);
        self::assertStringContainsString("window.addEventListener('load'", $script);
        self::assertStringContainsString('window.setTimeout', $script);
        self::assertLessThan(strpos($script, 'window.print();'), strpos($script, '[data-obsidian-sheet]'));
    }

    public function testEmitsNoInlineEventHandlerAttributes(): void
    {
        $renderer = $this->recordingRenderer();

        $html = $this->render($renderer);

        self::assertDoesNotMatchRegularExpression('/\son(click|load|error)\s*=/i', $html);
        self::assertDoesNotMatchRegularExpression(
            '/\son(click|load|error)\s*=/i',
            (string) file_get_contents(dirname(__DIR__, 2) . self::TEMPLATE)
        );
    }

    public function testTheDeferredSheetWaitingBehaviourHoldsInTheNodeHarness(): void
    {
        $node = trim((string) shell_exec('command -v node 2>/dev/null'));
        if ($node === '') {
            self::markTestSkipped('Node is not available in this runtime.');
        }

        $output = [];
        exec(
            sprintf(
                '%s --test %s 2>&1',
                escapeshellarg($node),
                escapeshellarg(__DIR__ . '/js/print-deferred-sheets.test.mjs')
            ),
            $output,
            $status
        );

        self::assertSame(0, $status, implode("\n", $output));
    }
}
