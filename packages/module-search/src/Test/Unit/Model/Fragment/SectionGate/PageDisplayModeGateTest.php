<?php
/**
 * This file is part of the MageObsidian - Search project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Search\Test\Unit\Model\Fragment\SectionGate;

use Magento\Catalog\Model\Category;
use Magento\Framework\App\RequestInterface;
use Magento\Framework\Registry;
use MageObsidian\Search\Model\Fragment\SectionGate\PageDisplayModeGate;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class PageDisplayModeGateTest extends TestCase
{
    protected function setUp(): void
    {
        if (!class_exists(Category::class)) {
            $this->markTestSkipped('Magento Catalog is not available in this runtime.');
        }
    }

    private function gate(?string $displayMode, bool $hasCategory = true): PageDisplayModeGate
    {
        $category = null;
        if ($hasCategory) {
            $category = $this->createStub(Category::class);
            $category->method('getDisplayMode')->willReturn($displayMode);
        }
        $registry = $this->createStub(Registry::class);
        $registry->method('registry')->with('current_category')->willReturn($category);

        return new PageDisplayModeGate($registry);
    }

    #[DataProvider('listingSections')]
    public function testDeniesTheListingSectionsOfAPageModeCategory(string $section): void
    {
        $this->assertFalse(
            $this->gate(Category::DM_PAGE)->isAllowed($section, $this->createStub(RequestInterface::class))
        );
    }

    public static function listingSections(): array
    {
        return [['listing'], ['products'], ['navigation'], ['filters']];
    }

    #[DataProvider('servingModes')]
    public function testAllowsEveryOtherDisplayMode(?string $mode): void
    {
        $this->assertTrue(
            $this->gate($mode)->isAllowed('listing', $this->createStub(RequestInterface::class))
        );
    }

    public static function servingModes(): array
    {
        return [[Category::DM_PRODUCT], [Category::DM_MIXED], [null]];
    }

    public function testAllowsEverythingWhenThereIsNoCurrentCategory(): void
    {
        $this->assertTrue(
            $this->gate(null, false)->isAllowed('results', $this->createStub(RequestInterface::class))
        );
    }

    public function testLeavesSectionsOutsideItsListUntouchedOnAPageModeCategory(): void
    {
        $this->assertTrue(
            $this->gate(Category::DM_PAGE)->isAllowed('results', $this->createStub(RequestInterface::class))
        );
    }
}
