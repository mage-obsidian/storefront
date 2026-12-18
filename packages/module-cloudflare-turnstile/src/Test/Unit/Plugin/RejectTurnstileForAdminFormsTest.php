<?php
/**
 * This file is part of the MageObsidian - CloudflareTurnstile project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\CloudflareTurnstile\Test\Unit\Plugin;

use Magento\Config\Model\Config;
use Magento\Framework\Exception\LocalizedException;
use MageObsidian\CloudflareTurnstile\Plugin\RejectTurnstileForAdminForms;
use PHPUnit\Framework\TestCase;

class RejectTurnstileForAdminFormsTest extends TestCase
{
    public function testRejectsTurnstileSelectedForAnAdminForm(): void
    {
        $config = $this->config('recaptcha_backend', ['customer_login' => ['value' => 'turnstile']]);

        $this->expectException(LocalizedException::class);
        $this->expectExceptionMessage('Cloudflare Turnstile cannot protect the admin panel. Choose another captcha type for "customer_login".');

        (new RejectTurnstileForAdminForms())->beforeSave($config);
    }

    public function testNamesEveryAdminFormSelectedWithTurnstile(): void
    {
        $config = $this->config('recaptcha_backend', [
            'user_login' => ['value' => 'turnstile'],
            'user_forgot_password' => ['value' => 'recaptcha_v3'],
            'user_reset' => ['value' => 'turnstile'],
        ]);

        $this->expectException(LocalizedException::class);
        $this->expectExceptionMessage('"user_login", "user_reset"');

        (new RejectTurnstileForAdminForms())->beforeSave($config);
    }

    public function testAcceptsTheOtherCaptchaTypesAndNoCaptchaForAdminForms(): void
    {
        $config = $this->config('recaptcha_backend', [
            'user_login' => ['value' => 'recaptcha'],
            'user_forgot_password' => ['value' => 'invisible'],
            'user_reset' => ['value' => ''],
        ]);

        (new RejectTurnstileForAdminForms())->beforeSave($config);

        $this->addToAssertionCount(1);
    }

    public function testAcceptsTurnstileForStorefrontForms(): void
    {
        $config = $this->config('recaptcha_frontend', ['customer_login' => ['value' => 'turnstile']]);

        (new RejectTurnstileForAdminForms())->beforeSave($config);

        $this->addToAssertionCount(1);
    }

    public function testIgnoresAnAdminFormThatInheritsItsValue(): void
    {
        $config = $this->config('recaptcha_backend', ['user_login' => ['value' => 'turnstile', 'inherit' => '1']]);

        (new RejectTurnstileForAdminForms())->beforeSave($config);

        $this->addToAssertionCount(1);
    }

    public function testIgnoresASaveThatCarriesNoGroupsOrNoTypeForGroup(): void
    {
        $plugin = new RejectTurnstileForAdminForms();

        $plugin->beforeSave($this->config('recaptcha_backend', null));
        $plugin->beforeSave($this->config('recaptcha_backend', [], ['failure_messages' => ['fields' => ['validation_failure_message' => ['value' => 'turnstile']]]]));

        $this->addToAssertionCount(1);
    }

    private function config(string $section, ?array $typeForFields, array $groups = []): Config
    {
        if ($typeForFields !== null) {
            $groups['type_for'] = ['fields' => $typeForFields];
        }

        $config = $this->createStub(Config::class);
        $config->method('getData')->willReturnCallback(
            static fn (string $key): mixed => ['section' => $section, 'groups' => $groups][$key] ?? null
        );

        return $config;
    }
}
