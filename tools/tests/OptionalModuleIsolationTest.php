<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */

declare(strict_types=1);

namespace MageObsidian\Monorepo\Test;

use PHPUnit\Framework\TestCase;

final class OptionalModuleIsolationTest extends TestCase
{
    private const array OPTIONAL_NAMESPACES = [
        'Magento\\OrderCancellationUi\\',
        'Magento\\OrderCancellation\\',
        'Magento\\Msrp\\',
        'Magento\\GoogleAdwords\\',
        'Magento\\LoginAsCustomer',
    ];

    private const array PENDING_ELSEWHERE = [
        'Magento\\LoginAsCustomerAssistance\\ViewModel\\ShoppingAssistanceViewModel',
    ];

    public function testNoLayoutInstantiatesAnOptionalModuleClassDirectly(): void
    {
        $offenders = [];
        $root = dirname(__DIR__, 2);

        foreach (glob($root . '/packages/*/src/view/frontend/layout/*.xml') ?: [] as $layout) {
            $xml = (string) file_get_contents($layout);
            $xml = (string) preg_replace('/<!--.*?-->/s', '', $xml);
            foreach (self::OPTIONAL_NAMESPACES as $namespace) {
                $pattern = '/(?:class="|xsi:type="(?:object|string)">)(' . preg_quote($namespace, '/') . '[\\\\\w]*)/';
                if (preg_match_all($pattern, $xml, $matches) === 0) {
                    continue;
                }
                foreach ($matches[1] as $class) {
                    if (!in_array($class, self::PENDING_ELSEWHERE, true)) {
                        $offenders[] = sprintf('%s names %s', substr($layout, strlen($root) + 1), $class);
                    }
                }
            }
        }

        self::assertSame([], $offenders);
    }

    public function testEveryOptionalModuleBehindAProxyIsSuggestedByItsPackage(): void
    {
        $root = dirname(__DIR__, 2);
        $expected = [
            'module-sales' => 'magento/module-order-cancellation-ui',
            'module-checkout' => 'magento/module-msrp',
            'module-catalog' => 'magento/module-msrp',
            'module-storefront' => 'magento/module-login-as-customer-api',
        ];

        foreach ($expected as $package => $suggested) {
            $manifest = json_decode(
                (string) file_get_contents($root . '/packages/' . $package . '/composer.json'),
                true,
                512,
                JSON_THROW_ON_ERROR,
            );
            self::assertArrayHasKey($suggested, $manifest['suggest'] ?? [], $package);
        }
    }
}
