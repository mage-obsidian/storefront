<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */

declare(strict_types=1);

namespace MageObsidian\Monorepo;

use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;
use SimpleXMLElement;
use SplFileInfo;

final class PackageDependencies
{
    private const array EXTERNAL_MODULES = [
        'ModernFrontend' => ['MageObsidian_ModernFrontend', 'mage-obsidian/module-modern-frontend'],
        'ModernFrontendTwig' => ['MageObsidian_ModernFrontendTwig', 'mage-obsidian/module-modern-frontend-twig'],
        'ModernFrontendCli' => ['MageObsidian_ModernFrontendCli', 'mage-obsidian/module-modern-frontend-cli'],
    ];

    private const array SKIP_DIRECTORIES = [
        'node_modules',
        'vendor',
        'Test',
        '__tests__',
    ];

    private const array SCANNED_EXTENSIONS = [
        'php',
        'xml',
        'phtml',
        'js',
        'ts',
        'vue',
        'css',
    ];

    public static function violations(string $root): array
    {
        $packages = self::discoverPackages($root);
        [$namespaceToModule, $moduleToPackage] = self::buildIndex($packages);
        $violations = [];
        $graph = [];

        foreach ($packages as $dir => $meta) {
            $selfModule = $meta['module'];
            $required = array_keys($meta['composer']['require'] ?? []);
            $sequence = $meta['sequence'];
            $sequenceMo = array_values(array_filter(
                $sequence,
                static fn (string $m): bool => str_starts_with($m, 'MageObsidian_'),
            ));

            if ($selfModule !== null) {
                $graph[$selfModule] = $sequenceMo;
            }

            [$usedModules, $usesTwig] = self::scanPackage($meta['path'], $selfModule, $namespaceToModule);
            if ($usesTwig) {
                $usedModules['MageObsidian_ModernFrontendTwig'] = true;
            }

            $expectedPackages = [];
            foreach ($sequenceMo as $sequencedModule) {
                if (isset($moduleToPackage[$sequencedModule])) {
                    $expectedPackages[$moduleToPackage[$sequencedModule]] = sprintf('sequenced %s', $sequencedModule);
                }
            }
            foreach (array_keys($usedModules) as $usedModule) {
                if (isset($moduleToPackage[$usedModule]) && !isset($expectedPackages[$moduleToPackage[$usedModule]])) {
                    $expectedPackages[$moduleToPackage[$usedModule]] = sprintf('used %s', $usedModule);
                }
            }

            ksort($expectedPackages);
            foreach ($expectedPackages as $packageName => $reason) {
                if (!in_array($packageName, $required, true)) {
                    $violations[] = sprintf(
                        '%s/composer.json is missing require "%s" (%s)',
                        $dir,
                        $packageName,
                        $reason,
                    );
                }
            }

            if ($selfModule !== null) {
                $expectedSequence = array_keys($usedModules);
                sort($expectedSequence);
                foreach ($expectedSequence as $usedModule) {
                    if (!in_array($usedModule, $sequenceMo, true)) {
                        $violations[] = sprintf(
                            '%s/src/etc/module.xml is missing sequence "%s"',
                            $dir,
                            $usedModule,
                        );
                    }
                }
            }
        }

        foreach (self::findCycles($graph) as $cycle) {
            $violations[] = sprintf('Circular module sequence detected: %s', implode(' -> ', $cycle));
        }

        return $violations;
    }

    private static function discoverPackages(string $root): array
    {
        $packages = [];
        foreach (glob(sprintf('%s/packages/*/composer.json', $root)) ?: [] as $manifestPath) {
            $packagePath = dirname($manifestPath);
            $dir = basename($packagePath);
            $composer = json_decode((string) file_get_contents($manifestPath), true, 512, JSON_THROW_ON_ERROR);
            $moduleXmlPath = $packagePath . '/src/etc/module.xml';
            $moduleName = null;
            $sequence = [];

            if (is_file($moduleXmlPath)) {
                $xml = new SimpleXMLElement((string) file_get_contents($moduleXmlPath));
                $moduleName = (string) ($xml->module['name'] ?? '');
                if ($moduleName === '') {
                    $moduleName = null;
                }
                if (isset($xml->module->sequence->module)) {
                    foreach ($xml->module->sequence->module as $dep) {
                        $depName = (string) ($dep['name'] ?? '');
                        if ($depName !== '') {
                            $sequence[] = $depName;
                        }
                    }
                }
            }

            $packages[$dir] = [
                'path' => $packagePath,
                'composer' => $composer,
                'module' => $moduleName,
                'sequence' => $sequence,
            ];
        }

        ksort($packages);

        return $packages;
    }

