#!/usr/bin/env php
<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */

declare(strict_types=1);

use MageObsidian\Monorepo\AuditExceptions;

require __DIR__ . '/src/AuditExceptions.php';

$args = array_slice($argv, 1);
$mode = 'validate';

if (($args[0] ?? '') === '--filter-composer') {
    $mode = 'composer';
    array_shift($args);
} elseif (($args[0] ?? '') === '--filter-pnpm') {
    $mode = 'pnpm';
    array_shift($args);
}

$exceptionsPath = $args[0] ?? dirname(__DIR__) . '/.github/audit-exceptions.json';
$todayOverride = getenv('AUDIT_EXCEPTIONS_TODAY_UTC');
$todayUtc = is_string($todayOverride) && trim($todayOverride) !== '' ? trim($todayOverride) : null;

$violations = AuditExceptions::validateFile($exceptionsPath, $todayUtc);
if ($violations !== []) {
    foreach ($violations as $violation) {
        fwrite(STDERR, $violation . "\n");
    }
    exit(1);
}

if ($mode === 'validate') {
    exit(0);
}

$inputSource = $args[1] ?? 'php://stdin';
$rawAuditJson = (string) file_get_contents($inputSource);

try {
    $exceptionsData = AuditExceptions::load($exceptionsPath);
    $unexcepted = $mode === 'composer'
        ? AuditExceptions::unexceptedComposerAdvisories($rawAuditJson, $exceptionsData, $todayUtc)
        : AuditExceptions::unexceptedPnpmAdvisories($rawAuditJson, $exceptionsData, $todayUtc);
} catch (Throwable $e) {
    fwrite(STDERR, $e->getMessage() . "\n");
    exit(1);
}

foreach ($unexcepted as $finding) {
    fwrite(STDERR, $finding . "\n");
}

exit($unexcepted === [] ? 0 : 1);
