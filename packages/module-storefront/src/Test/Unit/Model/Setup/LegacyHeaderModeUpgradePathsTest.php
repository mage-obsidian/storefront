<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Test\Unit\Model\Setup;

use MageObsidian\Storefront\Model\Setup\LegacyHeaderModeRestorer;
use MageObsidian\Storefront\Model\Setup\LegacyStoreDetector;
use MageObsidian\Storefront\Setup\Patch\Data\PreserveLegacyHeaderMode;
use MageObsidian\Storefront\ViewModel\HeaderMode;
use PHPUnit\Framework\TestCase;

class LegacyHeaderModeUpgradePathsTest extends TestCase
{
    private function store45(): InMemoryStoredState
    {
        return (new InMemoryStoredState())
            ->withTheme(1, null, 'Magento/blank')
            ->withTheme(2, null, 'MageObsidian/theme-base')
            ->withConfig('design/theme/theme_id', '2', InMemoryStoredState::BEFORE_4_6);
    }

    private function storeWithoutRows(): InMemoryStoredState
    {
        return (new InMemoryStoredState())
            ->withTheme(1, null, 'Magento/blank')
            ->withTheme(2, null, 'MageObsidian/theme-base');
    }

    private function patch(InMemoryStoredState $state): PreserveLegacyHeaderMode
    {
        return new PreserveLegacyHeaderMode(new LegacyHeaderModeRestorer($state, new LegacyStoreDetector($state)));
    }

    public function testAFreshInstallationKeepsTheNativeDefault(): void
    {
        $state = $this->storeWithoutRows();

        $this->patch($state)->apply();

        $this->assertNull($state->valueOf(HeaderMode::CONFIG_PATH));
        $this->assertSame(0, $state->writes());
    }

    public function testUpgradingFrom45PinsTheIslandsHeader(): void
    {
        $state = $this->store45();

        $this->patch($state)->apply();

        $this->assertSame('islands', $state->valueOf(HeaderMode::CONFIG_PATH));
        $this->assertSame(1, $state->writes());
    }

    public function testAnExplicitNativeValueIsNeverOverwritten(): void
    {
        $state = $this->store45()->withConfig(HeaderMode::CONFIG_PATH, 'native', InMemoryStoredState::AFTER_4_6);

        $this->patch($state)->apply();

        $this->assertSame('native', $state->valueOf(HeaderMode::CONFIG_PATH));
        $this->assertSame(0, $state->writes());
    }

    public function testAnExplicitIslandsValueIsNeverRewritten(): void
    {
        $state = $this->store45()->withConfig(HeaderMode::CONFIG_PATH, 'islands', InMemoryStoredState::BEFORE_4_6);

        $this->patch($state)->apply();

        $this->assertSame('islands', $state->valueOf(HeaderMode::CONFIG_PATH));
        $this->assertSame(0, $state->writes());
    }

    public function testAStoreWithoutSavedRowsCannotBeToldApartFromANewOne(): void
    {
        $state = $this->storeWithoutRows();

        $this->patch($state)->apply();

        $this->assertNull($state->valueOf(HeaderMode::CONFIG_PATH));
    }

    public function testAThemeAssignedAfterTheCutoverIsNotFlipped(): void
    {
        $state = $this->storeWithoutRows()->withConfig('design/theme/theme_id', '2', InMemoryStoredState::AFTER_4_6);

        $this->patch($state)->apply();

        $this->assertNull($state->valueOf(HeaderMode::CONFIG_PATH));
    }

    public function testRunningThePatchTwiceWritesOnce(): void
    {
        $state = $this->store45();
        $patch = $this->patch($state);

        $patch->apply();
        $patch->apply();

        $this->assertSame(1, $state->writes());
    }

    public function testThePatchDeclaresNeitherDependenciesNorAliases(): void
    {
        $this->assertSame([], PreserveLegacyHeaderMode::getDependencies());
        $this->assertSame([], $this->patch($this->storeWithoutRows())->getAliases());
    }

    public function testTheShippedDefaultIsNative(): void
    {
        $xml = new \SimpleXMLElement((string)file_get_contents(__DIR__ . '/../../../../etc/config.xml'));

        $this->assertSame('native', (string)$xml->default->mage_obsidian->storefront->header_mode);
    }
}
