<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Test\Unit\Model;

use MageObsidian\Storefront\Api\FeatureCheckInterface;
use MageObsidian\Storefront\Model\FeatureAvailability;
use PHPUnit\Framework\TestCase;
use RuntimeException;
use stdClass;

class FeatureAvailabilityTest extends TestCase
{
    private function check(bool $available): FeatureCheckInterface
    {
        $check = $this->createStub(FeatureCheckInterface::class);
        $check->method('isAvailable')->willReturn($available);

        return $check;
    }

    public function testAFeatureIsAvailableWhenItsCheckSaysSo(): void
    {
        $features = new FeatureAvailability(['wishlist' => $this->check(true), 'compare' => $this->check(false)]);

        $this->assertTrue($features->isAvailable('wishlist'));
        $this->assertFalse($features->isAvailable('compare'));
    }

    public function testAnUnknownFeatureIsNeverAvailable(): void
    {
        $this->assertFalse((new FeatureAvailability())->isAvailable('wishlist'));
        $this->assertFalse((new FeatureAvailability(['wishlist' => $this->check(true)]))->isAvailable('typo'));
    }

    public function testAnEntryThatIsNotACheckClosesTheFeature(): void
    {
        $features = new FeatureAvailability(['wishlist' => new stdClass(), 'compare' => true, 'reviews' => 'yes']);

        $this->assertFalse($features->isAvailable('wishlist'));
        $this->assertFalse($features->isAvailable('compare'));
        $this->assertFalse($features->isAvailable('reviews'));
    }

    public function testACheckThatThrowsClosesTheFeature(): void
    {
        $check = $this->createStub(FeatureCheckInterface::class);
        $check->method('isAvailable')->willThrowException(new RuntimeException('module removed'));

        $this->assertFalse((new FeatureAvailability(['wishlist' => $check]))->isAvailable('wishlist'));
    }

    public function testAThirdPartyCheckCanBeAddedByName(): void
    {
        $features = new FeatureAvailability(['gift_wrap' => $this->check(true)]);

        $this->assertTrue($features->isAvailable('gift_wrap'));
    }
}
