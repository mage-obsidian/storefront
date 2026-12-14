<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */

declare(strict_types=1);

namespace MageObsidian\Monorepo\Test;

use MageObsidian\Monorepo\AuditExceptions;
use PHPUnit\Framework\TestCase;

final class AuditExceptionsTest extends TestCase
{
    private string $sandbox;

    protected function setUp(): void
    {
        $this->sandbox = dirname(__DIR__, 2) . '/.claude-tmp/audit-exceptions-' . bin2hex(random_bytes(4));
        mkdir($this->sandbox, 0777, true);
    }

    protected function tearDown(): void
    {
        exec('rm -rf ' . escapeshellarg($this->sandbox));
    }

    public function testRepositoryDefaultExceptionsFileIsValid(): void
    {
        $path = dirname(__DIR__, 2) . '/.github/audit-exceptions.json';

        self::assertSame([], AuditExceptions::validateFile($path, '2026-12-14'));
    }

    public function testActiveEntriesWithReasonAndFutureExpiryPass(): void
    {
        $data = [
            'composer' => [
                [
                    'id' => 'GHSA-xxxx-yyyy-zzzz',
                    'package' => 'vendor/pkg',
                    'reason' => 'Dev-only XML parser not reachable in storefront runtime',
                    'expiresAt' => '2026-12-15',
                ],
            ],
            'pnpm' => [
                [
                    'id' => '1099001',
                    'reason' => 'Awaiting upstream patch release',
                    'expiresAt' => '2027-01-10',
                ],
            ],
        ];

        self::assertSame([], AuditExceptions::validate($data, '2026-12-14'));
    }

    public function testMissingReasonAndExpiresAtOnOrBeforeTodayUtcFail(): void
    {
        $data = [
            'composer' => [
                [
                    'id' => 'PKSA-1111-2222-3333',
                    'reason' => '   ',
                    'expiresAt' => '2026-12-20',
                ],
                [
                    'id' => 'PKSA-4444-5555-6666',
                    'reason' => 'Expired today',
                    'expiresAt' => '2026-12-14',
                ],
            ],
            'pnpm' => [
                [
                    'id' => '1099002',
                    'reason' => 'Expired yesterday',
                    'expiresAt' => '2026-12-13',
                ],
            ],
        ];

        self::assertSame(
            [
                'composer[0] is missing reason',
                'composer[1] expiresAt 2026-12-14 is expired (must be after 2026-12-14 UTC)',
                'pnpm[0] expiresAt 2026-12-13 is expired (must be after 2026-12-14 UTC)',
            ],
            AuditExceptions::validate($data, '2026-12-14'),
        );
    }

    public function testComposerAndPnpmAdvisoriesAreFilteredByActiveExceptions(): void
    {
        $exceptions = [
            'composer' => [
                [
                    'id' => 'GHSA-5jff-8h8q-r5qx',
                    'package' => 'symfony/config',
                    'reason' => 'Build-time monorepo tool only',
                    'expiresAt' => '2027-01-01',
                ],
            ],
            'pnpm' => [
                [
                    'id' => 'GHSA-aaaa-bbbb-cccc',
                    'reason' => 'Test harness only',
                    'expiresAt' => '2027-01-01',
                ],
            ],
        ];

        $composerJson = (string) json_encode([
            'advisories' => [
                'symfony/config' => [
                    [
                        'advisoryId' => 'PKSA-9myg-zzdn-22rg',
                        'packageName' => 'symfony/config',
                        'title' => 'Excepted advisory',
                        'cve' => 'CVE-2026-123824',
                        'sources' => [['name' => 'GitHub', 'remoteId' => 'GHSA-5jff-8h8q-r5qx']],
                    ],
                ],
                'vendor/vulnerable' => [
                    [
                        'advisoryId' => 'PKSA-unexcepted',
                        'packageName' => 'vendor/vulnerable',
                        'title' => 'Unexcepted RCE',
                        'cve' => null,
                        'sources' => [],
                    ],
                ],
            ],
        ]);

        self::assertSame(
            ['composer advisory PKSA-unexcepted on vendor/vulnerable: Unexcepted RCE'],
            AuditExceptions::unexceptedComposerAdvisories($composerJson, $exceptions, '2026-12-14'),
        );

        $pnpmJson = (string) json_encode([
            'advisories' => [
                '1001' => [
                    'id' => 1001,
                    'module_name' => 'pkg-a',
                    'github_advisory_id' => 'GHSA-aaaa-bbbb-cccc',
                    'cves' => [],
                    'title' => 'Excepted pnpm issue',
                ],
                '1002' => [
                    'id' => 1002,
                    'module_name' => 'pkg-b',
                    'github_advisory_id' => 'GHSA-dddd-eeee-ffff',
                    'cves' => ['CVE-2026-9999'],
                    'title' => 'Unexcepted pnpm issue',
                ],
            ],
        ]);

        self::assertSame(
            ['pnpm advisory 1002 on pkg-b: Unexcepted pnpm issue'],
            AuditExceptions::unexceptedPnpmAdvisories($pnpmJson, $exceptions, '2026-12-14'),
        );
    }

    public function testZeroDependencyCliScriptRejectsExpiredEntry(): void
    {
        $script = dirname(__DIR__) . '/audit-exceptions-check.php';
        $file = $this->sandbox . '/exceptions.json';
        file_put_contents($file, json_encode([
            'composer' => [
                ['id' => 'GHSA-1111-2222-3333', 'reason' => 'stale', 'expiresAt' => '2026-12-14'],
            ],
            'pnpm' => [],
        ]));

        $output = [];
        $code = 0;
        exec(
            sprintf('AUDIT_EXCEPTIONS_TODAY_UTC=2026-12-14 php %s %s 2>&1', escapeshellarg($script), escapeshellarg($file)),
            $output,
            $code,
        );

        self::assertSame(1, $code);
        self::assertStringContainsString('expiresAt 2026-12-14 is expired', implode("\n", $output));
    }
}
