<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Test\Unit\Model\Feature;

use Magento\Customer\Model\Registration;
use Magento\Framework\Module\Manager as ModuleManager;
use MageObsidian\Storefront\Model\Feature\RegistrationCheck;
use PHPUnit\Framework\TestCase;

class RegistrationCheckTest extends TestCase
{
    private function check(bool $moduleEnabled, bool $allowed): RegistrationCheck
    {
        $moduleManager = $this->createStub(ModuleManager::class);
        $moduleManager->method('isEnabled')->willReturn($moduleEnabled);
        $registration = $this->createStub(Registration::class);
        $registration->method('isAllowed')->willReturn($allowed);

        return new RegistrationCheck($moduleManager, $registration);
    }

    public function testAvailableWhenTheStoreAllowsRegistration(): void
    {
        $this->assertTrue($this->check(true, true)->isAvailable());
    }

    public function testClosedWhenTheStoreForbidsRegistration(): void
    {
        $this->assertFalse($this->check(true, false)->isAvailable());
    }

    public function testClosedWhenTheCustomerModuleIsDisabled(): void
    {
        $this->assertFalse($this->check(false, true)->isAvailable());
    }
}
