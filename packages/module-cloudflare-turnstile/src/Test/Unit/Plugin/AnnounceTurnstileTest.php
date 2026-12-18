<?php
/**
 * This file is part of the MageObsidian - CloudflareTurnstile project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\CloudflareTurnstile\Test\Unit\Plugin;

use Magento\Csp\Model\Collector\DynamicCollector;
use Magento\Framework\Serialize\Serializer\Json;
use Magento\ReCaptchaUi\Model\CaptchaTypeResolverInterface;
use MageObsidian\CloudflareTurnstile\Model\Csp\TurnstilePolicy;
use MageObsidian\CloudflareTurnstile\Plugin\AnnounceTurnstile;
use MageObsidian\CloudflareTurnstile\Test\Unit\CollectorFactory;
use MageObsidian\Storefront\ViewModel\ReCaptcha;
use PHPUnit\Framework\TestCase;

class AnnounceTurnstileTest extends TestCase
{
    private const array SETTINGS = ['formKey' => 'customer_login', 'sitekey' => '0x4AAAA', 'invisible' => false];

    public function testNamesTheProviderSoTheBrowserRendersTheTurnstileWidget(): void
    {
        $collector = CollectorFactory::create();

        $result = $this->plugin('turnstile', $collector)
            ->afterConfigFor($this->createStub(ReCaptcha::class), self::SETTINGS, 'customer_login');

        $this->assertSame(self::SETTINGS + ['provider' => 'turnstile'], $result);
    }

    public function testAuthorizesCloudflareOnlyWhenTheWidgetRenders(): void
    {
        $collector = CollectorFactory::create();
        $plugin = $this->plugin('turnstile', $collector);
        $this->assertSame([], $collector->collect());

        $plugin->afterConfigFor($this->createStub(ReCaptcha::class), self::SETTINGS, 'customer_login');

        $this->assertCount(3, $collector->collect());
    }

    public function testIgnoresTheAreaPrefixedTypeBecauseTheStorefrontResolverNeverReturnsIt(): void
    {
        $collector = CollectorFactory::create();

        $result = $this->plugin('frontend_turnstile', $collector)
            ->afterConfigFor($this->createStub(ReCaptcha::class), self::SETTINGS, 'customer_login');

        $this->assertSame(self::SETTINGS, $result);
        $this->assertSame([], $collector->collect());
    }

    public function testStaysOutOfTheWayOfAnotherCaptchaType(): void
    {
        $collector = CollectorFactory::create();

        $result = $this->plugin('invisible', $collector)
            ->afterConfigFor($this->createStub(ReCaptcha::class), self::SETTINGS, 'customer_login');

        $this->assertSame(self::SETTINGS, $result);
        $this->assertSame([], $collector->collect());
    }

    public function testStaysOutOfTheWayOfAFormWithoutAChallenge(): void
    {
        $collector = CollectorFactory::create();

        $result = $this->plugin('turnstile', $collector)
            ->afterConfigFor($this->createStub(ReCaptcha::class), [], 'customer_login');

        $this->assertSame([], $result);
        $this->assertSame([], $collector->collect());
    }

    public function testFollowsTheSerializedSettingsToo(): void
    {
        $collector = CollectorFactory::create();
        $viewModel = $this->createMock(ReCaptcha::class);
        $viewModel->method('configFor')->with('customer_login')->willReturn(self::SETTINGS + ['provider' => 'turnstile']);

        $result = $this->plugin('turnstile', $collector)
            ->afterSettingsFor($viewModel, json_encode(self::SETTINGS, JSON_THROW_ON_ERROR), 'customer_login');

        $this->assertSame(
            self::SETTINGS + ['provider' => 'turnstile'],
            json_decode($result, true, 512, JSON_THROW_ON_ERROR)
        );
    }

    public function testKeepsTheSerializedSettingsOfAnotherCaptchaTypeUntouched(): void
    {
        $serialized = json_encode(self::SETTINGS, JSON_THROW_ON_ERROR);

        $result = $this->plugin('invisible', CollectorFactory::create())
            ->afterSettingsFor($this->createStub(ReCaptcha::class), $serialized, 'customer_login');

        $this->assertSame($serialized, $result);
    }

    public function testKeepsAnEmptySettingsStringEmpty(): void
    {
        $result = $this->plugin('turnstile', CollectorFactory::create())
            ->afterSettingsFor($this->createStub(ReCaptcha::class), '', 'customer_login');

        $this->assertSame('', $result);
    }

    private function plugin(?string $type, DynamicCollector $collector): AnnounceTurnstile
    {
        $resolver = $this->createStub(CaptchaTypeResolverInterface::class);
        $resolver->method('getCaptchaTypeFor')->willReturn($type);
        $json = $this->createStub(Json::class);
        $json->method('serialize')->willReturnCallback(
            static fn (mixed $value): string => json_encode($value, JSON_THROW_ON_ERROR)
        );

        return new AnnounceTurnstile($resolver, new TurnstilePolicy($collector), $json);
    }
}
