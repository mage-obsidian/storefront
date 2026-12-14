<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */

declare(strict_types=1);

namespace MageObsidian\Monorepo\Test;

use MageObsidian\Monorepo\ReleaseLine;
use PHPUnit\Framework\TestCase;

final class ReleaseLineTest extends TestCase
{
    private string $sandbox;

    protected function setUp(): void
    {
        $this->sandbox = dirname(__DIR__, 2) . '/.claude-tmp/release-line-' . bin2hex(random_bytes(4));
        mkdir($this->sandbox . '/storefront', 0777, true);
        mkdir($this->sandbox . '/framework/release', 0777, true);
    }

    protected function tearDown(): void
    {
        exec('rm -rf ' . escapeshellarg($this->sandbox));
    }

    public function testAbsentManifestAllowsRelease(): void
    {
        self::assertSame([], ReleaseLine::violations($this->sandbox . '/storefront', '4.5.0', null, 'master'));
    }

    public function testIntegrationBranchCannotCutRelease(): void
    {
        self::assertSame(
            ['cannot release 4.5.0 from integration branch "release/4.5"; merge into "master" first'],
            ReleaseLine::violations($this->sandbox . '/storefront', '4.5.0', null, 'release/4.5'),
        );
    }

    public function testSiblingFrameworkManifestWithOpenChangesFails(): void
    {
        file_put_contents(
            $this->sandbox . '/framework/release/4.5.json',
            json_encode([
                'line' => '4.5',
                'baseBranch' => 'master',
                'integrationBranch' => 'release/4.5',
                'changes' => [
                    ['id' => 'release-train-4-5', 'wave' => 0, 'status' => 'merged', 'repos' => ['framework', 'storefront']],
                    ['id' => 'verification-harness-and-supply-chain', 'wave' => 0, 'status' => 'in_progress', 'repos' => ['storefront']],
                    ['id' => 'release-exit-gate-4-5', 'wave' => 4, 'status' => 'planned', 'repos' => ['storefront']],
                ],
            ]),
        );

        self::assertSame(
            ['release train 4.5 has 2 open change(s) blocking 4.5.0: verification-harness-and-supply-chain (in_progress), release-exit-gate-4-5 (planned)'],
            ReleaseLine::violations($this->sandbox . '/storefront', '4.5.0', null, 'master'),
        );
    }

    public function testExplicitFrameworkRootOverridesSibling(): void
    {
        $customFramework = $this->sandbox . '/custom-fw';
        mkdir($customFramework . '/release', 0777, true);
        file_put_contents(
            $customFramework . '/release/4.5.json',
            json_encode([
                'line' => '4.5',
                'baseBranch' => 'master',
                'integrationBranch' => 'release/4.5',
                'changes' => [
                    ['id' => 'release-train-4-5', 'wave' => 0, 'status' => 'merged', 'repos' => ['framework', 'storefront']],
                    ['id' => 'deferred-slice', 'wave' => 2, 'status' => 'dropped', 'reason' => 'Moved to 4.6', 'repos' => ['storefront']],
                ],
            ]),
        );
        file_put_contents(
            $this->sandbox . '/framework/release/4.5.json',
            json_encode([
                'line' => '4.5',
                'changes' => [
                    ['id' => 'stale-change', 'status' => 'in_progress'],
                ],
            ]),
        );

        self::assertSame([], ReleaseLine::violations($this->sandbox . '/storefront', '4.5.0', $customFramework, 'master'));
    }

    public function testBinReleaseChecksTrainStatusBeforeCandidateGate(): void
    {
        $repoRoot = dirname(__DIR__, 2);
        $releaseScript = (string) file_get_contents($repoRoot . '/bin/release');

        self::assertStringContainsString('--framework-root', $releaseScript);
        self::assertMatchesRegularExpression(
            '/bin\/release-line-check\s+"\$VERSION"\s+"\$FRAMEWORK_ROOT"\s+"\$CURRENT_BRANCH"\s+bin\/release-candidate-check\s+"\$VERSION"/',
            $releaseScript,
        );

        $origin = $this->sandbox . '/origin.git';
        $work = $this->sandbox . '/work';
        mkdir($origin, 0777, true);
        exec('git init --bare -q ' . escapeshellarg($origin) . ' 2>/dev/null');
        exec('git clone -q ' . escapeshellarg($origin) . ' ' . escapeshellarg($work) . ' 2>/dev/null');
        mkdir($work . '/bin', 0777, true);
        file_put_contents($work . '/.gitignore', "/vendor\n");
        copy($repoRoot . '/bin/release', $work . '/bin/release');
        copy($repoRoot . '/bin/release-line-check', $work . '/bin/release-line-check');
        copy($repoRoot . '/bin/release-candidate-check', $work . '/bin/release-candidate-check');
        chmod($work . '/bin/release', 0755);
        chmod($work . '/bin/release-line-check', 0755);
        chmod($work . '/bin/release-candidate-check', 0755);
        symlink($repoRoot . '/vendor', $work . '/vendor');

        exec(sprintf(
            'cd %s && git config core.hooksPath /dev/null && git config user.email test@example.com && git config user.name Test && git checkout -q -b master && git add .gitignore bin && git commit -q -m init && git push -q -u origin master 2>/dev/null',
            escapeshellarg($work),
        ));

        $fw = $this->sandbox . '/custom-fw';
        mkdir($fw . '/release', 0777, true);
        file_put_contents(
            $fw . '/release/4.5.json',
            json_encode([
                'line' => '4.5',
                'baseBranch' => 'master',
                'integrationBranch' => 'release/4.5',
                'changes' => [['id' => 'release-train-4-5', 'wave' => 0, 'status' => 'in_progress', 'repos' => ['storefront']]],
            ]),
        );

        $openOutput = [];
        $openExit = 0;
        exec(
            sprintf('cd %s && bin/release --framework-root %s 4.5.0 2>&1', escapeshellarg($work), escapeshellarg($fw)),
            $openOutput,
            $openExit,
        );

        self::assertSame(1, $openExit);
        self::assertStringContainsString('release train 4.5 has 1 open change(s) blocking 4.5.0', implode("\n", $openOutput));
        self::assertStringNotContainsString('missing candidate receipt', implode("\n", $openOutput));

        file_put_contents(
            $fw . '/release/4.5.json',
            json_encode([
                'line' => '4.5',
                'baseBranch' => 'master',
                'integrationBranch' => 'release/4.5',
                'changes' => [['id' => 'release-train-4-5', 'wave' => 0, 'status' => 'merged', 'repos' => ['storefront']]],
            ]),
        );

        $closedOutput = [];
        $closedExit = 0;
        $missingReceipt = $this->sandbox . '/missing-receipt.json';
        exec(
            sprintf(
                'cd %s && MAGE_OBSIDIAN_CANDIDATE_RECEIPT=%s bin/release --framework-root %s 4.5.0 2>&1',
                escapeshellarg($work),
                escapeshellarg($missingReceipt),
                escapeshellarg($fw),
            ),
            $closedOutput,
            $closedExit,
        );

        self::assertSame(1, $closedExit);
        self::assertStringContainsString('missing candidate receipt', implode("\n", $closedOutput));
    }
}
