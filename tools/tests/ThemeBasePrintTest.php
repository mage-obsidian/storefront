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

        self::assertSame([['script', ['type' => 'module'], 'window.print();', false]], $renderer->calls);
        self::assertSame('<script type="module">window.print();</script>', trim($html));
    }
}
