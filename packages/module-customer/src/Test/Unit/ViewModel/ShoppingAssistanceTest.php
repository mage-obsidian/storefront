<?php
/**
 * This file is part of the MageObsidian - Customer project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Customer\Test\Unit\ViewModel;

use Magento\Customer\Model\Session;
use Magento\LoginAsCustomerApi\Api\ConfigInterface as LoginAsCustomerConfig;
use Magento\LoginAsCustomerAssistance\Api\ConfigInterface as AssistanceConfig;
use Magento\LoginAsCustomerAssistance\Api\IsAssistanceEnabledInterface;
use MageObsidian\Customer\ViewModel\ShoppingAssistance;
use PHPUnit\Framework\TestCase;
use RuntimeException;

class ShoppingAssistanceTest extends TestCase
{
    protected function setUp(): void
    {
        if (!class_exists(Session::class) || !interface_exists(LoginAsCustomerConfig::class)) {
            $this->markTestSkipped('Magento framework is not available in this runtime.');
        }
        require_once __DIR__ . '/../Stub/LoginAsCustomerAssistance.php';
    }

    private function viewModel(
        bool $enabled = true,
        ?int $customerId = 7,
        bool $allowed = false,
        bool $platformFails = false
    ): ShoppingAssistance {
        $config = $this->createMock(LoginAsCustomerConfig::class);
        $platformFails
            ? $config->method('isEnabled')->willThrowException(new RuntimeException('module removed'))
            : $config->method('isEnabled')->willReturn($enabled);

        $assistance = $this->createMock(AssistanceConfig::class);
        $assistance->method('getShoppingAssistanceCheckboxTitle')->willReturn('Allow remote shopping assistance');
        $assistance->method('getShoppingAssistanceCheckboxTooltip')->willReturn('An admin may browse your session');

        $isAllowed = $this->createMock(IsAssistanceEnabledInterface::class);
        $platformFails
            ? $isAllowed->method('execute')->willThrowException(new RuntimeException('module removed'))
            : $isAllowed->method('execute')->willReturn($allowed);

        $session = $this->createMock(Session::class);
        $session->method('getId')->willReturn($customerId);

        return new ShoppingAssistance($config, $assistance, $isAllowed, $session);
    }

    public function testPublishesThePlatformDecisionValues(): void
    {
        $viewModel = $this->viewModel();

        $this->assertSame(2, $viewModel->getAllowedValue());
        $this->assertSame(1, $viewModel->getDeniedValue());
        $this->assertSame(IsAssistanceEnabledInterface::ALLOWED, $viewModel->getAllowedValue());
        $this->assertSame(IsAssistanceEnabledInterface::DENIED, $viewModel->getDeniedValue());
    }

    public function testFollowsTheStoreFlag(): void
    {
        $this->assertTrue($this->viewModel(true)->isLoginAsCustomerEnabled());
        $this->assertFalse($this->viewModel(false)->isLoginAsCustomerEnabled());
    }

    public function testCurrentValueFollowsTheCustomersConsent(): void
    {
        $this->assertSame(2, $this->viewModel(allowed: true)->getCurrentValue());
        $this->assertSame(1, $this->viewModel(allowed: false)->getCurrentValue());
    }

    public function testAGuestHasNoConsent(): void
    {
        $viewModel = $this->viewModel(customerId: null, allowed: true);

        $this->assertFalse($viewModel->isAssistanceAllowed());
        $this->assertSame(1, $viewModel->getCurrentValue());
    }

    public function testRemindsACustomerWhoHasNotAllowedAssistance(): void
    {
        $this->assertTrue($this->viewModel(allowed: false)->shouldShowReconfirmationNotice());
    }

    public function testStaysQuietOnceTheCustomerAllowedAssistance(): void
    {
        $this->assertFalse($this->viewModel(allowed: true)->shouldShowReconfirmationNotice());
    }

    public function testStaysQuietWhenTheFeatureIsOffOrNobodyIsLoggedIn(): void
    {
        $this->assertFalse($this->viewModel(enabled: false)->shouldShowReconfirmationNotice());
        $this->assertFalse($this->viewModel(customerId: null)->shouldShowReconfirmationNotice());
    }

    public function testAnswersNoWhenThePlatformCannotSay(): void
    {
        $viewModel = $this->viewModel(platformFails: true);

        $this->assertFalse($viewModel->isLoginAsCustomerEnabled());
        $this->assertFalse($viewModel->isAssistanceAllowed());
        $this->assertFalse($viewModel->shouldShowReconfirmationNotice());
    }

    public function testExposesTheCheckboxCopyFromTheAssistanceConfig(): void
    {
        $viewModel = $this->viewModel();

        $this->assertSame('Allow remote shopping assistance', $viewModel->getAssistanceCheckboxTitle());
        $this->assertSame('An admin may browse your session', $viewModel->getAssistanceCheckboxTooltip());
    }
}
