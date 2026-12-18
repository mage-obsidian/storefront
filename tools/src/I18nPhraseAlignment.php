<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */

declare(strict_types=1);

namespace MageObsidian\Monorepo;

final class I18nPhraseAlignment
{
    private const array NATIVE_MAGENTO_PHRASES = [
        'Invalid Form Key. Please refresh the page.',
        'Order already closed, complete, cancelled or on hold',
        'Order cancellation is not enabled for requested store.',
        'Order with one or more items shipped cannot be cancelled',
    ];

    public static function defaultAlignmentMap(string $rootDir): array
    {
        $path = rtrim($rootDir, '/') . '/tools/data/i18n-native-alignments.json';
        $decoded = json_decode((string) file_get_contents($path), true, 512, JSON_THROW_ON_ERROR);

        return is_array($decoded) ? $decoded : [];
    }

    public static function inspect(
        string $rootDir,
        ?array $alignmentMap = null,
        ?string $vendorDictionaryGlob = null
    ): array {
        $root = rtrim($rootDir, '/');
        $map = $alignmentMap ?? self::defaultAlignmentMap($root);
        $nativeByNormalized = self::loadNativeNormalized($vendorDictionaryGlob);
        $violations = [];

        $dictionaries = [];
        foreach (self::dictionaryRoots($root) as $package => $dictionaryDir) {
            $enPath = $dictionaryDir . '/en_US.csv';
            $esPath = $dictionaryDir . '/es_ES.csv';
            if (!is_file($enPath)) {
                continue;
            }
            $enEntries = self::readCsv($enPath, $root, $violations);
            $esEntries = is_file($esPath)
                ? self::readCsv($esPath, $root, $violations)
                : [];
            $dictionaries[$package] = $enEntries;

            if (!is_file($esPath)) {
                $violations[] = sprintf('%s: missing es_ES.csv companion dictionary', self::rel($enPath, $root));
            } else {
                foreach (array_keys(array_diff_key($enEntries, $esEntries)) as $missingKey) {
                    $violations[] = sprintf('%s: missing translation for "%s"', self::rel($esPath, $root), $missingKey);
                }
                foreach (array_keys(array_filter($esEntries, static fn (string $value): bool => trim($value) === '')) as $emptyKey) {
                    $violations[] = sprintf('%s: empty translation for "%s"', self::rel($esPath, $root), $emptyKey);
                }
                foreach (array_keys(array_diff_key($esEntries, $enEntries)) as $extraKey) {
                    $violations[] = sprintf('%s: extra key "%s" absent from en_US.csv', self::rel($esPath, $root), $extraKey);
                }
            }

            foreach (array_keys($enEntries) as $phrase) {
                self::checkPhrase((string) $phrase, self::rel($enPath, $root), $map, $nativeByNormalized, $violations);
            }
        }

        foreach (self::sourceFiles($root) as $filePath) {
            $relative = self::rel($filePath, $root);
            $package = self::packageOf($filePath, $root);
            foreach (self::literalFallbacks($filePath) as [$line, $literal]) {
                $violations[] = sprintf(
                    '%s:%d: literal fallback "%s" must go through i18n.$t("...")',
                    $relative,
                    $line,
                    $literal
                );
            }
            foreach (self::extractSourcePhrases($filePath) as $phrase) {
                self::checkPhrase($phrase, $relative, $map, $nativeByNormalized, $violations);
                if (
                    !isset($dictionaries[$package][$phrase])
                    && !in_array($phrase, self::NATIVE_MAGENTO_PHRASES, true)
                ) {
                    $violations[] = sprintf(
                        '%s: phrase "%s" is missing from %s',
                        $relative,
                        $phrase,
                        self::rel(self::dictionaryDirectory($root, $package) . '/en_US.csv', $root)
                    );
                }
            }
        }

        return array_values(array_unique($violations));
    }

    public static function normalize(string $phrase): string
    {
        $normalized = str_replace(["\u{2026}", "\u{2019}", '&'], ['...', "'", 'and'], $phrase);
        $normalized = mb_strtolower(trim($normalized));
        $normalized = (string) preg_replace('/[^a-z0-9%]+/u', ' ', $normalized);

        return trim($normalized);
    }

