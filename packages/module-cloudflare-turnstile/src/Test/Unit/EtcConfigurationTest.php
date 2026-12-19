<?php
/**
 * This file is part of the MageObsidian - CloudflareTurnstile project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\CloudflareTurnstile\Test\Unit;

use Magento\ReCaptchaUi\Model\CaptchaTypeResolver;
use Magento\ReCaptchaUi\Model\CaptchaTypeResolverInterface;
use Magento\ReCaptchaUi\Model\UiConfigProviderInterface;
use Magento\ReCaptchaUi\Model\UiConfigResolver;
use Magento\ReCaptchaUi\Model\ValidationConfigProviderInterface;
use Magento\ReCaptchaUi\Model\ValidationConfigResolver;
use MageObsidian\CloudflareTurnstile\Model\Validation\TurnstileValidationConfig;
use PHPUnit\Framework\TestCase;
use SimpleXMLElement;

class EtcConfigurationTest extends TestCase
{
    private const string ETC = __DIR__ . '/../../etc';

    public function testReplacesTheStorefrontFailureMessagesThatNameReCaptchaWithOnesThatFitAnyProvider(): void
    {
        $config = $this->xml('config.xml');
        $messages = $config->xpath('/config/default/recaptcha_frontend/failure_messages/*');

        $this->assertSame(
            ['validation_failure_message', 'technical_failure_message'],
            array_map(static fn (SimpleXMLElement $message): string => $message->getName(), $messages)
        );
        foreach ($messages as $message) {
            $this->assertNotSame('', trim((string)$message));
            $this->assertStringNotContainsStringIgnoringCase('recaptcha', (string)$message);
        }
    }

    public function testLoadsAfterTheModuleWhoseFailureMessageDefaultsItReplaces(): void
    {
        $sequence = $this->xml('module.xml')->xpath('/config/module/sequence/module/@name');

        $this->assertContains('Magento_ReCaptchaFrontendUi', array_map('strval', $sequence));
    }

    public function testOffersTurnstileAmongTheCaptchaTypesOfTheAdminPanel(): void
    {
        $di = $this->xml('di.xml');

        $options = $di->xpath('//virtualType[@name="Magento\ReCaptchaAdminUi\Model\OptionSource\Type"]//item[@name="turnstile"]/item');

        $this->assertSame(['label', 'value'], array_map(static fn (SimpleXMLElement $item): string => (string)$item['name'], $options));
        $this->assertSame('turnstile', (string)$options[1]);
    }

    public function testRegistersTheUiAndValidationProvidersUnderTheKeyTheFrontendResolverComposes(): void
    {
        $di = $this->xml('di.xml');

        $ui = $di->xpath('//type[@name="Magento\ReCaptchaUi\Model\UiConfigResolver"]//item[@name="frontend_turnstile"]');
        $validation = $di->xpath('//type[@name="Magento\ReCaptchaUi\Model\ValidationConfigResolver"]//item[@name="frontend_turnstile"]');

        $this->assertSame('MageObsidian\CloudflareTurnstile\Model\Frontend\UiConfigProvider\Proxy', (string)$ui[0]);
        $this->assertSame('MageObsidian\CloudflareTurnstile\Model\Frontend\ValidationConfigProvider\Proxy', (string)$validation[0]);
    }

    public function testResolvesTheProvidersInTheStorefrontUnderTheUnprefixedTypeItsResolverReturns(): void
    {
        $storefrontResolver = $this->typeResolver('turnstile');

        $ui = $this->uiResolver($storefrontResolver, 'frontend/di.xml')->get('customer_login');
        $validation = $this->validationResolver($storefrontResolver, 'frontend/di.xml')->get('customer_login');

        $this->assertSame(['provider' => 'ui'], $ui);
        $this->assertSame('validation', $validation->getPrivateKey());
    }

    public function testResolvesTheProvidersForRestSoapAndGraphQlUnderTheTypeTheAreaPrefixedResolverComposes(): void
    {
        $globalResolver = new CaptchaTypeResolver(['frontend' => $this->typeResolver('turnstile')]);

        $ui = $this->uiResolver($globalResolver, 'di.xml')->get('place_order');
        $validation = $this->validationResolver($globalResolver, 'di.xml')->get('place_order');

        $this->assertSame(['provider' => 'ui'], $ui);
        $this->assertSame('validation', $validation->getPrivateKey());
    }

    public function testRegistersTheSameProviderClassesInTheGlobalScopeAndInTheStorefront(): void
    {
        foreach ([UiConfigResolver::class => 'uiConfigProviders', ValidationConfigResolver::class => 'validationConfigProviders'] as $resolver => $argument) {
            $global = $this->providerClasses('di.xml', $resolver, $argument);
            $storefront = $this->providerClasses('frontend/di.xml', $resolver, $argument);

            $this->assertSame(['frontend_turnstile'], array_keys($global));
            $this->assertSame(['turnstile'], array_keys($storefront));
            $this->assertSame(array_values($global), array_values($storefront));
        }
    }

    public function testRegistersNoProviderForTheAdminPanelAreaWhereTurnstileIsRejected(): void
    {
        $this->assertFileDoesNotExist(self::ETC . '/adminhtml/di.xml');
        $this->assertFileDoesNotExist(self::ETC . '/webapi_rest/di.xml');
        $this->assertSame([], $this->xml('di.xml')->xpath('//item[@name="admin_turnstile"]'));
    }

    public function testRejectsTurnstileForAdminFormsBeforeTheConfigurationIsSaved(): void
    {
        $plugin = $this->xml('di.xml')->xpath('//type[@name="Magento\Config\Model\Config"]/plugin');

        $this->assertSame('MageObsidian\CloudflareTurnstile\Plugin\RejectTurnstileForAdminForms', (string)$plugin[0]['type']);
    }

    public function testRoutesValidationAndHidesTheTypeFromTheAdminPanelWithPlugins(): void
    {
        $di = $this->xml('di.xml');

        $validator = $di->xpath('//type[@name="Magento\ReCaptchaValidationApi\Api\ValidatorInterface"]/plugin');
        $admin = $di->xpath('//type[@name="Magento\ReCaptchaAdminUi\Model\CaptchaTypeResolver"]/plugin');

        $this->assertSame('MageObsidian\CloudflareTurnstile\Plugin\RouteTurnstileValidation', (string)$validator[0]['type']);
        $this->assertSame('MageObsidian\CloudflareTurnstile\Plugin\KeepOutOfAdminPanel', (string)$admin[0]['type']);
    }

    public function testBindsTheActionThroughTheResolverEveryValidationPathUses(): void
    {
        $plugin = $this->xml('di.xml')->xpath('//type[@name="Magento\ReCaptchaUi\Model\ValidationConfigResolverInterface"]/plugin');

        $this->assertSame('MageObsidian\CloudflareTurnstile\Plugin\BindActionToForm', (string)$plugin[0]['type']);
    }

    public function testAnnouncesTheProviderOnlyOnTheStorefront(): void
    {
        $plugin = $this->xml('frontend/di.xml')->xpath('//type[@name="MageObsidian\Storefront\ViewModel\ReCaptcha"]/plugin');

        $this->assertSame('MageObsidian\CloudflareTurnstile\Plugin\AnnounceTurnstile', (string)$plugin[0]['type']);
    }

    public function testStoresTheSecretEncryptedAndFlagsItAsSensitive(): void
    {
        $encrypted = 'Magento\Config\Model\Config\Backend\Encrypted';

        $defaults = $this->xml('config.xml')->xpath('//type_turnstile/private_key');
        $field = $this->xml('adminhtml/system.xml')->xpath('//group[@id="type_turnstile"]/field[@id="private_key"]');
        $sensitive = $this->xml('di.xml')->xpath('//argument[@name="sensitive"]/item');

        $this->assertSame($encrypted, (string)$defaults[0]['backend_model']);
        $this->assertSame($encrypted, (string)$field[0]->backend_model);
        $this->assertSame('obscure', (string)$field[0]['type']);
        $this->assertSame(
            ['recaptcha_frontend/type_turnstile/private_key'],
            array_map(static fn (SimpleXMLElement $item): string => (string)$item['name'], $sensitive)
        );
    }

    public function testConfiguresTheKeysPerWebsiteUnderTheStorefrontCaptchaSection(): void
    {
        $system = $this->xml('adminhtml/system.xml');

        $group = $system->xpath('//section[@id="recaptcha_frontend"]/group[@id="type_turnstile"]');
        $keys = $system->xpath('//group[@id="type_turnstile"]/field[@id="public_key" or @id="private_key"]');

        $this->assertCount(1, $group);
        $this->assertCount(2, $keys);
        foreach ($keys as $key) {
            $this->assertSame('1', (string)$key['showInWebsite']);
            $this->assertSame('0', (string)$key['showInStore']);
        }
    }

    public function testNeverExposesCspHostsThroughAdminFieldsOrAStaticWhitelist(): void
    {
        $this->assertFileDoesNotExist(self::ETC . '/csp_whitelist.xml');
        $this->assertFileDoesNotExist(self::ETC . '/frontend/csp_whitelist.xml');
        $this->assertStringNotContainsString('cloudflare', (string)file_get_contents(self::ETC . '/adminhtml/system.xml'));
        $this->assertStringNotContainsString('cloudflare', (string)file_get_contents(self::ETC . '/config.xml'));
    }

    public function testLoadsAfterTheReCaptchaModulesItExtends(): void
    {
        $sequence = array_map(
            static fn (SimpleXMLElement $module): string => (string)$module['name'],
            $this->xml('module.xml')->xpath('//sequence/module')
        );

        foreach (['Magento_ReCaptchaUi', 'Magento_ReCaptchaFrontendUi', 'Magento_ReCaptchaAdminUi', 'Magento_ReCaptchaValidationApi', 'Magento_Csp', 'MageObsidian_Storefront'] as $module) {
            $this->assertContains($module, $sequence);
        }
    }

    private function typeResolver(?string $type): CaptchaTypeResolverInterface
    {
        $resolver = $this->createStub(CaptchaTypeResolverInterface::class);
        $resolver->method('getCaptchaTypeFor')->willReturn($type);

        return $resolver;
    }

    private function uiResolver(CaptchaTypeResolverInterface $typeResolver, string $file): UiConfigResolver
    {
        $providers = [];
        foreach (array_keys($this->providerClasses($file, UiConfigResolver::class, 'uiConfigProviders')) as $type) {
            $provider = $this->createStub(UiConfigProviderInterface::class);
            $provider->method('get')->willReturn(['provider' => 'ui']);
            $providers[$type] = $provider;
        }

        return new UiConfigResolver($typeResolver, $providers);
    }

    private function validationResolver(CaptchaTypeResolverInterface $typeResolver, string $file): ValidationConfigResolver
    {
        $providers = [];
        foreach (array_keys($this->providerClasses($file, ValidationConfigResolver::class, 'validationConfigProviders')) as $type) {
            $provider = $this->createStub(ValidationConfigProviderInterface::class);
            $provider->method('get')->willReturn(new TurnstileValidationConfig('validation', '203.0.113.9', 'failed'));
            $providers[$type] = $provider;
        }

        return new ValidationConfigResolver($typeResolver, $providers);
    }

    private function providerClasses(string $file, string $resolver, string $argument): array
    {
        $classes = [];
        $items = $this->xml($file)->xpath(sprintf('//type[@name="%s"]/arguments/argument[@name="%s"]/item', $resolver, $argument));
        foreach ($items as $item) {
            $classes[(string)$item['name']] = (string)$item;
        }

        return $classes;
    }

    private function xml(string $file): SimpleXMLElement
    {
        return new SimpleXMLElement((string)file_get_contents(self::ETC . '/' . $file));
    }
}
