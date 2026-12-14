<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */

declare(strict_types=1);

namespace MageObsidian\Monorepo;

use FilesystemIterator;
use PharData;
use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;
use SplFileInfo;
use Throwable;
use ZipArchive;

final class ReleaseGuard
{
    public const array REQUIRED_THEME_BASE_ARCHIVE_FILES = [
        'LICENSE',
        'NOTICE',
        'licenses/OSL-3.0.txt',
        'licenses/AFL-3.0.txt',
    ];

    public static function violations(string $root, string $version, ?string $scratchParent = null): array
    {
        if (preg_match('/^(\d+)\.(\d+)\.\d+$/', $version, $parts) !== 1) {
            return [sprintf('"%s" is not a X.Y.Z version', $version)];
        }

        $constraint = sprintf('^%s.%s', $parts[1], $parts[2]);
        $alias = sprintf('%s.x-dev', $parts[1]);
        $manifests = self::manifests($root, 'composer.json');
        $internal = array_column($manifests, 'name');
        $violations = [];

        foreach ($manifests as $directory => $manifest) {
            foreach (['require', 'require-dev'] as $section) {
                foreach ($manifest[$section] ?? [] as $dependency => $required) {
                    if (in_array($dependency, $internal, true) && $required !== $constraint) {
                        $violations[] = sprintf('%s requires %s %s, expected %s', $directory, $dependency, $required, $constraint);
                    }
                }
            }
            $branchAlias = $manifest['extra']['branch-alias']['dev-master'] ?? 'nothing';
            if ($branchAlias !== $alias) {
                $violations[] = sprintf('%s aliases dev-master to %s, expected %s', $directory, $branchAlias, $alias);
            }
        }

        foreach (self::manifests($root, 'package.json') as $directory => $package) {
            if (($package['private'] ?? false) === true) {
                continue;
            }
            if (($package['version'] ?? 'none') !== $version) {
                $violations[] = sprintf('%s is at version %s, expected %s', $directory, $package['version'] ?? 'none', $version);
            }
        }

        if (is_file($root . '/packages/theme-base/composer.json')) {
            array_push($violations, ...self::themeBaseArchiveViolations($root, $scratchParent));
        }

        return $violations;
    }

    public static function themeBaseArchiveViolations(string $root, ?string $scratchParent = null): array
    {
        $themeDir = $root . '/packages/theme-base';
        if (!is_file($themeDir . '/composer.json')) {
            return ['packages/theme-base/composer.json is missing'];
        }

        $baseScratch = $scratchParent ?? ($root . '/.claude-tmp');
        $normalizedScratch = rtrim($baseScratch, '/');
        if ($normalizedScratch === '' || $normalizedScratch === '/tmp' || str_starts_with($normalizedScratch, '/tmp/')) {
            return ['scratch directory for release-guard archive must not be under /tmp'];
        }

        $archiveDir = $normalizedScratch . '/release-guard-archive-' . bin2hex(random_bytes(6));
        if (!is_dir($archiveDir) && !mkdir($archiveDir, 0777, true) && !is_dir($archiveDir)) {
            return [sprintf('unable to create archive scratch directory %s', $archiveDir)];
        }

        try {
            $command = sprintf(
                'TMPDIR=%s composer archive --working-dir=%s --format=zip --dir=%s --file=theme-base --no-interaction 2>&1',
                escapeshellarg($archiveDir),
                escapeshellarg($themeDir),
                escapeshellarg($archiveDir),
            );
            $output = [];
            $exitCode = 0;
            exec($command, $output, $exitCode);

            $zipPath = $archiveDir . '/theme-base.zip';
            if ($exitCode !== 0 || !is_file($zipPath)) {
                return [sprintf('theme-base composer archive failed: %s', trim(implode("\n", $output)))];
            }

            return self::verifyArchiveEntries($zipPath);
        } finally {
            self::removeDirectory($archiveDir);
        }
    }

    private static function verifyArchiveEntries(string $zipPath): array
    {
        $violations = [];

        if (extension_loaded('zip')) {
            $zip = new ZipArchive();
            if ($zip->open($zipPath) !== true) {
                return ['theme-base distributable archive could not be opened'];
            }
            try {
                foreach (self::REQUIRED_THEME_BASE_ARCHIVE_FILES as $entry) {
                    if ($zip->locateName($entry) === false) {
                        $violations[] = sprintf('theme-base distributable archive is missing %s', $entry);
                    }
                }
            } finally {
                $zip->close();
            }

            return $violations;
        }

        try {
            new PharData($zipPath);
        } catch (Throwable) {
            return ['theme-base distributable archive could not be opened'];
        }

        $realZip = realpath($zipPath);
        if ($realZip === false) {
            return ['theme-base distributable archive could not be opened'];
        }

        foreach (self::REQUIRED_THEME_BASE_ARCHIVE_FILES as $entry) {
            if (!is_file('phar://' . $realZip . '/' . $entry)) {
                $violations[] = sprintf('theme-base distributable archive is missing %s', $entry);
            }
        }

        return $violations;
    }

    private static function removeDirectory(string $directory): void
    {
        if (!is_dir($directory)) {
            return;
        }

        $iterator = new RecursiveIteratorIterator(
            new RecursiveDirectoryIterator($directory, FilesystemIterator::SKIP_DOTS),
            RecursiveIteratorIterator::CHILD_FIRST,
        );

        foreach ($iterator as $item) {
            if (!$item instanceof SplFileInfo) {
                continue;
            }
            if ($item->isDir() && !$item->isLink()) {
                rmdir($item->getPathname());
            } else {
                unlink($item->getPathname());
            }
        }

        rmdir($directory);
    }

    private static function manifests(string $root, string $file): array
    {
        $manifests = [];
        foreach (glob(sprintf('%s/packages/*/%s', $root, $file)) ?: [] as $path) {
            $manifests[basename(dirname($path))] = json_decode((string) file_get_contents($path), true, 512, JSON_THROW_ON_ERROR);
        }
        ksort($manifests);

        return $manifests;
    }
}
