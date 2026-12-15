<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */

declare(strict_types=1);

namespace MageObsidian\Monorepo;

use DOMDocument;
use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;

final class ChildHtmlGate
{
    private const string CALL_PATTERN = '/\bchild_html\(\s*([\'"])((?:(?!\1).)*)\1\s*[,)]/s';

    private const array SKIP_DIRECTORIES = ['node_modules', 'vendor', 'Test', '__tests__'];

    public static function violations(
        string $root,
        array $extraTemplateRoots = [],
        array $extraLayoutRoots = [],
        array $allowedAliases = [],
    ): array {
        $declared = self::declaredAliases(array_merge(
            self::filesIn(self::defaultLayoutRoots($root), 'xml'),
            self::filesIn($extraLayoutRoots, 'xml'),
        ));
        $allowed = array_fill_keys($allowedAliases, true);

        $violations = [];
        $templates = self::filesIn(
            array_merge(self::defaultTemplateRoots($root), $extraTemplateRoots),
            'twig',
        );
        foreach ($templates as $template) {
            foreach (self::calls((string) file_get_contents($template)) as ['alias' => $alias, 'line' => $line]) {
                if (isset($declared[$alias]) || isset($allowed[$alias])) {
                    continue;
                }
                $violations[] = sprintf(
                    '%s:%d child_html(\'%s\') has no layout block or container with that name or alias',
                    self::relative($root, $template),
                    $line,
                    $alias,
                );
            }
        }

        sort($violations);

        return $violations;
    }

    public static function calls(string $twig): array
    {
        $source = (string) preg_replace_callback(
            '/\{#.*?#\}/s',
            static fn (array $comment): string => (string) preg_replace('/[^\n]/', ' ', $comment[0]),
            $twig,
        );
        if (preg_match_all(self::CALL_PATTERN, $source, $matches, PREG_OFFSET_CAPTURE) === 0) {
            return [];
        }

        $calls = [];
        foreach ($matches[2] as [$alias, $offset]) {
            $calls[] = ['alias' => $alias, 'line' => substr_count($source, "\n", 0, $offset) + 1];
        }

        return $calls;
    }

    public static function declaredAliases(array $layoutFiles): array
    {
        $declared = [];
        foreach ($layoutFiles as $file) {
            $document = new DOMDocument();
            if (!@$document->load($file)) {
                continue;
            }
            foreach (['block', 'container'] as $tag) {
                foreach ($document->getElementsByTagName($tag) as $element) {
                    foreach (['name', 'as'] as $attribute) {
                        $value = $element->getAttribute($attribute);
                        if ($value !== '') {
                            $declared[$value] = true;
                        }
                    }
                }
            }
        }

        return $declared;
    }

    private static function defaultLayoutRoots(string $root): array
    {
        return array_merge(
            glob($root . '/packages/*/src/view/*/layout') ?: [],
            glob($root . '/packages/*/src/view/*/page_layout') ?: [],
            glob($root . '/packages/theme-base/*/layout') ?: [],
            glob($root . '/packages/theme-base/*/page_layout') ?: [],
        );
    }

    private static function defaultTemplateRoots(string $root): array
    {
        return array_merge(
            glob($root . '/packages/*/src/view/*/templates') ?: [],
            glob($root . '/packages/theme-base/*/templates') ?: [],
        );
    }

    private static function filesIn(array $roots, string $extension): array
    {
        $files = [];
        foreach ($roots as $directory) {
            if (!is_dir($directory)) {
                continue;
            }
            $iterator = new RecursiveIteratorIterator(new RecursiveDirectoryIterator(
                $directory,
                RecursiveDirectoryIterator::SKIP_DOTS,
            ));
            foreach ($iterator as $file) {
                $path = $file->getPathname();
                if ($file->getExtension() === $extension && !self::skipped($path)) {
                    $files[] = $path;
                }
            }
        }
        sort($files);

        return array_values(array_unique($files));
    }

    private static function skipped(string $path): bool
    {
        return array_intersect(explode('/', $path), self::SKIP_DIRECTORIES) !== [];
    }

    private static function relative(string $root, string $path): string
    {
        return str_starts_with($path, $root . '/') ? substr($path, strlen($root) + 1) : $path;
    }
}
