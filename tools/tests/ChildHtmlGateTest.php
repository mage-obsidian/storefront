<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */

declare(strict_types=1);

namespace MageObsidian\Monorepo\Test;

use MageObsidian\Monorepo\ChildHtmlGate;
use PHPUnit\Framework\TestCase;

final class ChildHtmlGateTest extends TestCase
{
    private string $root;

    protected function setUp(): void
    {
        $this->root = dirname(__DIR__, 2) . '/.phpunit.cache/child-html-gate-' . bin2hex(random_bytes(4));
        mkdir($this->root . '/packages', 0777, true);
    }

    protected function tearDown(): void
    {
        exec('rm -rf ' . escapeshellarg($this->root));
    }

    private function write(string $relative, string $contents): void
    {
        $path = $this->root . '/' . $relative;
        if (!is_dir(dirname($path))) {
            mkdir(dirname($path), 0777, true);
        }
        file_put_contents($path, $contents);
    }

    private function layout(string $body): void
    {
        $this->write(
            'packages/module-a/src/view/frontend/layout/catalog_product_view.xml',
            '<page><body>' . $body . '</body></page>',
        );
    }

    private function template(string $twig, string $name = 'view'): void
    {
        $this->write('packages/module-a/src/view/frontend/templates/' . $name . '.twig', $twig);
    }

    public function testRepositoryTemplatesHaveNoDeadChildHtml(): void
    {
        $root = dirname(__DIR__, 2);
        $allowlist = json_decode(
            (string) file_get_contents($root . '/tools/data/child-html-allowlist.json'),
            true,
            512,
            JSON_THROW_ON_ERROR,
        );

        self::assertSame([], ChildHtmlGate::violations($root, [], [], array_keys($allowlist['aliases'])));
    }

    public function testAnAliasDeclaredByABlockNameIsAlive(): void
    {
        $this->layout('<block class="X" name="product.info.extra"/>');
        $this->template("{{ child_html('product.info.extra') }}");

        self::assertSame([], ChildHtmlGate::violations($this->root));
    }

    public function testAnAliasDeclaredByAnAsAttributeIsAlive(): void
    {
        $this->layout('<block class="X" name="product.price.tier" as="tier_price"/>');
        $this->template('{{ child_html("tier_price") }}');

        self::assertSame([], ChildHtmlGate::violations($this->root));
    }

    public function testAContainerCountsAsADeclaration(): void
    {
        $this->layout('<container name="product.info.addto"/>');
        $this->template("{{ child_html('product.info.addto') }}");

        self::assertSame([], ChildHtmlGate::violations($this->root));
    }

    public function testAnUndeclaredAliasIsReportedWithItsFileAndLine(): void
    {
        $this->layout('<block class="X" name="alive"/>');
        $this->template("<div>\n{{ child_html('alive') }}\n{{ child_html('ghost') }}\n</div>");

        self::assertSame(
            [
                "packages/module-a/src/view/frontend/templates/view.twig:3 child_html('ghost') "
                . 'has no layout block or container with that name or alias',
            ],
            ChildHtmlGate::violations($this->root),
        );
    }

    public function testEveryDeadCallOfATemplateIsReported(): void
    {
        $this->template("{{ child_html('one') }}{{ child_html('two', false) }}");

        self::assertCount(2, ChildHtmlGate::violations($this->root));
    }

    public function testACallInsideATwigCommentIsIgnored(): void
    {
        $this->template("{# child_html('ghost') #}\n{{ 1 }}");

        self::assertSame([], ChildHtmlGate::violations($this->root));
    }

    public function testACommentDoesNotShiftTheReportedLine(): void
    {
        $this->template("{#\nnote\n#}\n{{ child_html('ghost') }}");

        self::assertStringContainsString('view.twig:4 ', ChildHtmlGate::violations($this->root)[0]);
    }

    public function testADynamicAliasIsLeftAlone(): void
    {
        $this->template("{{ child_html(name) }}{{ child_html('prefix.' ~ name) }}");

        self::assertSame([], ChildHtmlGate::violations($this->root));
    }

