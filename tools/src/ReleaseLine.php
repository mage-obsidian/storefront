<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */

declare(strict_types=1);

namespace MageObsidian\Monorepo;

use Throwable;

final class ReleaseLine
{
    public const array CLOSED_STATUSES = ['merged', 'dropped', 'archived', 'done'];

    public static function lineFromVersion(string $version): ?string
    {
        if (preg_match('/^(\d+\.\d+)\.\d+$/', $version, $matches) !== 1) {
            return null;
        }

        return $matches[1];
    }

    public static function resolveManifestDir(string $storefrontRoot, ?string $frameworkRoot = null): string
    {
        $explicit = trim((string) ($frameworkRoot ?? ''));
        if ($explicit !== '') {
            $base = str_starts_with($explicit, '/') ? $explicit : $storefrontRoot . '/' . $explicit;
        } else {
            $env = getenv('MAGE_OBSIDIAN_FRAMEWORK_DIR');
            $envValue = is_string($env) ? trim($env) : '';
            $base = $envValue !== ''
                ? (str_starts_with($envValue, '/') ? $envValue : $storefrontRoot . '/' . $envValue)
                : dirname($storefrontRoot) . '/framework';
        }

        return rtrim($base, '/') . '/release';
    }

    public static function resolveManifestPath(
        string $storefrontRoot,
        string $version,
        ?string $frameworkRoot = null,
    ): ?string {
        $line = self::lineFromVersion($version);
        if ($line === null) {
            return null;
        }

        return self::resolveManifestDir($storefrontRoot, $frameworkRoot) . '/' . $line . '.json';
    }

    public static function branchViolation(string $version, string $branch, ?string $manifestDir = null): ?string
    {
        $line = self::lineFromVersion($version);
        if ($line === null) {
            return sprintf('"%s" is not a valid X.Y.Z version', $version);
        }

        $baseBranch = 'master';
        $integrationBranch = 'release/' . $line;

        if ($manifestDir !== null && $manifestDir !== '') {
            $manifestPath = rtrim($manifestDir, '/') . '/' . $line . '.json';
            if (is_file($manifestPath)) {
                try {
                    $decoded = json_decode((string) file_get_contents($manifestPath), true, 512, JSON_THROW_ON_ERROR);
                    if (is_array($decoded)) {
                        if (is_string($decoded['baseBranch'] ?? null) && trim($decoded['baseBranch']) !== '') {
                            $baseBranch = trim($decoded['baseBranch']);
                        }
                        if (is_string($decoded['integrationBranch'] ?? null) && trim($decoded['integrationBranch']) !== '') {
                            $integrationBranch = trim($decoded['integrationBranch']);
                        }
                    }
                } catch (Throwable) {
                }
            }
        }

        $current = trim($branch);
        if ($current === '') {
            return sprintf('cannot release %s from detached HEAD; checkout "%s"', $version, $baseBranch);
        }
        if ($current === $integrationBranch) {
            return sprintf('cannot release %s from integration branch "%s"; merge into "%s" first', $version, $current, $baseBranch);
        }
        if ($current !== $baseBranch) {
            return sprintf('cannot release %s from branch "%s"; releases must be cut from "%s"', $version, $current, $baseBranch);
        }

        return null;
    }

    public static function violations(
        string $storefrontRoot,
        string $version,
        ?string $frameworkRoot = null,
        ?string $currentBranch = null,
    ): array {
        $line = self::lineFromVersion($version);
        if ($line === null) {
            return [sprintf('"%s" is not a valid X.Y.Z version', $version)];
        }

        $manifestDir = self::resolveManifestDir($storefrontRoot, $frameworkRoot);
        $violations = [];

        if ($currentBranch !== null) {
            $branchError = self::branchViolation($version, $currentBranch, $manifestDir);
            if ($branchError !== null) {
                $violations[] = $branchError;
            }
        }

        $manifestPath = $manifestDir . '/' . $line . '.json';
        if (!is_file($manifestPath)) {
            return $violations;
        }

        try {
            $data = json_decode((string) file_get_contents($manifestPath), true, 512, JSON_THROW_ON_ERROR);
        } catch (Throwable $e) {
            $violations[] = sprintf('release line manifest %s is invalid JSON: %s', $manifestPath, $e->getMessage());

            return $violations;
        }

        if (!is_array($data) || $data === [] || array_is_list($data)) {
            $violations[] = sprintf('release line manifest %s must decode to a non-empty JSON object', $manifestPath);

            return $violations;
        }

        if (isset($data['line']) && (string) $data['line'] !== $line) {
            $violations[] = sprintf('release line manifest declares line "%s", expected "%s"', (string) $data['line'], $line);
        }

        $changes = $data['changes'] ?? null;
        if (!is_array($changes) || !array_is_list($changes)) {
            $violations[] = sprintf('release line manifest %s is missing a "changes" array', $manifestPath);

            return $violations;
        }

        $open = [];
        foreach ($changes as $index => $change) {
            if (!is_array($change) || array_is_list($change)) {
                $violations[] = sprintf('change at index %d in %s must be a JSON object', $index, $manifestPath);
                continue;
            }

            $id = isset($change['id']) && is_string($change['id']) && trim($change['id']) !== ''
                ? trim($change['id'])
                : sprintf('#%d', $index);
            $status = isset($change['status']) && is_string($change['status']) && trim($change['status']) !== ''
                ? trim($change['status'])
                : 'missing';

            if ($status === 'dropped' && (!is_string($change['reason'] ?? null) || trim($change['reason']) === '')) {
                $violations[] = sprintf('dropped change "%s" requires a non-empty "reason"', $id);
                continue;
            }

            if (!in_array($status, self::CLOSED_STATUSES, true)) {
                $open[] = sprintf('%s (%s)', $id, $status);
            }
        }

        if ($open !== []) {
            $violations[] = sprintf(
                'release train %s has %d open change(s) blocking %s: %s',
                $line,
                count($open),
                $version,
                implode(', ', $open),
            );
        }

        return $violations;
    }
}