    private static function dictionaryRoots(string $root): array
    {
        $roots = [];
        foreach (glob($root . '/packages/*', GLOB_ONLYDIR) ?: [] as $packageDir) {
            $roots[basename($packageDir)] = self::dictionaryDirectory($root, basename($packageDir));
        }

        return $roots;
    }

    private static function dictionaryDirectory(string $root, string $package): string
    {
        $packageDir = $root . '/packages/' . $package;

        return (is_dir($packageDir . '/src') ? $packageDir . '/src' : $packageDir) . '/i18n';
    }

    private static function packageOf(string $filePath, string $root): string
    {
        $relative = self::rel($filePath, $root);

        return explode('/', $relative)[1] ?? '';
    }

    private static function checkPhrase(
        string $phrase,
        string $relativePath,
        array $alignmentMap,
        array $nativeByNormalized,
        array &$violations
    ): void {
        if (isset($alignmentMap[$phrase])) {
            $violations[] = sprintf(
                '%s: near-native phrase "%s" must use canonical "%s"',
                $relativePath,
                $phrase,
                (string) $alignmentMap[$phrase]
            );
            return;
        }

        if ($nativeByNormalized === [] || preg_match('/^[a-z0-9_]+$/', $phrase) === 1) {
            return;
        }

        $norm = self::normalize($phrase);
        if ($norm === '' || !isset($nativeByNormalized[$norm]) || isset($nativeByNormalized[$norm][$phrase])) {
            return;
        }

        $candidates = array_keys($nativeByNormalized[$norm]);
        $violations[] = sprintf(
            '%s: near-native phrase "%s" drifts from Magento native "%s"',
            $relativePath,
            $phrase,
            (string) $candidates[0]
        );
    }

    private static function loadNativeNormalized(?string $vendorDictionaryGlob): array
    {
        if ($vendorDictionaryGlob === null || $vendorDictionaryGlob === '') {
            return [];
        }

        $native = [];
        foreach (glob($vendorDictionaryGlob) ?: [] as $csvPath) {
            $handle = fopen($csvPath, 'rb');
            if ($handle === false) {
                continue;
            }
            while (($row = fgetcsv($handle, 0, ',', '"', '')) !== false) {
                if (!isset($row[0]) || $row[0] === '') {
                    continue;
                }
                $key = $row[0];
                if (preg_match('/^[a-z0-9_]+$/', $key) === 1) {
                    continue;
                }
                $norm = self::normalize($key);
                if ($norm === '') {
                    continue;
                }
                $native[$norm][$key] = ($native[$norm][$key] ?? 0) + 1;
            }
            fclose($handle);
        }

        foreach ($native as $norm => $variants) {
            arsort($variants);
            $native[$norm] = $variants;
        }

        return $native;
    }

    private static function readCsv(string $csvPath, string $root, array &$violations): array
    {
        $entries = [];
        $keys = [];
        $handle = fopen($csvPath, 'rb');
        if ($handle === false) {
            $violations[] = sprintf('%s: unable to open CSV', self::rel($csvPath, $root));
            return [];
        }

        $line = 0;
        while (($row = fgetcsv($handle, 0, ',', '"', '')) !== false) {
            $line++;
            if ($row === [null]) {
                continue;
            }
            if (count($row) !== 2 || !isset($row[0], $row[1]) || $row[0] === '') {
                $violations[] = sprintf('%s:%d: malformed i18n CSV row', self::rel($csvPath, $root), $line);
                continue;
            }
            if (array_key_exists($row[0], $entries)) {
                $violations[] = sprintf('%s:%d: duplicate key "%s"', self::rel($csvPath, $root), $line, $row[0]);
            }
            $entries[$row[0]] = $row[1];
            $keys[] = $row[0];
        }
        fclose($handle);

        $sorted = $keys;
        sort($sorted, SORT_STRING);
        if ($keys !== $sorted) {
            $violations[] = sprintf('%s: keys are not sorted in SORT_STRING order', self::rel($csvPath, $root));
        }

        return $entries;
    }

