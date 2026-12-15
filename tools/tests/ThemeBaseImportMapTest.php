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

final class ThemeBaseImportMapTest extends TestCase
{
    private const TEMPLATE = '/packages/theme-base/Magento_Theme/templates/html/head/head_additional.phtml';
    private const HEAD_LAYOUT = '/packages/theme-base/Magento_Theme/layout/default_head_blocks.xml';
    private const NO_ROUTE_TEMPLATE = '/packages/theme-base/Magento_Cms/templates/default/no-route.phtml';

    private array $lastExcludedBlocks = [];

    private function render(array $importMap, ?string $stylesheet = null, array $childHtml = []): string
    {
        $capturedExclusions = &$this->lastExcludedBlocks;
        $block = new class ($importMap, $stylesheet, $childHtml, $capturedExclusions) {
            public function __construct(
                private readonly array $importMap,
                private readonly ?string $stylesheet,
                private readonly array $childHtml,
                private array &$capturedExclusions
            ) {
            }

            public function getConfigProvider(): object
            {
                return new class ($this->stylesheet === null) {
                    public function __construct(private readonly bool $hmr)
                    {
                    }

                    public function isHmrEnabled(): bool
                    {
                        return $this->hmr;
                    }

                    public function getViteGeneratedPath(): string
                    {
                        return 'vite';
                    }
                };
            }

            public function getViewFileUrl(string $fileId): string
            {
                return (string) $this->stylesheet;
            }

            public function getCriticalCss(): null
            {
                return null;
            }

            public function escapeUrl(string $url): string
            {
                return htmlspecialchars($url, ENT_QUOTES | ENT_SUBSTITUTE);
            }

            public function getImportMap(): array
            {
                return $this->importMap;
            }

            public function getChildHtml(string $name): string
            {
                return (string) ($this->childHtml[$name] ?? '');
            }

            public function getBlockHtml(string $name): string
            {
                return '';
            }

            public function getI18nRuntimeConfig(): array
            {
                return [];
            }

            public function getChildHtmlWithExclusions(array $excludedBlocks): string
            {
                $this->capturedExclusions = $excludedBlocks;
                return (string) ($this->childHtml['__tail__'] ?? '');
            }
        };
        $secureRenderer = new class {
            public function renderTag(string $tag, array $attributes, string $content, bool $escape): string
            {
                return sprintf('<%1$s type="%2$s">%3$s</%1$s>', $tag, $attributes['type'] ?? '', $content);
            }
        };

        ob_start();
        (static function (object $block, object $secureRenderer, string $template): void {
            include $template;
        })($block, $secureRenderer, dirname(__DIR__, 2) . self::TEMPLATE);

        return (string) ob_get_clean();
    }

    private function importMapOf(string $html): string
    {
        self::assertSame(1, preg_match('#<script type="importmap">(.*?)</script>#s', $html, $match));

        return $match[1];
    }

    public function testAnImportMapEntryCannotCloseTheScriptTag(): void
    {
        $html = $this->render(['imports' => ['x' => '/static/</script><script>alert(1)</script>.js']]);

        self::assertStringNotContainsString('<script>alert(1)', $html);
        self::assertSame(
            '{"imports":{"x":"/static/\u003C/script\u003E\u003Cscript\u003Ealert(1)\u003C/script\u003E.js"}}',
            $this->importMapOf($html)
        );
    }

    public function testTheStylesheetUrlIsEscapedOnceWhereItIsPrinted(): void
    {
        $html = $this->render(['imports' => []], 'https://cdn.test/style.css?a=1&b="2"');

        self::assertStringContainsString(
            '<link href="https://cdn.test/style.css?a=1&amp;b=&quot;2&quot;" rel="stylesheet"/>',
            $html
        );
    }

    public function testAmpersandsAreEscapedAndSlashesKept(): void
    {
        $importMap = ['imports' => ['vue' => 'https://cdn.test/vue.js?a=1&b=2']];

        $encoded = $this->importMapOf($this->render($importMap));

        self::assertSame('{"imports":{"vue":"https://cdn.test/vue.js?a=1\u0026b=2"}}', $encoded);
        self::assertSame($importMap, json_decode($encoded, true, 512, JSON_THROW_ON_ERROR));
    }

    public function testHeadCriticalSlotRendersBeforeImportMapAndIsNotRepeatedAfterIt(): void
    {
        $nrSnippet = '<script nonce="nr">window.NREUM||(NREUM={});</script>';
        $html = $this->render(
            ['imports' => ['vue' => '/static/vue.js']],
            '/static/style.css',
            ['head.critical' => $nrSnippet, '__tail__' => '<meta name="tail" content="1"/>']
        );

        $criticalPos = strpos($html, $nrSnippet);
        $importMapPos = strpos($html, '<script type="importmap">');

        self::assertNotFalse($criticalPos);
        self::assertNotFalse($importMapPos);
        self::assertLessThan($importMapPos, $criticalPos);
        self::assertContains('head.critical', $this->lastExcludedBlocks);

        $layoutXml = (string) file_get_contents(dirname(__DIR__, 2) . self::HEAD_LAYOUT);
        self::assertStringContainsString('name="head.critical"', $layoutXml);
    }

    public function testNoRouteTemplateContainsZeroInlineOnclickHandlers(): void
    {
        $noRoutePath = dirname(__DIR__, 2) . self::NO_ROUTE_TEMPLATE;
        self::assertFileExists($noRoutePath);
        $templateSource = (string) file_get_contents($noRoutePath);
        self::assertStringNotContainsStringIgnoringCase('onclick', $templateSource);
    }
}
