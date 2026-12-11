<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Test\Unit\Model\Theme;

use Magento\Framework\View\Design\Theme\FlyweightFactory;
use Magento\Framework\View\Design\ThemeInterface;
use Magento\Framework\View\DesignInterface;
use MageObsidian\ModernFrontend\Api\ConfigManagerInterface;
use MageObsidian\ModernFrontend\Service\Theme\ObsidianThemeDetector;
use MageObsidian\Storefront\Model\Theme\StoreFrontendTheme;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;
use RuntimeException;

class StoreFrontendThemeTest extends TestCase
{
    public function testTrustsTheDetectorWhenTheDesignThemeIsObsidian(): void
    {
        $design = $this->createMock(DesignInterface::class);
        $design->expects($this->never())->method('getConfigurationDesignTheme');

        $this->assertTrue($this->subject(true, $design, 'MageObsidian/base', true)->isObsidian());
    }

    public function testResolvesTheStoreFrontendThemeWhenNoDesignThemeIsLoaded(): void
    {
        $this->assertTrue($this->subject(false, $this->design('4'), 'MageObsidian/base', true)->isObsidian());
    }

    public function testRejectsAStoreFrontendThemeThatIsNotObsidian(): void
    {
        $this->assertFalse($this->subject(false, $this->design('4'), 'Magento/luma', false)->isObsidian());
    }

    public function testRejectsAStoreWithoutAConfiguredTheme(): void
    {
        $this->assertFalse($this->subject(false, $this->design(null), 'MageObsidian/base', true)->isObsidian());
    }

    public function testDegradesToNotObsidianWhenTheThemeCannotBeResolved(): void
    {
        $design = $this->createStub(DesignInterface::class);
        $design->method('getConfigurationDesignTheme')->willThrowException(new RuntimeException('no store'));
        $logger = $this->createMock(LoggerInterface::class);
        $logger->expects($this->once())->method('warning');

        $subject = new StoreFrontendTheme(
            $this->detector(false),
            $design,
            $this->createStub(FlyweightFactory::class),
            $this->createStub(ConfigManagerInterface::class),
            $logger
        );

        $this->assertFalse($subject->isObsidian());
    }

    private function subject(
        bool $detectorActive,
        DesignInterface $design,
        string $themeCode,
        bool $enabled
    ): StoreFrontendTheme {
        $theme = $this->createStub(ThemeInterface::class);
        $theme->method('getCode')->willReturn($themeCode);
        $themes = $this->createStub(FlyweightFactory::class);
        $themes->method('create')->willReturnMap([['4', 'frontend', $theme]]);
        $config = $this->createStub(ConfigManagerInterface::class);
        $config->method('isThemeEnabled')->willReturnMap([[$themeCode, $enabled]]);

        return new StoreFrontendTheme(
            $this->detector($detectorActive),
            $design,
            $themes,
            $config,
            $this->createStub(LoggerInterface::class)
        );
    }

    private function design(?string $themeId): DesignInterface
    {
        $design = $this->createStub(DesignInterface::class);
        $design->method('getConfigurationDesignTheme')->willReturnMap([['frontend', [], $themeId]]);

        return $design;
    }

    private function detector(bool $active): ObsidianThemeDetector
    {
        $detector = $this->createStub(ObsidianThemeDetector::class);
        $detector->method('isActive')->willReturn($active);

        return $detector;
    }
}
