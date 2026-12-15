<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */

declare(strict_types=1);

namespace MageObsidian\Monorepo\Test;

use MageObsidian\Monorepo\I18nPhraseAlignment;
use PHPUnit\Framework\TestCase;

final class I18nPhraseAlignmentTest extends TestCase
{
    private array $scratchDirs = [];

    protected function tearDown(): void
    {
        foreach ($this->scratchDirs as $dir) {
            $this->removeDirectory($dir);
        }
        $this->scratchDirs = [];
    }

    public function testStorefrontSourcesAndDictionariesAlignWithCanonicalMagentoPhrases(): void
    {
        $root = dirname(__DIR__, 2);
        $vendorGlob = $root . '/tools/ci-php/vendor/mage-os/*/i18n/en_US.csv';
        $effectiveGlob = (glob($vendorGlob) ?: []) !== [] ? $vendorGlob : null;

        $alignmentMap = I18nPhraseAlignment::defaultAlignmentMap($root);
        self::assertGreaterThanOrEqual(44, count($alignmentMap));
        self::assertSame([], I18nPhraseAlignment::inspect($root, $alignmentMap, $effectiveGlob));
    }

    public function testGateRejectsNearNativeDriftAndMissingOrderCancelTranslations(): void
    {
        $root = dirname(__DIR__, 2);
        $fixture = $this->createScratchDir();

        mkdir($fixture . '/packages/module-catalog/src/i18n', 0775, true);
        mkdir($fixture . '/packages/module-catalog/src/ViewModel', 0775, true);
        mkdir($fixture . '/packages/module-sales/src/Controller/Order', 0775, true);
        mkdir($fixture . '/packages/module-sales/src/i18n', 0775, true);

        file_put_contents(
            $fixture . '/packages/module-catalog/src/i18n/en_US.csv',
            "\"Add to cart\",\"Add to cart\"\n"
        );
        file_put_contents(
            $fixture . '/packages/module-catalog/src/i18n/es_ES.csv',
            "\"Add to cart\",\"Agregar al carrito\"\n"
        );
        file_put_contents(
            $fixture . '/packages/module-catalog/src/ViewModel/ProductView.php',
            "<?php\n__('Place order');\n"
        );
        file_put_contents(
            $fixture . '/packages/module-sales/src/Controller/Order/Cancel.php',
            "<?php\n__('Sign in to cancel this order.');\n__('Choose a reason to cancel this order.');\n"
        );
        file_put_contents(
            $fixture . '/packages/module-sales/src/i18n/en_US.csv',
            "\"Sign in to cancel this order.\",\"Sign in to cancel this order.\"\n"
        );
        file_put_contents(
            $fixture . '/packages/module-sales/src/i18n/es_ES.csv',
            "\"Sign in to cancel this order.\",\"Inicia sesión para cancelar este pedido.\"\n"
        );

        $violations = I18nPhraseAlignment::inspect($fixture, I18nPhraseAlignment::defaultAlignmentMap($root));

        self::assertContains(
            'packages/module-catalog/src/i18n/en_US.csv: near-native phrase "Add to cart" must use canonical "Add to Cart"',
            $violations
        );
        self::assertContains(
            'packages/module-catalog/src/ViewModel/ProductView.php: near-native phrase "Place order" must use canonical "Place Order"',
            $violations
        );
        self::assertContains(
            'packages/module-sales/src/i18n/en_US.csv: missing Cancel.php phrase "Choose a reason to cancel this order."',
            $violations
        );
        self::assertContains(
            'packages/module-sales/src/i18n/es_ES.csv: missing Cancel.php phrase "Choose a reason to cancel this order."',
            $violations
        );
    }

    private function createScratchDir(): string
    {
        $base = dirname(__DIR__, 2) . '/.claude-tmp';
        if (!is_dir($base)) {
            mkdir($base, 0775, true);
        }
        $dir = $base . '/i18n-gate-' . bin2hex(random_bytes(6));
        mkdir($dir, 0775, true);
        $this->scratchDirs[] = $dir;

        return $dir;
    }

    private function removeDirectory(string $dir): void
    {
        if (!is_dir($dir)) {
            return;
        }
        $iterator = new \RecursiveIteratorIterator(
            new \RecursiveDirectoryIterator($dir, \FilesystemIterator::SKIP_DOTS),
            \RecursiveIteratorIterator::CHILD_FIRST
        );
        foreach ($iterator as $item) {
            if (!$item instanceof \SplFileInfo) {
                continue;
            }
            if ($item->isDir()) {
                rmdir($item->getPathname());
            } else {
                unlink($item->getPathname());
            }
        }
        rmdir($dir);
    }
}
