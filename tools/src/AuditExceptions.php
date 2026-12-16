<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */

declare(strict_types=1);

namespace MageObsidian\Monorepo;

use DateTimeImmutable;
use DateTimeZone;
use Throwable;

final class AuditExceptions
{
    public static function todayUtc(): string
    {
        return (new DateTimeImmutable('now', new DateTimeZone('UTC')))->format('Y-m-d');
    }

    public static function load(string $path): array
    {
        if (!is_file($path)) {
            throw new \RuntimeException(sprintf('audit exceptions file not found: %s', $path));
        }

        $decoded = json_decode((string) file_get_contents($path), true, 512, JSON_THROW_ON_ERROR);
        if (!is_array($decoded) || ($decoded !== [] && array_is_list($decoded))) {
            throw new \RuntimeException(sprintf('audit exceptions file %s must decode to a JSON object', $path));
        }

        return $decoded;
    }

    public static function validateFile(string $path, ?string $todayUtc = null): array
    {
        try {
            $data = self::load($path);
        } catch (Throwable $e) {
            return [$e->getMessage()];
        }

        return self::validate($data, $todayUtc);
    }

    public static function validate(array $data, ?string $todayUtc = null): array
    {
        $today = $todayUtc ?? self::todayUtc();
        $violations = [];

        foreach (array_keys($data) as $key) {
            if (!in_array($key, ['composer', 'pnpm'], true)) {
                $violations[] = sprintf('unexpected top-level key "%s" in audit exceptions', (string) $key);
            }
        }

        foreach (['composer', 'pnpm'] as $ecosystem) {
            if (!array_key_exists($ecosystem, $data)) {
                $violations[] = sprintf('missing required "%s" array in audit exceptions', $ecosystem);
                continue;
            }
            if (!is_array($data[$ecosystem]) || !array_is_list($data[$ecosystem])) {
                $violations[] = sprintf('"%s" must be a JSON array', $ecosystem);
                continue;
            }

            foreach ($data[$ecosystem] as $index => $entry) {
                if (!is_array($entry) || array_is_list($entry)) {
                    $violations[] = sprintf('%s[%d] must be a JSON object', $ecosystem, $index);
                    continue;
                }

                if (self::entryIds($entry) === []) {
                    $violations[] = sprintf('%s[%d] is missing advisory id', $ecosystem, $index);
                }

                $reason = $entry['reason'] ?? null;
                if (!is_string($reason) || trim($reason) === '') {
                    $violations[] = sprintf('%s[%d] is missing reason', $ecosystem, $index);
                }

                $expiresAt = $entry['expiresAt'] ?? null;
                if (!is_string($expiresAt) || trim($expiresAt) === '') {
                    $violations[] = sprintf('%s[%d] is missing expiresAt', $ecosystem, $index);
                    continue;
                }

                $normalizedExpiry = self::normalizeUtcDate($expiresAt);
                if ($normalizedExpiry === null) {
                    $violations[] = sprintf('%s[%d] has invalid expiresAt "%s"', $ecosystem, $index, $expiresAt);
                    continue;
                }

                if ($normalizedExpiry <= $today) {
                    $violations[] = sprintf(
                        '%s[%d] expiresAt %s is expired (must be after %s UTC)',
                        $ecosystem,
                        $index,
                        $expiresAt,
                        $today,
                    );
                }
            }
        }

        return $violations;
    }

