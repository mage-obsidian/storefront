<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\Test\Unit\Model\Setup;

use MageObsidian\Checkout\Model\Payment\Withdrawn;
use MageObsidian\Checkout\Model\Setup\LegacyStoreDetector;
use MageObsidian\Checkout\Model\Setup\LegacyWithdrawSettingRestorer;
use MageObsidian\Checkout\Setup\Patch\Data\PreserveLegacyWithdrawSetting;
use MageObsidian\Checkout\Setup\Patch\Data\RestoreLegacyWithdrawSetting;
use PHPUnit\Framework\TestCase;

class LegacyWithdrawSettingUpgradePathsTest extends TestCase
{
    private function store44(): InMemoryStoredState
    {
        return (new InMemoryStoredState())
            ->withTheme(1, null, 'Magento/blank')
            ->withTheme(2, null, 'MageObsidian/theme-base')
            ->withConfig('design/theme/theme_id', '2', InMemoryStoredState::BEFORE_4_5);
    }

    private function cleanStore(): InMemoryStoredState
    {
        return (new InMemoryStoredState())
            ->withTheme(1, null, 'Magento/blank')
            ->withTheme(2, null, 'MageObsidian/theme-base');
    }

    private function restorer(InMemoryStoredState $state): LegacyWithdrawSettingRestorer
    {
        return new LegacyWithdrawSettingRestorer($state, new LegacyStoreDetector($state));
    }

    private function runPatches(InMemoryStoredState $state, bool $firstAlreadyApplied): void
    {
        $restorer = $this->restorer($state);
        if (!$firstAlreadyApplied) {
            (new PreserveLegacyWithdrawSetting($restorer))->apply();
        }
        (new RestoreLegacyWithdrawSetting($restorer))->apply();
    }

    public function testUpgradingFrom44KeepsTheOldBehaviour(): void
    {
        $state = $this->store44();

        $this->runPatches($state, false);

        $this->assertSame('0', $state->valueOf(Withdrawn::ENABLED_PATH));
        $this->assertSame(1, $state->writes());
    }

    public function testUpgradingFrom450WhereTheFirstPatchWroteNothingKeepsTheOldBehaviour(): void
    {
        $state = $this->store44();

        $this->runPatches($state, true);

        $this->assertSame('0', $state->valueOf(Withdrawn::ENABLED_PATH));
    }

    public function testAFreshInstallationTakesTheNewDefault(): void
    {
        $state = $this->cleanStore();

        $this->runPatches($state, false);

        $this->assertNull($state->valueOf(Withdrawn::ENABLED_PATH));
        $this->assertSame(0, $state->writes());
    }

    public function testA450InstallationThatLaterAssignedTheThemeIsNotFlipped(): void
    {
        $state = $this->cleanStore()->withConfig('design/theme/theme_id', '2', InMemoryStoredState::AFTER_4_5);

        $this->runPatches($state, true);

        $this->assertNull($state->valueOf(Withdrawn::ENABLED_PATH));
        $this->assertSame(0, $state->writes());
    }

    public function testAnExplicitEnabledValueIsNeverOverwritten(): void
    {
        $state = $this->store44()->withConfig(Withdrawn::ENABLED_PATH, '1', InMemoryStoredState::AFTER_4_5);

        $this->runPatches($state, false);

        $this->assertSame('1', $state->valueOf(Withdrawn::ENABLED_PATH));
        $this->assertSame(0, $state->writes());
    }

    public function testAnExplicitDisabledValueIsNeverRewritten(): void
    {
        $state = $this->store44()->withConfig(Withdrawn::ENABLED_PATH, '0', InMemoryStoredState::AFTER_4_5);

        $this->runPatches($state, false);

        $this->assertSame('0', $state->valueOf(Withdrawn::ENABLED_PATH));
        $this->assertSame(0, $state->writes());
    }

    public function testRunningTheRestorerTwiceWritesOnce(): void
    {
        $state = $this->store44();
        $restorer = $this->restorer($state);

        $restorer->restore();
        $restorer->restore();

        $this->assertSame(1, $state->writes());
    }

    public function testTheSecondPatchRunsAfterTheFirst(): void
    {
        $this->assertSame([PreserveLegacyWithdrawSetting::class], RestoreLegacyWithdrawSetting::getDependencies());
        $this->assertSame([], PreserveLegacyWithdrawSetting::getDependencies());
    }

    public function testNeitherPatchDeclaresAliases(): void
    {
        $restorer = $this->restorer($this->cleanStore());

        $this->assertSame([], (new PreserveLegacyWithdrawSetting($restorer))->getAliases());
        $this->assertSame([], (new RestoreLegacyWithdrawSetting($restorer))->getAliases());
    }

    public function testTheShippedDefaultWithdrawsIncompletableMethods(): void
    {
        $xml = new \SimpleXMLElement((string)file_get_contents(__DIR__ . '/../../../../etc/config.xml'));

        $this->assertSame('1', (string)$xml->default->checkout->mage_obsidian->withdraw_incompletable_methods);
    }
}
