<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */

declare(strict_types=1);

namespace MageObsidian\Monorepo\Test;

use MageObsidian\Monorepo\FrameworkRefResolver;
use PHPUnit\Framework\TestCase;

final class FrameworkRefResolverTest extends TestCase
{
    public function testExplicitRefAlwaysWins(): void
    {
        self::assertSame(
            '4.2.0',
            FrameworkRefResolver::resolve('4.2.0', 'feat/x', '^4.3', ['master', 'feat/x', '4.3'], ['4.3.0']),
        );
    }

    public function testMatchingFeatureOrMaintenanceBranchIsSelected(): void
    {
        self::assertSame(
            'feat/typed-island-payloads',
            FrameworkRefResolver::resolve('', 'feat/typed-island-payloads', '^4.3', ['master', 'feat/typed-island-payloads'], ['4.3.0']),
        );
    }

    public function testReleaseLineBranchWinsOverTagOnMaster(): void
    {
        self::assertSame(
            '4.3',
            FrameworkRefResolver::resolve('', 'master', '^4.3', ['master', '4.3'], ['4.3.0', '4.3.1']),
        );
    }

    public function testHighestMatchingLineTagIsSelectedWhenNoLineBranchExists(): void
    {
        self::assertSame(
            '4.3.2',
            FrameworkRefResolver::resolve('', 'master', '^4.3', ['master'], ['4.2.0', '4.3.0', '4.3.2', '4.3.1', '4.4.0']),
        );
    }

    public function testFallsBackToMasterWhenNoMatchingBranchOrTagExists(): void
    {
        self::assertSame(
            'master',
            FrameworkRefResolver::resolve('', 'feat/unmatched', '^4.4', ['master'], ['4.3.0']),
        );
    }

    public function testParsesGitLsRemoteOutput(): void
    {
        $output = implode("\n", [
            "aaa\trefs/heads/master",
            "bbb\trefs/heads/4.3",
            "ccc\trefs/tags/4.3.0",
            "ddd\trefs/tags/4.3.0^{}",
            "eee\trefs/tags/4.3.1",
        ]);

        self::assertSame(
            ['heads' => ['master', '4.3'], 'tags' => ['4.3.0', '4.3.1']],
            FrameworkRefResolver::parseLsRemote($output),
        );
    }

    public function testReadsConstraintFromStorefrontManifest(): void
    {
        $root = dirname(__DIR__, 2);

        self::assertMatchesRegularExpression('/^\^\d+\.\d+$/', FrameworkRefResolver::readConstraint($root));
    }

    public function testRelease45RefNameResolvesFrameworkRelease45Branch(): void
    {
        self::assertSame(
            'release/4.5',
            FrameworkRefResolver::resolve('', 'release/4.5', '^4.4', ['master', 'release/4.5'], ['4.4.0']),
        );
    }

    public function testPullRequestTargetingRelease45BaseRefResolvesFrameworkRelease45Branch(): void
    {
        self::assertSame(
            'release/4.5',
            FrameworkRefResolver::resolve('', 'feat/wave0-slice', '^4.4', ['master'], ['4.4.0'], 'release/4.5'),
        );
    }

    public function testStorefront45ConstraintNeverResolvesA44FrameworkTag(): void
    {
        self::assertSame(
            '4.5.0',
            FrameworkRefResolver::resolve('', 'hotfix/4.5.1', '^4.5', ['master'], ['4.4.2', '4.5.0']),
        );
    }

    public function testStorefront45ConstraintResolvesTheFrameworkReleaseBranchWhenPublished(): void
    {
        self::assertSame(
            'release/4.5',
            FrameworkRefResolver::resolve('', 'master', '^4.5', ['master', 'release/4.5'], ['4.4.2', '4.5.0']),
        );
    }

    public function testEveryPackageRequiresTheFrameworkFrom46(): void
    {
        $root = dirname(__DIR__, 2);
        $frameworkPackages = [
            'mage-obsidian/module-modern-frontend',
            'mage-obsidian/module-modern-frontend-twig',
            'mage-obsidian/module-modern-frontend-cli',
            'mage-obsidian/component-modern-frontend',
        ];

        foreach (glob($root . '/packages/*/composer.json') ?: [] as $manifest) {
            $data = json_decode((string) file_get_contents($manifest), true, 512, JSON_THROW_ON_ERROR);
            foreach (['require', 'require-dev'] as $section) {
                foreach ($frameworkPackages as $package) {
                    if (isset($data[$section][$package])) {
                        self::assertSame('^4.6', $data[$section][$package], $manifest . ' ' . $package);
                    }
                }
            }
        }
    }
}
