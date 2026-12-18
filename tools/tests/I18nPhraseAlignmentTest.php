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
            'packages/module-sales/src/Controller/Order/Cancel.php: phrase "Choose a reason to cancel this order." is missing from packages/module-sales/src/i18n/en_US.csv',
            $violations
        );
    }

    public function testGateRejectsSpanishDictionariesThatDriftFromEnglish(): void
    {
        $fixture = $this->createScratchDir();
        $dictionary = $fixture . '/packages/module-wishlist/src/i18n';
        mkdir($dictionary, 0775, true);
        file_put_contents($dictionary . '/en_US.csv', "\"Add\",\"Add\"\n\"Remove\",\"Remove\"\n\"Share\",\"Share\"\n");
        file_put_contents($dictionary . '/es_ES.csv', "\"Add\",\"Agregar\"\n\"Share\",\"\"\n\"Stale\",\"Obsoleto\"\n");

        $violations = I18nPhraseAlignment::inspect($fixture, []);

        self::assertContains('packages/module-wishlist/src/i18n/es_ES.csv: missing translation for "Remove"', $violations);
        self::assertContains('packages/module-wishlist/src/i18n/es_ES.csv: empty translation for "Share"', $violations);
        self::assertContains('packages/module-wishlist/src/i18n/es_ES.csv: extra key "Stale" absent from en_US.csv', $violations);
        self::assertNotContains('packages/module-wishlist/src/i18n/es_ES.csv: missing translation for "Add"', $violations);
    }

    public function testGateRejectsAnEnglishDictionaryWithoutSpanishCompanion(): void
    {
        $fixture = $this->createScratchDir();
        $dictionary = $fixture . '/packages/module-wishlist/src/i18n';
        mkdir($dictionary, 0775, true);
        file_put_contents($dictionary . '/en_US.csv', "\"Add\",\"Add\"\n");

        self::assertContains(
            'packages/module-wishlist/src/i18n/en_US.csv: missing es_ES.csv companion dictionary',
            I18nPhraseAlignment::inspect($fixture, [])
        );
    }

    public function testGateRejectsSourcePhrasesTheDictionaryDoesNotCarry(): void
    {
        $fixture = $this->createScratchDir();
        mkdir($fixture . '/packages/module-wishlist/src/i18n', 0775, true);
        mkdir($fixture . '/packages/module-wishlist/src/ViewModel', 0775, true);
        mkdir($fixture . '/packages/module-wishlist/src/view/frontend/web/components', 0775, true);
        mkdir($fixture . '/packages/module-wishlist/src/view/frontend/templates', 0775, true);
        mkdir($fixture . '/packages/module-cart/src/ViewModel', 0775, true);
        file_put_contents($fixture . '/packages/module-wishlist/src/i18n/en_US.csv', "\"Known\",\"Known\"\n");
        file_put_contents($fixture . '/packages/module-wishlist/src/i18n/es_ES.csv', "\"Known\",\"Conocido\"\n");
        file_put_contents(
            $fixture . '/packages/module-wishlist/src/ViewModel/Labels.php',
            "<?php\n__('Known');\n__('Unknown phrase');\n__('Invalid Form Key. Please refresh the page.');\n"
        );
        file_put_contents(
            $fixture . '/packages/module-wishlist/src/view/frontend/web/components/Card.vue',
            "<template><p>{{ i18n.\$t('Card caption') }}</p></template>\n"
        );
        file_put_contents(
            $fixture . '/packages/module-wishlist/src/view/frontend/templates/card.twig',
            "<p>{{ __('Twig caption') }}</p>\n"
        );
        file_put_contents($fixture . '/packages/module-cart/src/ViewModel/Labels.php', "<?php\n__('Orphan phrase');\n");

        $violations = I18nPhraseAlignment::inspect($fixture, []);

        foreach (
            [
                'packages/module-wishlist/src/ViewModel/Labels.php: phrase "Unknown phrase"',
                'packages/module-wishlist/src/view/frontend/web/components/Card.vue: phrase "Card caption"',
                'packages/module-wishlist/src/view/frontend/templates/card.twig: phrase "Twig caption"',
            ] as $expected
        ) {
            self::assertContains($expected . ' is missing from packages/module-wishlist/src/i18n/en_US.csv', $violations);
        }
        self::assertContains(
            'packages/module-cart/src/ViewModel/Labels.php: phrase "Orphan phrase" is missing from packages/module-cart/src/i18n/en_US.csv',
            $violations
        );
        self::assertCount(4, $violations);
    }

    public function testGateRejectsLiteralEnglishFallbacksInComponents(): void
    {
        $fixture = $this->createScratchDir();
        $components = $fixture . '/packages/module-wishlist/src/view/frontend/web/components';
        mkdir($fixture . '/packages/module-wishlist/src/i18n', 0775, true);
        mkdir($components, 0775, true);
        file_put_contents(
            $fixture . '/packages/module-wishlist/src/i18n/en_US.csv',
            "\"Covered\",\"Covered\"\n"
        );
        file_put_contents(
            $fixture . '/packages/module-wishlist/src/i18n/es_ES.csv',
            "\"Covered\",\"Cubierto\"\n"
        );
        file_put_contents(
            $components . '/Bad.vue',
            "<script setup lang=\"ts\">\n"
            . "const a = props.labels.one ?? \"Literal one\";\n"
            . "const b = data.two || 'Literal two';\n"
            . "const c = t('three', 'Literal three');\n"
            . "withDefaults(defineProps<{ label?: string }>(), { label: \"in your bag\", buttonText: 'Buy now' });\n"
            . "</script>\n"
        );
        file_put_contents(
            $components . '/Good.vue',
            "<script setup lang=\"ts\">\n"
            . "const a = props.labels.one ?? i18n.\$t(\"Covered\");\n"
            . "const b = data.two ?? \"\";\n"
            . "const c = data.kind || \"button\";\n"
            . "const d = t('three', i18n.\$t('Covered'));\n"
            . "withDefaults(defineProps<{ label?: string }>(), { label: () => i18n.\$t(\"Covered\") });\n"
            . "</script>\n"
        );

        $violations = I18nPhraseAlignment::inspect($fixture, []);

        $literal = static fn (int $line, string $text): string => sprintf(
            'packages/module-wishlist/src/view/frontend/web/components/Bad.vue:%d: literal fallback "%s" must go through i18n.$t("...")',
            $line,
            $text
        );
        foreach ([[2, 'Literal one'], [3, 'Literal two'], [4, 'Literal three'], [5, 'in your bag'], [5, 'Buy now']] as [$line, $text]) {
            self::assertContains($literal($line, $text), $violations);
        }
        self::assertCount(5, $violations);
    }

    public function testGateReadsTheDictionaryAtTheRootOfATheme(): void
    {
        $fixture = $this->createScratchDir();
        mkdir($fixture . '/packages/theme-base/i18n', 0775, true);
        mkdir($fixture . '/packages/theme-base/Magento_Theme/templates', 0775, true);
        file_put_contents($fixture . '/packages/theme-base/i18n/en_US.csv', "\"My Cart\",\"My Cart\"\n");
        file_put_contents($fixture . '/packages/theme-base/i18n/es_ES.csv', "\"My Cart\",\"Mi carrito\"\n");
        file_put_contents(
            $fixture . '/packages/theme-base/Magento_Theme/templates/links.phtml',
            "<?= __('My Cart') ?><?= __('Store logo') ?>\n"
        );

        self::assertSame(
            ['packages/theme-base/Magento_Theme/templates/links.phtml: phrase "Store logo" is missing from packages/theme-base/i18n/en_US.csv'],
            I18nPhraseAlignment::inspect($fixture, [])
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