    public static function unexceptedComposerAdvisories(
        string $rawJson,
        array $exceptionsData,
        ?string $todayUtc = null,
    ): array {
        $today = $todayUtc ?? self::todayUtc();
        $decoded = self::decodeAuditOutput($rawJson, 'composer');
        $advisoriesByPackage = $decoded['advisories'] ?? null;
        if (!is_array($advisoriesByPackage)) {
            return ['composer audit output is missing advisories field'];
        }

        $active = self::activeExceptions($exceptionsData['composer'] ?? [], $today);
        $unexcepted = [];

        foreach ($advisoriesByPackage as $packageKey => $advisories) {
            if (!is_array($advisories)) {
                continue;
            }
            foreach ($advisories as $advisory) {
                if (!is_array($advisory)) {
                    continue;
                }
                $packageName = is_string($advisory['packageName'] ?? null) && $advisory['packageName'] !== ''
                    ? $advisory['packageName']
                    : (string) $packageKey;
                $candidateIds = [];
                foreach (['advisoryId', 'cve', 'id'] as $idField) {
                    if (isset($advisory[$idField]) && is_string($advisory[$idField]) && trim($advisory[$idField]) !== '') {
                        $candidateIds[] = trim($advisory[$idField]);
                    }
                }
                if (isset($advisory['sources']) && is_array($advisory['sources'])) {
                    foreach ($advisory['sources'] as $source) {
                        if (is_array($source) && isset($source['remoteId']) && is_string($source['remoteId']) && trim($source['remoteId']) !== '') {
                            $candidateIds[] = trim($source['remoteId']);
                        }
                    }
                }

                if (self::matchesAnyException($packageName, $candidateIds, $active)) {
                    continue;
                }

                $primaryId = $candidateIds[0] !== '' ? $candidateIds[0] : 'unknown';
                $title = is_string($advisory['title'] ?? null) && $advisory['title'] !== '' ? $advisory['title'] : 'advisory';
                $unexcepted[] = sprintf('composer advisory %s on %s: %s', $primaryId, $packageName, $title);
            }
        }

        return $unexcepted;
    }

    public static function unexceptedPnpmAdvisories(
        string $rawJson,
        array $exceptionsData,
        ?string $todayUtc = null,
    ): array {
        $today = $todayUtc ?? self::todayUtc();
        $decoded = self::decodeAuditOutput($rawJson, 'pnpm');
        $active = self::activeExceptions($exceptionsData['pnpm'] ?? [], $today);
        $unexcepted = [];

        if (isset($decoded['advisories']) && is_array($decoded['advisories'])) {
            foreach ($decoded['advisories'] as $key => $advisory) {
                if (!is_array($advisory)) {
                    continue;
                }
                $packageName = is_string($advisory['module_name'] ?? null) ? $advisory['module_name'] : '';
                $candidateIds = [];
                if (isset($advisory['id']) && (is_string($advisory['id']) || is_int($advisory['id']))) {
                    $candidateIds[] = trim((string) $advisory['id']);
                } else {
                    $candidateIds[] = trim((string) $key);
                }
                if (isset($advisory['github_advisory_id']) && is_string($advisory['github_advisory_id']) && trim($advisory['github_advisory_id']) !== '') {
                    $candidateIds[] = trim($advisory['github_advisory_id']);
                }
                if (isset($advisory['cves']) && is_array($advisory['cves'])) {
                    foreach ($advisory['cves'] as $cve) {
                        if (is_string($cve) && trim($cve) !== '') {
                            $candidateIds[] = trim($cve);
                        }
                    }
                }
                if (isset($advisory['url']) && is_string($advisory['url']) && preg_match('/(GHSA-[a-z0-9-]+)/i', $advisory['url'], $match) === 1) {
                    $candidateIds[] = $match[1];
                }

                if (self::matchesAnyException($packageName, $candidateIds, $active)) {
                    continue;
                }

                $primaryId = $candidateIds[0] !== '' ? $candidateIds[0] : 'unknown';
                $title = is_string($advisory['title'] ?? null) && $advisory['title'] !== '' ? $advisory['title'] : 'advisory';
                $unexcepted[] = sprintf('pnpm advisory %s on %s: %s', $primaryId, $packageName !== '' ? $packageName : 'unknown', $title);
            }

            return $unexcepted;
        }

        if (isset($decoded['vulnerabilities']) && is_array($decoded['vulnerabilities'])) {
            foreach ($decoded['vulnerabilities'] as $pkgKey => $vuln) {
                if (!is_array($vuln)) {
                    continue;
                }
                $packageName = is_string($vuln['name'] ?? null) && $vuln['name'] !== '' ? $vuln['name'] : (string) $pkgKey;
                $viaList = isset($vuln['via']) && is_array($vuln['via']) ? $vuln['via'] : [];
                foreach ($viaList as $via) {
                    if (!is_array($via)) {
                        continue;
                    }
                    $candidateIds = [];
                    if (isset($via['source']) && (is_string($via['source']) || is_int($via['source']))) {
                        $candidateIds[] = trim((string) $via['source']);
                    }
                    if (isset($via['url']) && is_string($via['url']) && preg_match('/(GHSA-[a-z0-9-]+)/i', $via['url'], $match) === 1) {
                        $candidateIds[] = $match[1];
                    }
                    if (self::matchesAnyException($packageName, $candidateIds, $active)) {
                        continue;
                    }
                    $primaryId = $candidateIds[0] !== '' ? $candidateIds[0] : 'unknown';
                    $title = is_string($via['title'] ?? null) && $via['title'] !== '' ? $via['title'] : 'advisory';
                    $unexcepted[] = sprintf('pnpm advisory %s on %s: %s', $primaryId, $packageName, $title);
                }
            }

            return $unexcepted;
        }

        return ['pnpm audit output is missing advisories field'];
    }