    private static function buildIndex(array $packages): array
    {
        $namespaceToModule = [];
        $moduleToPackage = [];

        foreach (self::EXTERNAL_MODULES as $ns => [$mod, $pkg]) {
            $namespaceToModule[$ns] = $mod;
            $moduleToPackage[$mod] = $pkg;
        }

        foreach ($packages as $meta) {
            $moduleName = $meta['module'];
            if ($moduleName === null) {
                continue;
            }
            $packageName = (string) ($meta['composer']['name'] ?? '');
            if ($packageName !== '') {
                $moduleToPackage[$moduleName] = $packageName;
            }
            foreach (array_keys($meta['composer']['autoload']['psr-4'] ?? []) as $prefix) {
                $parts = array_values(array_filter(explode('\\', trim($prefix, '\\'))));
                if (count($parts) >= 2 && $parts[0] === 'MageObsidian') {
                    $namespaceToModule[$parts[1]] = $moduleName;
                }
            }
        }

        return [$namespaceToModule, $moduleToPackage];
    }

    private static function scanPackage(string $packagePath, ?string $selfModule, array $namespaceToModule): array
    {
        $usedModules = [];
        $usesTwig = false;

        $iterator = new RecursiveIteratorIterator(
            new RecursiveDirectoryIterator($packagePath, RecursiveDirectoryIterator::SKIP_DOTS),
        );

        foreach ($iterator as $file) {
            if (!$file instanceof SplFileInfo || !$file->isFile()) {
                continue;
            }
            $relative = substr($file->getPathname(), strlen($packagePath) + 1);
            if (self::isSkipped($relative)) {
                continue;
            }
            $ext = strtolower($file->getExtension());
            if ($ext === 'twig') {
                $usesTwig = true;
                continue;
            }
            if (!in_array($ext, self::SCANNED_EXTENSIONS, true) || $relative === 'src/etc/module.xml') {
                continue;
            }

            $content = (string) file_get_contents($file->getPathname());
            if (in_array($ext, ['php', 'xml', 'phtml'], true) && str_contains($content, '.twig')) {
                $usesTwig = true;
            }

            if (preg_match_all('/MageObsidian\\\\([A-Za-z0-9_]+)\\\\/', $content, $matches)) {
                foreach ($matches[1] as $ns) {
                    if (isset($namespaceToModule[$ns]) && $namespaceToModule[$ns] !== $selfModule) {
                        $usedModules[$namespaceToModule[$ns]] = true;
                    }
                }
            }

            if (preg_match_all('/(MageObsidian_[A-Za-z0-9_]+)::/', $content, $matches)) {
                foreach ($matches[1] as $moduleRef) {
                    if ($moduleRef !== $selfModule) {
                        $usedModules[$moduleRef] = true;
                    }
                }
            }
        }

        return [$usedModules, $usesTwig];
    }

    private static function isSkipped(string $relativePath): bool
    {
        $segments = explode(DIRECTORY_SEPARATOR, str_replace('/', DIRECTORY_SEPARATOR, $relativePath));
        foreach ($segments as $segment) {
            if (in_array($segment, self::SKIP_DIRECTORIES, true)) {
                return true;
            }
        }

        return false;
    }

    private static function findCycles(array $graph): array
    {
        $state = [];
        $cycles = [];

        $visit = static function (string $node, array $stack) use (&$visit, &$state, &$cycles, $graph): void {
            $state[$node] = 1;
            $stack[] = $node;

            foreach ($graph[$node] ?? [] as $dep) {
                if (!isset($graph[$dep])) {
                    continue;
                }
                if (($state[$dep] ?? 0) === 1) {
                    $start = array_search($dep, $stack, true);
                    $cycles[] = array_merge(array_slice($stack, $start === false ? 0 : $start), [$dep]);
                } elseif (($state[$dep] ?? 0) === 0) {
                    $visit($dep, $stack);
                }
            }

            $state[$node] = 2;
        };

        foreach (array_keys($graph) as $node) {
            if (($state[$node] ?? 0) === 0) {
                $visit($node, []);
            }
        }

        return $cycles;
    }
}
