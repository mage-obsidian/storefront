<?php
/**
 * This file is part of the MageObsidian - Sales project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Sales\Test\Unit\ViewModel;

use Magento\Framework\Module\Manager as ModuleManager;
use Magento\Framework\View\Element\Block\ArgumentInterface;
use MageObsidian\Sales\ViewModel\OrderCancellation;
use MageObsidian\Storefront\Api\FeatureAvailabilityInterface;
use PHPUnit\Framework\TestCase;
use RuntimeException;

class OrderCancellationTest extends TestCase
{
    private function moduleManager(bool $enabled): ModuleManager
    {
        $moduleManager = $this->createMock(ModuleManager::class);
        $moduleManager->method('isEnabled')->with('Magento_OrderCancellationUi')->willReturn($enabled);

        return $moduleManager;
    }

    private function features(bool $available): FeatureAvailabilityInterface
    {
        $features = $this->createMock(FeatureAvailabilityInterface::class);
        $features->method('isAvailable')->with('order_cancellation')->willReturn($available);

        return $features;
    }

    private function ui(bool $canCancel = true, array $reasons = ['changed_mind' => 'Changed my mind']): ArgumentInterface
    {
        return new class ($canCancel, $reasons) implements ArgumentInterface {
            public int $calls = 0;

            public function __construct(private readonly bool $canCancel, private readonly array $reasons)
            {
            }

            public function canCancel(int $orderId): bool
            {
                $this->calls++;

                return $this->canCancel;
            }

            public function getCancellationReasons(int $orderId): array
            {
                $this->calls++;

                return $this->reasons;
            }
        };
    }

    public function testDelegatesToThePlatformViewModelWhenEverythingIsOn(): void
    {
        $viewModel = new OrderCancellation($this->moduleManager(true), $this->features(true), $this->ui());

        $this->assertTrue($viewModel->isEnabled());
        $this->assertTrue($viewModel->canCancel(5));
        $this->assertSame(['changed_mind' => 'Changed my mind'], $viewModel->getCancellationReasons(5));
    }

    public function testIsClosedAndNeverCallsThePlatformWhenTheUiModuleIsDisabled(): void
    {
        $ui = $this->ui();
        $viewModel = new OrderCancellation($this->moduleManager(false), $this->features(true), $ui);

        $this->assertFalse($viewModel->isEnabled());
        $this->assertFalse($viewModel->canCancel(5));
        $this->assertSame([], $viewModel->getCancellationReasons(5));
        $this->assertSame(0, $ui->calls);
    }

    public function testIsClosedWhenTheStoreFeatureIsOff(): void
    {
        $ui = $this->ui();
        $viewModel = new OrderCancellation($this->moduleManager(true), $this->features(false), $ui);

        $this->assertFalse($viewModel->canCancel(5));
        $this->assertSame([], $viewModel->getCancellationReasons(5));
        $this->assertSame(0, $ui->calls);
    }

    public function testIsClosedWhenThePlatformViewModelIsAbsent(): void
    {
        $viewModel = new OrderCancellation($this->moduleManager(true), $this->features(true));

        $this->assertFalse($viewModel->isEnabled());
        $this->assertFalse($viewModel->canCancel(5));
        $this->assertSame([], $viewModel->getCancellationReasons(5));
    }

    public function testIsClosedWhenThePlatformViewModelDoesNotOfferTheContract(): void
    {
        $viewModel = new OrderCancellation(
            $this->moduleManager(true),
            $this->features(true),
            new class implements ArgumentInterface {
            }
        );

        $this->assertFalse($viewModel->canCancel(5));
        $this->assertSame([], $viewModel->getCancellationReasons(5));
    }

    public function testAFailingPlatformCallClosesTheAnswerInsteadOfThePage(): void
    {
        $ui = new class implements ArgumentInterface {
            public function canCancel(int $orderId): bool
            {
                throw new RuntimeException('order gone');
            }

            public function getCancellationReasons(int $orderId): array
            {
                throw new RuntimeException('order gone');
            }
        };
        $viewModel = new OrderCancellation($this->moduleManager(true), $this->features(true), $ui);

        $this->assertFalse($viewModel->canCancel(5));
        $this->assertSame([], $viewModel->getCancellationReasons(5));
    }

    public function testANonArrayAnswerForReasonsBecomesEmpty(): void
    {
        $ui = new class implements ArgumentInterface {
            public function getCancellationReasons(int $orderId): string
            {
                return 'oops';
            }
        };
        $viewModel = new OrderCancellation($this->moduleManager(true), $this->features(true), $ui);

        $this->assertSame([], $viewModel->getCancellationReasons(5));
    }

    public function testOnlyAStrictTrueOpensCanCancel(): void
    {
        $ui = new class implements ArgumentInterface {
            public function canCancel(int $orderId): int
            {
                return 1;
            }
        };
        $viewModel = new OrderCancellation($this->moduleManager(true), $this->features(true), $ui);

        $this->assertFalse($viewModel->canCancel(5));
    }
}
