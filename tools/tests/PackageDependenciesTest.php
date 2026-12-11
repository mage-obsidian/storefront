<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */

declare(strict_types=1);

namespace MageObsidian\Monorepo\Test;

use MageObsidian\Monorepo\PackageDependencies;
use PHPUnit\Framework\TestCase;

final class PackageDependenciesTest extends TestCase
{
    private string $fixtureRoot;

    protected function setUp(): void
    {
        $this->fixtureRoot = dirname(__DIR__, 2) . '/.phpunit.cache/pkg-deps-' . bin2hex(random_bytes(4));
        mkdir($this->fixtureRoot . '/packages', 0777, true);
    }

    protected function tearDown(): void
    {
        exec('rm -rf ' . escapeshellarg($this->fixtureRoot));
    }

    public function testMonorepoPackagesDeclareAllRealDependencies(): void
    {
        $root = dirname(__DIR__, 2);

        self::assertSame([], PackageDependencies::violations($root));
    }

    public function testReportsMissingComposerRequireForSequencedAndUsedModules(): void
    {
        $this->writeModule('module-alpha', 'mage-obsidian/module-alpha', 'MageObsidian_Alpha', 'MageObsidian\\Alpha\\', [
            'mage-obsidian/module-modern-frontend' => '^4.3',
        ], ['MageObsidian_ModernFrontend']);

        $this->writeModule('module-beta', 'mage-obsidian/module-beta', 'MageObsidian_Beta', 'MageObsidian\\Beta\\', [
            'mage-obsidian/module-modern-frontend' => '^4.3',
        ], ['MageObsidian_ModernFrontend', 'MageObsidian_Alpha']);

        $this->writeFile(
            'module-beta/src/view/frontend/templates/example.twig',
            '<div>ok</div>',
        );

        self::assertSame([
            'module-beta/composer.json is missing require "mage-obsidian/module-alpha" (sequenced MageObsidian_Alpha)',
            'module-beta/composer.json is missing require "mage-obsidian/module-modern-frontend-twig" (used MageObsidian_ModernFrontendTwig)',
            'module-beta/src/etc/module.xml is missing sequence "MageObsidian_ModernFrontendTwig"',
        ], PackageDependencies::violations($this->fixtureRoot));
    }

    public function testReportsMissingSequenceForPhpDependency(): void
    {
        $this->writeModule('module-alpha', 'mage-obsidian/module-alpha', 'MageObsidian_Alpha', 'MageObsidian\\Alpha\\', [
            'mage-obsidian/module-modern-frontend' => '^4.3',
        ], ['MageObsidian_ModernFrontend']);

        $this->writeModule('module-beta', 'mage-obsidian/module-beta', 'MageObsidian_Beta', 'MageObsidian\\Beta\\', [
            'mage-obsidian/module-alpha' => '^4.3',
            'mage-obsidian/module-modern-frontend' => '^4.3',
        ], ['MageObsidian_ModernFrontend']);

        $this->writeFile(
            'module-beta/src/Model/Example.php',
            "<?php\nuse MageObsidian\\Alpha\\Model\\Service;\n",
        );

        self::assertSame([
            'module-beta/src/etc/module.xml is missing sequence "MageObsidian_Alpha"',
        ], PackageDependencies::violations($this->fixtureRoot));
    }

    public function testReportsCircularModuleSequence(): void
    {
        $this->writeModule('module-alpha', 'mage-obsidian/module-alpha', 'MageObsidian_Alpha', 'MageObsidian\\Alpha\\', [
            'mage-obsidian/module-beta' => '^4.3',
        ], ['MageObsidian_Beta']);

        $this->writeModule('module-beta', 'mage-obsidian/module-beta', 'MageObsidian_Beta', 'MageObsidian\\Beta\\', [
            'mage-obsidian/module-alpha' => '^4.3',
        ], ['MageObsidian_Alpha']);

        self::assertSame([
            'Circular module sequence detected: MageObsidian_Alpha -> MageObsidian_Beta -> MageObsidian_Alpha',
        ], PackageDependencies::violations($this->fixtureRoot));
    }

    private function writeModule(
        string $dir,
        string $packageName,
        string $moduleName,
        string $namespace,
        array $require,
        array $sequence,
    ): void {
        $this->writeFile($dir . '/composer.json', json_encode([
            'name' => $packageName,
            'require' => $require,
            'autoload' => ['psr-4' => [$namespace => 'src/']],
        ], JSON_PRETTY_PRINT));

        $seqTags = implode("\n", array_map(
            static fn (string $m): string => sprintf('            <module name="%s"/>', $m),
            $sequence,
        ));
        $xml = <<<XML
<?xml version="1.0"?>
<config>
    <module name="{$moduleName}">
        <sequence>
{$seqTags}
        </sequence>
    </module>
</config>
XML;
        $this->writeFile($dir . '/src/etc/module.xml', $xml);
    }

    private function writeFile(string $relative, string $content): void
    {
        $path = $this->fixtureRoot . '/packages/' . $relative;
        if (!is_dir(dirname($path))) {
            mkdir(dirname($path), 0777, true);
        }
        file_put_contents($path, $content);
    }
}