    private static function sourceFiles(string $root): array
    {
        $packagesDir = $root . '/packages';
        if (!is_dir($packagesDir)) {
            return [];
        }

        $files = [];
        $iterator = new \RecursiveIteratorIterator(
            new \RecursiveDirectoryIterator($packagesDir, \FilesystemIterator::SKIP_DOTS)
        );

        foreach ($iterator as $file) {
            if (!$file instanceof \SplFileInfo || !$file->isFile()) {
                continue;
            }
            $path = $file->getPathname();
            if (
                str_contains($path, '/node_modules/')
                || str_contains($path, '/vendor/')
                || str_contains($path, '/Test/')
                || str_ends_with($path, '.test.ts')
                || str_ends_with($path, '.test.js')
            ) {
                continue;
            }
            if (in_array($file->getExtension(), ['php', 'phtml', 'twig', 'vue', 'ts', 'js', 'xml'], true)) {
                $files[] = $path;
            }
        }

        sort($files, SORT_STRING);

        return $files;
    }

    private static function literalFallbacks(string $filePath): array
    {
        if (!in_array(pathinfo($filePath, PATHINFO_EXTENSION), ['vue', 'ts', 'js'], true)) {
            return [];
        }

        $patterns = [
            '/(?<![\w$.])(?:t|label)\(\s*[\x27"][\w.]+[\x27"]\s*,\s*([\x27"`])((?:\\\\.|(?!\1).)*)\1/u',
            '/(?:\?\?|\|\|)\s*([\x27"])((?:\\\\.|(?!\1).)*)\1/u',
            '/\b\w*(?:[lL]abel|[bB]uttonText|[pP]laceholder|[hH]int|[cC]aption)\w*\s*:\s*([\x27"])((?:\\\\.|(?!\1).)*)\1/u',
        ];
        $found = [];
        foreach (explode("\n", (string) file_get_contents($filePath)) as $index => $line) {
            foreach ($patterns as $position => $pattern) {
                if (!preg_match_all($pattern, $line, $matches)) {
                    continue;
                }
                foreach ($matches[2] as $literal) {
                    if ($position === 0 || self::looksLikeProse($literal)) {
                        $found[] = [$index + 1, $literal];
                    }
                }
            }
        }

        return $found;
    }

    private static function looksLikeProse(string $literal): bool
    {
        return preg_match('/^[A-Z][a-z]/', $literal) === 1
            || preg_match('/^[a-z]+( [a-z%{(][^ ]*)+$/', $literal) === 1;
    }

    private static function extractSourcePhrases(string $filePath): array
    {
        $extension = pathinfo($filePath, PATHINFO_EXTENSION);
        $contents = (string) file_get_contents($filePath);
        $phrases = [];

        if (in_array($extension, ['php', 'phtml', 'twig', 'vue', 'ts', 'js'], true)) {
            if (
                preg_match_all(
                    '/(?<![a-zA-Z0-9_])(?:__|\$t|translate)\(\s*([\x27"])((?:\\\\.|(?!\1).)+)\1/u',
                    $contents,
                    $singleMatches
                )
            ) {
                foreach ($singleMatches[2] as $raw) {
                    $phrases[] = stripcslashes($raw);
                }
            }
        } elseif ($extension === 'xml') {
            if (preg_match_all('/translate="true"[^>]*>([^<]+)</u', $contents, $xmlMatches)) {
                foreach ($xmlMatches[1] as $raw) {
                    $phrases[] = html_entity_decode(trim($raw), ENT_QUOTES | ENT_XML1);
                }
            }
            if (str_contains($filePath, '/layout/') && preg_match_all('/<title>([^<]+)<\/title>/u', $contents, $titleMatches)) {
                foreach ($titleMatches[1] as $raw) {
                    $phrases[] = html_entity_decode(trim($raw), ENT_QUOTES | ENT_XML1);
                }
            }
        }

        return $phrases;
    }

    private static function rel(string $path, string $root): string
    {
        return str_starts_with($path, $root . '/') ? substr($path, strlen($root) + 1) : $path;
    }
}
