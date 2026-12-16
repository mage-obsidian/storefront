<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Test\Unit\Model\Setup;

use MageObsidian\Storefront\Model\Setup\LegacyStoreDetector;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class LegacyStoreDetectorTest extends TestCase
{
    private const string THEME_ASSIGNMENT = 'design/theme/theme_id';

    private function storeWithThemes(): InMemoryStoredState
    {
        return (new InMemoryStoredState())
            ->withTheme(1, null, 'Magento/blank')
            ->withTheme(2, 1, 'Magento/luma')
            ->withTheme(3, null, 'MageObsidian/theme-base')
            ->withTheme(4, 3, 'Agency/storefront')
            ->withTheme(5, 4, 'Agency/storefront-seasonal');
    }

    private function detect(InMemoryStoredState $state): bool
    {
        return (new LegacyStoreDetector($state))->isLegacyStore();
    }

    public function testAnEmptyConfigurationIsACleanInstallation(): void
    {
        $this->assertFalse($this->detect($this->storeWithThemes()));
    }

    public function testTheMageObsidianThemeAssignedBeforeThe46LineMarksALegacyStore(): void
    {
        $state = $this->storeWithThemes()->withConfig(self::THEME_ASSIGNMENT, '3', InMemoryStoredState::BEFORE_4_6);

        $this->assertTrue($this->detect($state));
    }

    #[DataProvider('descendantThemes')]
    public function testAThemeInheritingFromMageObsidianMarksALegacyStore(string $themeId): void
    {
        $state = $this->storeWithThemes()
            ->withConfig(self::THEME_ASSIGNMENT, $themeId, InMemoryStoredState::BEFORE_4_6);

        $this->assertTrue($this->detect($state));
    }

    public static function descendantThemes(): array
    {
        return ['direct child' => ['4'], 'grandchild' => ['5']];
    }

    public function testAThemeUnrelatedToMageObsidianDoesNotMarkALegacyStore(): void
    {
        $state = $this->storeWithThemes()->withConfig(self::THEME_ASSIGNMENT, '2', InMemoryStoredState::BEFORE_4_6);

        $this->assertFalse($this->detect($state));
    }

    public function testRegisteredButUnassignedMageObsidianThemesDoNotMarkALegacyStore(): void
    {
        $this->assertFalse($this->detect($this->storeWithThemes()));
    }

    public function testTheMageObsidianThemeAssignedAfterThe46LineIsACleanInstallation(): void
    {
        $state = $this->storeWithThemes()->withConfig(self::THEME_ASSIGNMENT, '3', InMemoryStoredState::AFTER_4_6);

        $this->assertFalse($this->detect($state));
    }

    #[DataProvider('storedMageObsidianPaths')]
    public function testSettingsSavedBeforeThe46LineMarkALegacyStore(string $path): void
    {
        $state = $this->storeWithThemes()->withConfig($path, '1', InMemoryStoredState::BEFORE_4_6);

        $this->assertTrue($this->detect($state));
    }

    public static function storedMageObsidianPaths(): array
    {
        return [
            'storefront section' => ['mage_obsidian_frontend/seo/canonical_enabled'],
            'hmr section' => ['mage_obsidian_hmr/general/enabled'],
            'core namespace' => ['mage_obsidian/vite/mode'],
            'hyphenated legacy namespace' => ['mage-obsidian/vite/mode'],
            'checkout group' => ['checkout/mage_obsidian/something_else'],
        ];
    }

    public function testSettingsSavedAfterThe46LineAreACleanInstallation(): void
    {
        $state = $this->storeWithThemes()
            ->withConfig('mage_obsidian_frontend/seo/canonical_enabled', '1', InMemoryStoredState::AFTER_4_6);

        $this->assertFalse($this->detect($state));
    }

    public function testForeignSettingsAreIgnored(): void
    {
        $state = $this->storeWithThemes()
            ->withConfig('checkout/options/guest_checkout', '1', InMemoryStoredState::BEFORE_4_6)
            ->withConfig('web/secure/base_url', 'https://example.test/', InMemoryStoredState::BEFORE_4_6);

        $this->assertFalse($this->detect($state));
    }

    public function testARowWithoutATimestampIsNotEvidence(): void
    {
        $state = $this->storeWithThemes()->withConfig('mage_obsidian_frontend/seo/canonical_enabled', '1', '');

        $this->assertFalse($this->detect($state));
    }

    public function testAnAssignmentPointingToAnUnknownThemeIsNotEvidence(): void
    {
        $state = $this->storeWithThemes()->withConfig(self::THEME_ASSIGNMENT, '99', InMemoryStoredState::BEFORE_4_6);

        $this->assertFalse($this->detect($state));
    }

    public function testAThemeAssignmentThatIsNotNumericIsNotEvidence(): void
    {
        $state = $this->storeWithThemes()
            ->withConfig(self::THEME_ASSIGNMENT, 'MageObsidian/theme-base', InMemoryStoredState::BEFORE_4_6);

        $this->assertFalse($this->detect($state));
    }

    public function testAThemeParentCycleTerminates(): void
    {
        $state = (new InMemoryStoredState())
            ->withTheme(10, 11, 'Agency/a')
            ->withTheme(11, 10, 'Agency/b')
            ->withConfig(self::THEME_ASSIGNMENT, '10', InMemoryStoredState::BEFORE_4_6);

        $this->assertFalse($this->detect($state));
    }
}
