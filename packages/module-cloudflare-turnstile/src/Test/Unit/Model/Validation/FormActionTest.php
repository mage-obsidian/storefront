<?php
/**
 * This file is part of the MageObsidian - CloudflareTurnstile project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\CloudflareTurnstile\Test\Unit\Model\Validation;

use MageObsidian\CloudflareTurnstile\Model\Validation\FormAction;
use PHPUnit\Framework\TestCase;

class FormActionTest extends TestCase
{
    public function testKeepsTheFormKeysMagentoDefines(): void
    {
        foreach (['customer_login', 'customer_forgot_password', 'place_order', 'coupon_code', 'newsletter'] as $key) {
            $this->assertSame($key, FormAction::forForm($key));
        }
    }

    public function testReplacesWhatCloudflareDoesNotAcceptInAnAction(): void
    {
        $this->assertSame('my-form-v2', FormAction::forForm('my form/v2'));
    }

    public function testStaysWithinTheLengthCloudflareAccepts(): void
    {
        $this->assertSame(str_repeat('a', 32), FormAction::forForm(str_repeat('a', 40)));
    }

    public function testAgreesWithTheBrowserHalf(): void
    {
        $this->assertSame(32, FormAction::MAX_LENGTH);
    }
}