    private static function decodeAuditOutput(string $rawJson, string $tool): array
    {
        $trimmed = trim($rawJson);
        if ($trimmed === '') {
            throw new \RuntimeException(sprintf('%s audit produced empty output', $tool));
        }

        $decoded = json_decode($trimmed, true, 512, JSON_THROW_ON_ERROR);
        if (!is_array($decoded)) {
            throw new \RuntimeException(sprintf('%s audit output must decode to a JSON object', $tool));
        }

        return $decoded;
    }

    private static function activeExceptions(mixed $entries, string $todayUtc): array
    {
        if (!is_array($entries)) {
            return [];
        }

        $active = [];
        foreach ($entries as $entry) {
            if (!is_array($entry) || array_is_list($entry)) {
                continue;
            }
            $ids = self::entryIds($entry);
            $reason = $entry['reason'] ?? null;
            $expiresAt = $entry['expiresAt'] ?? null;
            if ($ids === [] || !is_string($reason) || trim($reason) === '' || !is_string($expiresAt)) {
                continue;
            }
            $normalizedExpiry = self::normalizeUtcDate($expiresAt);
            if ($normalizedExpiry === null || $normalizedExpiry <= $todayUtc) {
                continue;
            }
            $package = isset($entry['package']) && is_string($entry['package']) && trim($entry['package']) !== ''
                ? trim($entry['package'])
                : null;
            $active[] = ['ids' => $ids, 'package' => $package];
        }

        return $active;
    }

    private static function matchesAnyException(string $packageName, array $candidateIds, array $activeExceptions): bool
    {
        foreach ($activeExceptions as $exception) {
            if ($exception['package'] !== null && $exception['package'] !== $packageName) {
                continue;
            }
            foreach ($exception['ids'] as $exceptionId) {
                if (in_array($exceptionId, $candidateIds, true)) {
                    return true;
                }
            }
        }

        return false;
    }

    private static function entryIds(array $entry): array
    {
        $ids = [];
        foreach (['id', 'advisoryId', 'advisory', 'cve'] as $field) {
            if (isset($entry[$field]) && (is_string($entry[$field]) || is_int($entry[$field])) && trim((string) $entry[$field]) !== '') {
                $ids[] = trim((string) $entry[$field]);
            }
        }

        return array_values(array_unique($ids));
    }

    private static function normalizeUtcDate(string $value): ?string
    {
        $trimmed = trim($value);
        if (preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $trimmed, $parts) === 1) {
            if (!checkdate((int) $parts[2], (int) $parts[3], (int) $parts[1])) {
                return null;
            }

            return $trimmed;
        }

        if (preg_match('/^\d{4}-\d{2}-\d{2}T/', $trimmed) !== 1) {
            return null;
        }

        try {
            return (new DateTimeImmutable($trimmed))->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d');
        } catch (Throwable) {
            return null;
        }
    }
}
