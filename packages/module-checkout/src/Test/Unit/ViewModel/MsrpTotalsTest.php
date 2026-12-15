<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\Test\Unit\ViewModel;

use Magento\Framework\Module\Manager as ModuleManager;
use Magento\Framework\ObjectManagerInterface;
use Magento\Quote\Model\Quote;
use MageObsidian\Checkout\ViewModel\MsrpTotals;
use PHPUnit\Framework\TestCase;
use RuntimeException;

class MsrpTotalsTest extends TestCase
{
    private function moduleManager(bool $enabled): ModuleManager
    {
        $moduleManager = $this->createStub(ModuleManager::class);
        $moduleManager->method('isEnabled')->with('Magento_Msrp')->willReturn($enabled);

        return $moduleManager;
    }

    private function msrp(bool ...$answers): object
    {
        return new class ($answers) {
            public int $asked = 0;

            public function __construct(private array $answers)
            {
            }

            public function getCanApplyMsrp(mixed $quoteId): bool
            {
                $this->asked++;

                return count($this->answers) > 1 ? array_shift($this->answers) : $this->answers[0];
            }
        };
    }

    private function config(bool $enabled): object
    {
        return new class ($enabled) {
            public function __construct(private readonly bool $enabled)
            {
            }

            public function isEnabled(): bool
            {
                return $this->enabled;
            }
        };
    }

    private function makeViewModel(bool $moduleEnabled, ?object $config = null, ?object $msrp = null): MsrpTotals
    {
        $configClass = $config !== null ? $config::class : 'MageObsidian\\Checkout\\Test\\MissingMsrpConfig';
        $msrpClass = $msrp !== null ? $msrp::class : 'MageObsidian\\Checkout\\Test\\MissingMsrpQuote';

        $objectManager = $this->createStub(ObjectManagerInterface::class);
        $objectManager->method('get')->willReturnCallback(
            static fn (string $type): ?object => match ($type) {
                $configClass => $config,
                $msrpClass => $msrp,
                default => null,
            }
        );

        return new MsrpTotals($this->moduleManager($moduleEnabled), $objectManager, $configClass, $msrpClass);
    }

    private function quote(int $expectedCollects = 0): Quote
    {
        $quote = $this->createMock(Quote::class);
        $quote->method('getId')->willReturn(7);
        $quote->expects($this->exactly($expectedCollects))->method('collectTotals')->willReturnSelf();

        return $quote;
    }

    public function testAppliesWhenThePlatformSaysTheQuoteIsUnderMsrp(): void
    {
        $viewModel = $this->makeViewModel(true, $this->config(true), $this->msrp(true));

        $this->assertTrue($viewModel->isAvailable());
        $this->assertTrue($viewModel->appliesTo($this->quote()));
    }

    public function testRecollectsTotalsOnceBeforeGivingUpOnAQuoteNotYetEvaluated(): void
    {
        $viewModel = $this->makeViewModel(true, $this->config(true), $this->msrp(false, true));

        $this->assertTrue($viewModel->appliesTo($this->quote(1)));
    }

    public function testDoesNotRecollectWhenMsrpIsOffForTheStore(): void
    {
        $viewModel = $this->makeViewModel(true, $this->config(false), $this->msrp(false));

        $this->assertFalse($viewModel->appliesTo($this->quote()));
    }

    public function testNeverAppliesWhenTheModuleIsDisabled(): void
    {
        $msrp = $this->msrp(true);
        $viewModel = $this->makeViewModel(false, $this->config(true), $msrp);

        $this->assertFalse($viewModel->isAvailable());
        $this->assertFalse($viewModel->appliesTo($this->quote()));
        $this->assertSame(0, $msrp->asked);
    }

    public function testNeverAppliesWithoutThePlatformCollaborators(): void
    {
        $viewModel = $this->makeViewModel(true);

        $this->assertFalse($viewModel->isAvailable());
        $this->assertFalse($viewModel->appliesTo($this->quote()));
    }

    public function testNeverAppliesWithoutAQuote(): void
    {
        $viewModel = $this->makeViewModel(true, $this->config(true), $this->msrp(true));

        $this->assertFalse($viewModel->appliesTo(null));
    }

    public function testAFailingPlatformCallClosesTheAnswer(): void
    {
        $msrp = new class {
            public function getCanApplyMsrp(mixed $quoteId): bool
            {
                throw new RuntimeException('no table');
            }
        };
        $viewModel = $this->makeViewModel(true, $this->config(true), $msrp);

        $this->assertFalse($viewModel->appliesTo($this->quote()));
    }

    public function testDoesNotUseObjectArgumentForOptionalScalarTypedConstructorParametersInDiXml(): void
    {
        $diXml = (string)file_get_contents(__DIR__ . '/../../../etc/frontend/di.xml');

        $this->assertStringNotContainsString(MsrpTotals::class, $diXml);
    }
}
