<?php
/**
 * This file is part of the MageObsidian - Catalog project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Catalog\Test\Unit\Model\Product;

use MageObsidian\Catalog\Model\Product\ProductFormRegistry;
use PHPUnit\Framework\TestCase;

class ProductFormRegistryTest extends TestCase
{
    private const array TEMPLATES = [
        'simple' => 'Magento_Catalog::product/form/simple.twig',
        'virtual' => 'Magento_Catalog::product/form/simple.twig',
        'configurable' => 'Magento_Catalog::product/form/configurable.twig',
        'bundle' => 'Magento_Catalog::product/form/bundle.twig',
    ];

    public function testResolvesTheTemplateRegisteredForAType(): void
    {
        $registry = new ProductFormRegistry(self::TEMPLATES);

        $this->assertSame('Magento_Catalog::product/form/configurable.twig', $registry->getTemplate('configurable'));
        $this->assertSame('Magento_Catalog::product/form/simple.twig', $registry->getTemplate('virtual'));
    }

    public function testFallsBackToTheSimpleTemplateForAnUnknownType(): void
    {
        $registry = new ProductFormRegistry(self::TEMPLATES);

        $this->assertSame('Magento_Catalog::product/form/simple.twig', $registry->getTemplate('giftcard'));
        $this->assertSame('Magento_Catalog::product/form/simple.twig', $registry->getTemplate(''));
    }

    public function testAThirdPartyTypeIsRegisteredThroughTheSameMap(): void
    {
        $registry = new ProductFormRegistry(self::TEMPLATES + ['giftcard' => 'Vendor_Gift::form/giftcard.twig']);

        $this->assertTrue($registry->has('giftcard'));
        $this->assertSame('Vendor_Gift::form/giftcard.twig', $registry->getTemplate('giftcard'));
    }

    public function testAnEmptyEntryUnregistersTheType(): void
    {
        $registry = new ProductFormRegistry(['simple' => 'a.twig', 'bundle' => '']);

        $this->assertFalse($registry->has('bundle'));
        $this->assertSame('a.twig', $registry->getTemplate('bundle'));
        $this->assertSame(['simple'], $registry->getTypeIds());
    }

    public function testListsTheRegisteredTypeIds(): void
    {
        $this->assertSame(
            ['simple', 'virtual', 'configurable', 'bundle'],
            (new ProductFormRegistry(self::TEMPLATES))->getTypeIds()
        );
    }

    public function testReturnsNothingWhenNeitherTheTypeNorTheFallbackIsRegistered(): void
    {
        $this->assertSame('', (new ProductFormRegistry())->getTemplate('simple'));
    }

    public function testTheFallbackTypeIsConfigurable(): void
    {
        $registry = new ProductFormRegistry(['simple' => 'a.twig', 'grouped' => 'g.twig'], 'grouped');

        $this->assertSame('g.twig', $registry->getTemplate('unknown'));
    }
}
