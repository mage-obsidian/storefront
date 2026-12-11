<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */

declare(strict_types=1);

namespace MageObsidian\Monorepo;

use Composer\Autoload\ClassLoader;
use RuntimeException;

final class PackageTestLoader
{
    public static function registerPackages(ClassLoader $loader, string $root): void
    {
        foreach (glob($root . '/packages/*/composer.json') ?: [] as $manifest) {
            $data = json_decode((string) file_get_contents($manifest), true, 512, JSON_THROW_ON_ERROR);
            $packageDir = dirname($manifest);
            foreach ($data['autoload']['psr-4'] ?? [] as $prefix => $relative) {
                $paths = is_array($relative) ? $relative : [$relative];
                foreach ($paths as $path) {
                    $loader->addPsr4($prefix, $packageDir . '/' . ltrim((string) $path, '/'));
                }
            }
        }
    }

    public static function resolveFrameworkRoot(string $storefrontRoot, ?string $envOverride = null): string
    {
        $override = trim((string) ($envOverride ?? ''));
        $candidate = $override !== ''
            ? (str_starts_with($override, '/') ? $override : $storefrontRoot . '/' . $override)
            : dirname($storefrontRoot) . '/framework';

        $resolved = realpath($candidate);
        if ($resolved === false || !is_dir($resolved . '/packages')) {
            throw new RuntimeException(sprintf(
                'No MageObsidian framework checkout at %s. Clone mage-obsidian/framework next to this repository or set MAGE_OBSIDIAN_FRAMEWORK_DIR.',
                $candidate,
            ));
        }

        return $resolved;
    }

    public static function registerFactoryAutoloader(): void
    {
        spl_autoload_register(static function (string $class): void {
            self::defineFactory($class);
        });
    }

    public static function defineFactory(string $class): bool
    {
        if (
            !str_ends_with($class, 'Factory')
            || str_starts_with($class, 'PHPUnit\\')
            || preg_match('/^[A-Za-z_][A-Za-z0-9_\\\\]*Factory$/', $class) !== 1
        ) {
            return false;
        }

        $target = substr($class, 0, -7);
        if ($target === '' || (!class_exists($target) && !interface_exists($target))) {
            return false;
        }

        $pos = strrpos($class, '\\');
        $namespace = $pos === false ? '' : substr($class, 0, $pos);
        $shortName = $pos === false ? $class : substr($class, $pos + 1);
        $nsLine = $namespace === '' ? '' : sprintf("namespace %s;\n", $namespace);
        eval(sprintf('%sclass %s { public function create(array $data = []) {} }', $nsLine, $shortName));

        return class_exists($class, false);
    }
}