    public function testAReferenceDoesNotDeclareAnything(): void
    {
        $this->layout('<referenceBlock name="ghost"/><referenceContainer name="ghost2"/>');
        $this->template("{{ child_html('ghost') }}");

        self::assertCount(1, ChildHtmlGate::violations($this->root));
    }

    public function testALayoutOfAnotherPackageDeclaresTheAlias(): void
    {
        $this->write(
            'packages/module-b/src/view/frontend/layout/default.xml',
            '<page><body><container name="content.bottom"/></body></page>',
        );
        $this->template("{{ child_html('content.bottom') }}");

        self::assertSame([], ChildHtmlGate::violations($this->root));
    }

    public function testThemeBaseLayoutsCountAsDeclarations(): void
    {
        $this->write(
            'packages/theme-base/Magento_Theme/layout/default.xml',
            '<page><body><container name="header.panel"/></body></page>',
        );
        $this->template("{{ child_html('header.panel') }}");

        self::assertSame([], ChildHtmlGate::violations($this->root));
    }

    public function testAnExtraTemplateRootIsScannedAgainstTheStorefrontLayouts(): void
    {
        $this->layout('<container name="product.info.extra"/>');
        $this->write('theme/Magento_Catalog/templates/product/view.twig', "{{ child_html('product.info.extra') }}{{ child_html('gone') }}");

        $violations = ChildHtmlGate::violations($this->root, [$this->root . '/theme']);

        self::assertCount(1, $violations);
        self::assertStringContainsString("child_html('gone')", $violations[0]);
    }

    public function testAnExtraLayoutRootCanDeclareTheAlias(): void
    {
        $this->template("{{ child_html('from.theme') }}");
        $this->write('theme/layout/x.xml', '<page><body><block class="X" name="from.theme"/></body></page>');

        self::assertSame([], ChildHtmlGate::violations($this->root, [], [$this->root . '/theme/layout']));
    }

    public function testAnAllowlistedAliasIsAccepted(): void
    {
        $this->template("{{ child_html('core.provided') }}");

        self::assertSame([], ChildHtmlGate::violations($this->root, [], [], ['core.provided']));
    }

    public function testTemplatesUnderTestAndVendorDirectoriesAreNotScanned(): void
    {
        $this->template("{{ child_html('ghost') }}", 'Test/skipped');
        $this->template("{{ child_html('ghost') }}", 'vendor/skipped');

        self::assertSame([], ChildHtmlGate::violations($this->root));
    }

    public function testAMalformedLayoutDoesNotBreakTheScan(): void
    {
        $this->write('packages/module-a/src/view/frontend/layout/broken.xml', '<page><body>');
        $this->layout('<container name="ok"/>');
        $this->template("{{ child_html('ok') }}");

        self::assertSame([], ChildHtmlGate::violations($this->root));
    }

    public function testTheCommandExitsNonZeroOnADeadAlias(): void
    {
        $this->template("{{ child_html('ghost') }}");
        $command = sprintf(
            'php %s --templates %s 2>&1',
            escapeshellarg(dirname(__DIR__, 2) . '/bin/child-html-gate'),
            escapeshellarg($this->root . '/packages/module-a/src/view/frontend/templates'),
        );
        exec($command, $output, $code);

        self::assertSame(1, $code);
        self::assertStringContainsString("child_html('ghost')", implode("\n", $output));
    }

    public function testTheCommandExitsZeroWhenNothingIsDead(): void
    {
        $this->template("{# child_html('ghost') #}");
        $command = sprintf(
            'php %s --templates %s 2>&1',
            escapeshellarg(dirname(__DIR__, 2) . '/bin/child-html-gate'),
            escapeshellarg($this->root . '/packages/module-a/src/view/frontend/templates'),
        );
        exec($command, $output, $code);

        self::assertSame(0, $code, implode("\n", $output));
    }

    public function testTheCommandRejectsAFlagItDoesNotKnow(): void
    {
        exec(sprintf('php %s --bogus x 2>&1', escapeshellarg(dirname(__DIR__, 2) . '/bin/child-html-gate')), $output, $code);

        self::assertSame(2, $code);
    }
}
