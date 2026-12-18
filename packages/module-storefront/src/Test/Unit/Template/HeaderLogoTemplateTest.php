<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Test\Unit\Template;

use DOMDocument;
use DOMXPath;
use Magento\Framework\UrlInterface;
use MageObsidian\Storefront\ViewModel\HeaderLogo;
use PHPUnit\Framework\TestCase;

class HeaderLogoTemplateTest extends TestCase
{
    private const string TEMPLATE = __DIR__ . '/../../../../../theme-base/Magento_Theme/templates/html/header/logo.phtml';

    protected function setUp(): void
    {
        if (!interface_exists(UrlInterface::class) || !function_exists('__')) {
            $this->markTestSkipped('The Magento framework is not available in this runtime.');
        }
    }

    private function render(string $logoAlt, string $themeName): DOMXPath
    {
        $block = new class ($logoAlt, $themeName, new HeaderLogo($this->createStub(UrlInterface::class))) {
            public function __construct(
                private readonly string $logoAlt,
                private readonly string $themeName,
                private readonly HeaderLogo $logoState
            ) {
            }

            public function getData(string $key): HeaderLogo
            {
                return $this->logoState;
            }

            public function getLogoAlt(): string
            {
                return $this->logoAlt;
            }

            public function getThemeName(): string
            {
                return $this->themeName;
            }

            public function getLogoSizeResolver(): ?object
            {
                return null;
            }

            public function getLogoWidth(): int
            {
                return 0;
            }

            public function getLogoHeight(): int
            {
                return 0;
            }

            public function getUrl(string $path): string
            {
                return 'https://shop.test/' . $path;
            }

            public function getLogoSrc(): string
            {
                return 'https://shop.test/media/logo/stores/1/mark.png';
            }
        };
        $escaper = new class {
            public function escapeHtml(mixed $value): string
            {
                return htmlspecialchars((string)$value, ENT_QUOTES);
            }

            public function escapeHtmlAttr(mixed $value): string
            {
                return htmlspecialchars((string)$value, ENT_QUOTES);
            }

            public function escapeUrl(mixed $value): string
            {
                return htmlspecialchars((string)$value, ENT_QUOTES);
            }
        };

        ob_start();
        try {
            (static function () use ($block, $escaper): void {
                include self::TEMPLATE;
            })();
        } finally {
            $html = (string)ob_get_clean();
        }

        $document = new DOMDocument();
        $document->loadHTML('<?xml encoding="utf-8"?>' . $html, LIBXML_NOERROR | LIBXML_NOWARNING);

        return new DOMXPath($document);
    }

    private function imageAlt(DOMXPath $xpath): string
    {
        $image = $xpath->query('//a[contains(@class, "logo")]/img');
        $this->assertSame(1, $image->length);

        return (string)$image->item(0)->attributes->getNamedItem('alt')?->nodeValue;
    }

    public function testTheConfiguredAltTextDescribesTheLogo(): void
    {
        $this->assertSame('Acme Outfitters', $this->imageAlt($this->render('Acme Outfitters', 'Theme')));
    }

    public function testALogoWithoutConfiguredAltTextStillHasAName(): void
    {
        $this->assertSame('Theme', $this->imageAlt($this->render('', 'Theme')));
        $this->assertNotSame('', $this->imageAlt($this->render('', '')));
    }

    public function testTheLogoLinkDoesNotOverrideItsNameWithAHardCodedLabel(): void
    {
        $xpath = $this->render('Acme Outfitters', 'Theme');

        $this->assertSame(0, $xpath->query('//a[contains(@class, "logo")][@aria-label]')->length);
    }

    public function testTheNavToggleIsAButtonThatNamesWhatItControls(): void
    {
        $toggle = $this->render('Acme', 'Theme')->query('//*[@data-action="toggle-nav"]');

        $this->assertSame(1, $toggle->length);
        $node = $toggle->item(0);
        $this->assertSame('button', $node->nodeName);
        $this->assertSame('button', $node->attributes->getNamedItem('type')?->nodeValue);
        $this->assertSame('store.menu', $node->attributes->getNamedItem('aria-controls')?->nodeValue);
        $this->assertSame('false', $node->attributes->getNamedItem('aria-expanded')?->nodeValue);
        $this->assertNotSame('', trim($node->textContent));
    }

    public function testTheNavToggleKeepsTheClassesTheThemeStylesHang(): void
    {
        $classes = $this->render('Acme', 'Theme')->query('//button[@data-action="toggle-nav"]/@class');

        $this->assertSame(1, $classes->length);
        $this->assertSame(['action', 'nav-toggle'], explode(' ', $classes->item(0)->nodeValue));
    }
}
