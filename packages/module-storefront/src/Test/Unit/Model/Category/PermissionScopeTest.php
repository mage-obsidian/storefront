<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Test\Unit\Model\Category;

use Magento\Customer\Model\Context as CustomerContext;
use Magento\Framework\App\Http\Context as HttpContext;
use Magento\Framework\Module\Manager as ModuleManager;
use MageObsidian\Storefront\Model\Category\PermissionScope;
use PHPUnit\Framework\TestCase;

class PermissionScopeTest extends TestCase
{
    protected function setUp(): void
    {
        if (!class_exists(HttpContext::class) || !class_exists(CustomerContext::class)) {
            $this->markTestSkipped('Magento Framework and Customer are not available in this runtime.');
        }
    }

    private function subject(bool $permissionsEnabled, mixed $group): PermissionScope
    {
        $moduleManager = $this->createMock(ModuleManager::class);
        $moduleManager->method('isEnabled')
            ->with('Magento_CatalogPermissions')
            ->willReturn($permissionsEnabled);

        $httpContext = $this->createMock(HttpContext::class);
        $httpContext->method('getValue')
            ->with(CustomerContext::CONTEXT_GROUP)
            ->willReturn($group);

        return new PermissionScope($moduleManager, $httpContext);
    }

    public function testHasNoCustomerGroupWithoutCatalogPermissions(): void
    {
        $this->assertNull($this->subject(false, 3)->customerGroupKey());
    }

    public function testCarriesTheVisitorGroupUnderCatalogPermissions(): void
    {
        $this->assertSame('3', $this->subject(true, 3)->customerGroupKey());
    }

    public function testCarriesTheGuestGroupUnderCatalogPermissions(): void
    {
        $this->assertSame('0', $this->subject(true, 0)->customerGroupKey());
    }

    public function testFallsBackToAnEmptyGroupWhenTheContextHasNone(): void
    {
        $this->assertSame('', $this->subject(true, null)->customerGroupKey());
    }
}
