<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */

declare(strict_types=1);

namespace MageObsidian\Monorepo\Test;

use Composer\Autoload\ClassLoader;
use MageObsidian\Monorepo\PackageTestLoader;
use PHPUnit\Framework\TestCase;
use RuntimeException;
use stdClass;

final class PackageTestLoaderTest extends TestCase
{
    private string $root;

    protected function setUp(): void
    {
        $this->root = sys_get_temp_dir() . '/package-test-loader-' . bin2hex(random_bytes(4));
        mkdir($this->root . '/packages/module-demo/src', 0777, true);
    }

    protected function tearDown(): void
    {
        exec('rm -rf ' . escapeshellarg($this->root));
    }

    public function testRegistersPsr4NamespacesFromPackageManifests(): void
    {
        file_put_contents(
            $this->root . '/packages/module-demo/composer.json',
            json_encode([
                'name' => 'mage-obsidian/module-demo',
                'autoload' => [
                    'psr-4' => [
                        'MageObsidian\\Demo\\' => 'src/',
                    ],
                ],
            ], JSON_THROW_ON_ERROR),
        );

        $loader = new ClassLoader();
        PackageTestLoader::registerPackages($loader, $this->root);

        self::assertSame(
            [$this->root . '/packages/module-demo/src/'],
            $loader->getPrefixesPsr4()['MageObsidian\\Demo\\'] ?? [],
        );
    }

    public function testResolvesFrameworkRootFromOverride(): void
    {
        self::assertSame(
            realpath($this->root),
            PackageTestLoader::resolveFrameworkRoot('/nonexistent/storefront', $this->root),
        );
    }

    public function testThrowsWhenFrameworkRootIsMissing(): void
    {
        $this->expectException(RuntimeException::class);
        PackageTestLoader::resolveFrameworkRoot('/nonexistent/storefront', $this->root . '/missing');
    }

    public function testGeneratesFactoryForExistingTargetClass(): void
    {
        $factoryClass = stdClass::class . 'Factory';
        if (!class_exists($factoryClass, false)) {
            self::assertTrue(PackageTestLoader::defineFactory($factoryClass));
        }

        self::assertTrue(class_exists($factoryClass, false));
        self::assertTrue(method_exists($factoryClass, 'create'));
    }

    public function testIgnoresNonFactoryOrMissingTargets(): void
    {
        self::assertFalse(PackageTestLoader::defineFactory('NonExistentTargetClass12345Factory'));
        self::assertFalse(PackageTestLoader::defineFactory('MageObsidian\\Monorepo\\NotAFactory'));
        self::assertFalse(PackageTestLoader::defineFactory('PHPUnit\\Framework\\FakeFactory'));
    }
}
