<?php
/**
 * This file is part of the MageObsidian - Search project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Search\Test\Unit\Model\Fragment;

use Magento\Framework\App\RequestInterface;
use MageObsidian\Search\Api\Fragment\SectionGateInterface;
use MageObsidian\Search\Exception\FragmentUnavailableException;
use MageObsidian\Search\Model\Fragment\SectionPool;
use PHPUnit\Framework\TestCase;

class SectionPoolTest extends TestCase
{
    private const string ACTION = 'catalog_category_view';

    public function testItReturnsTheConfiguredSections(): void
    {
        $sections = ['listing' => 'category.products.list', 'filters' => 'catalog.leftnav'];

        $this->assertSame($sections, (new SectionPool([self::ACTION => $sections]))->get(self::ACTION));
    }

    public function testAnUnknownActionIsNotServable(): void
    {
        $pool = new SectionPool([self::ACTION => ['listing' => 'category.products.list']]);

        $this->assertFalse($pool->isServable('cms_index_index'));
    }

    public function testAnUnknownActionThrows(): void
    {
        $this->expectException(FragmentUnavailableException::class);

        (new SectionPool())->get(self::ACTION);
    }

    public function testASectionBlankedOutInDiIsDropped(): void
    {
        $pool = new SectionPool([
            self::ACTION => ['listing' => 'category.products.list', 'filters' => ''],
        ]);

        $this->assertSame(['listing' => 'category.products.list'], $pool->get(self::ACTION));
    }

    public function testAnActionWithEverySectionBlankedOutIsNotServable(): void
    {
        $pool = new SectionPool([self::ACTION => ['listing' => '']]);

        $this->assertFalse($pool->isServable(self::ACTION));
    }

    private function gate(array $denied): SectionGateInterface
    {
        $gate = $this->createStub(SectionGateInterface::class);
        $gate->method('isAllowed')->willReturnCallback(
            static fn (string $section): bool => !in_array($section, $denied, true)
        );

        return $gate;
    }

    public function testAGateRemovesTheSectionItDenies(): void
    {
        $pool = new SectionPool(
            [self::ACTION => ['filters' => 'catalog.leftnav', 'listing' => 'category.products.list']],
            ['page' => $this->gate(['listing'])]
        );
        $request = $this->createStub(RequestInterface::class);

        $this->assertSame(['filters' => 'catalog.leftnav'], $pool->get(self::ACTION, $request));
        $this->assertTrue($pool->isServable(self::ACTION, $request));
    }

    public function testAnActionWhoseEverySectionIsDeniedIsNotServable(): void
    {
        $pool = new SectionPool(
            [self::ACTION => ['listing' => 'category.products.list']],
            ['page' => $this->gate(['listing'])]
        );
        $request = $this->createStub(RequestInterface::class);

        $this->assertFalse($pool->isServable(self::ACTION, $request));
        $this->assertSame([], $pool->get(self::ACTION, $request));
    }

    public function testEveryGateHasToAllowASection(): void
    {
        $pool = new SectionPool(
            [self::ACTION => ['listing' => 'category.products.list']],
            ['first' => $this->gate([]), 'second' => $this->gate(['listing'])]
        );

        $this->assertFalse($pool->isServable(self::ACTION, $this->createStub(RequestInterface::class)));
    }

    public function testGatesAreIgnoredWithoutARequest(): void
    {
        $pool = new SectionPool(
            [self::ACTION => ['listing' => 'category.products.list']],
            ['page' => $this->gate(['listing'])]
        );

        $this->assertTrue($pool->isServable(self::ACTION));
        $this->assertSame(['listing' => 'category.products.list'], $pool->get(self::ACTION));
    }

    public function testAGateBlankedOutInDiIsSkipped(): void
    {
        $pool = new SectionPool(
            [self::ACTION => ['listing' => 'category.products.list']],
            ['page' => null]
        );

        $this->assertTrue($pool->isServable(self::ACTION, $this->createStub(RequestInterface::class)));
    }
}
