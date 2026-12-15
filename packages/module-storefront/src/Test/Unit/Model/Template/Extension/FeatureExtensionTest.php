<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Test\Unit\Model\Template\Extension;

use MageObsidian\Storefront\Api\FeatureAvailabilityInterface;
use MageObsidian\Storefront\Model\Template\Extension\FeatureExtension;
use PHPUnit\Framework\TestCase;
use Twig\Environment;
use Twig\Loader\ArrayLoader;

class FeatureExtensionTest extends TestCase
{
    protected function setUp(): void
    {
        if (!class_exists(Environment::class)) {
            $this->markTestSkipped('Twig is not installed in this runtime.');
        }
    }

    private function render(string $template, FeatureAvailabilityInterface $features): string
    {
        $environment = new Environment(new ArrayLoader(['t' => $template]), ['cache' => false]);
        $environment->addExtension(new FeatureExtension($features));

        return $environment->render('t');
    }

    public function testTheFunctionAsksTheSeamForTheNamedFeature(): void
    {
        $features = $this->createMock(FeatureAvailabilityInterface::class);
        $features->expects($this->once())->method('isAvailable')->with('wishlist')->willReturn(true);

        $this->assertSame('yes', $this->render("{% if feature('wishlist') %}yes{% else %}no{% endif %}", $features));
    }

    public function testAnUnavailableFeatureRendersTheElseBranch(): void
    {
        $features = $this->createStub(FeatureAvailabilityInterface::class);
        $features->method('isAvailable')->willReturn(false);

        $this->assertSame('no', $this->render("{% if feature('compare') %}yes{% else %}no{% endif %}", $features));
    }
}
