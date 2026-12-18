<?php
/**
 * This file is part of the MageObsidian - CloudflareTurnstile project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\CloudflareTurnstile\Test\Unit\Plugin;

use Magento\ReCaptchaUi\Model\CaptchaTypeResolverInterface;
use MageObsidian\CloudflareTurnstile\Plugin\KeepOutOfAdminPanel;
use PHPUnit\Framework\TestCase;

class KeepOutOfAdminPanelTest extends TestCase
{
    public function testTreatsTurnstileAsNoCaptchaInTheAdminPanel(): void
    {
        $subject = $this->createStub(CaptchaTypeResolverInterface::class);

        $this->assertNull((new KeepOutOfAdminPanel())->afterGetCaptchaTypeFor($subject, 'turnstile'));
    }

    public function testKeepsEveryOtherAdminCaptchaType(): void
    {
        $subject = $this->createStub(CaptchaTypeResolverInterface::class);
        $plugin = new KeepOutOfAdminPanel();

        $this->assertSame('recaptcha_v3', $plugin->afterGetCaptchaTypeFor($subject, 'recaptcha_v3'));
        $this->assertNull($plugin->afterGetCaptchaTypeFor($subject, null));
    }
}
