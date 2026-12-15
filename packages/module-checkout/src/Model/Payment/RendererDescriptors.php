<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\Model\Payment;

use Magento\Framework\View\Element\AbstractBlock;
use Magento\Framework\View\LayoutInterface;
use MageObsidian\Checkout\Api\PaymentRendererInterface;
use MageObsidian\Checkout\Api\PaymentRendererV2Interface;
use MageObsidian\ModernFrontend\ViewModel\ViteResolver;
use Throwable;

class RendererDescriptors
{
    public const string CONTAINER = 'checkout.payment.methods';

    public const string ARGUMENT = 'renderer';

    private readonly ScriptPolicy $scriptPolicy;

    private readonly HeaderAllowlist $headerAllowlist;

    public function __construct(
        private readonly ViteResolver $viteResolver,
        ?ScriptPolicy $scriptPolicy = null,
        ?HeaderAllowlist $headerAllowlist = null
    ) {
        $this->scriptPolicy = $scriptPolicy ?? new ScriptPolicy();
        $this->headerAllowlist = $headerAllowlist ?? new HeaderAllowlist();
    }

    public function collect(LayoutInterface $layout, string $container = self::CONTAINER): array
    {
        $descriptors = [];

        foreach ($layout->getChildNames($container) as $name) {
            $renderer = $this->rendererOf($layout, (string)$name);
            if ($renderer === null) {
                continue;
            }
            try {
                $codes = $renderer->getMethodCodes();
                $component = $this->viteResolver->resolveComponentPath($renderer->getComponent());
            } catch (Throwable) {
                continue;
            }
            $descriptor = $this->descriptorFor($renderer, $component);
            if ($descriptor === null) {
                continue;
            }
            foreach ($codes as $code) {
                if (!isset($descriptors[$code])) {
                    $descriptors[$code] = $descriptor;
                }
            }
        }

        return $descriptors;
    }

    private function descriptorFor(PaymentRendererInterface $renderer, string $component): ?array
    {
        $descriptor = ['component' => $component];
        if (!$renderer instanceof PaymentRendererV2Interface) {
            return $descriptor;
        }

        try {
            $scripts = $this->scriptPolicy->normalize($renderer->getScripts());
            $headers = $this->headerAllowlist->normalize($renderer->getPlaceOrderHeaders());
            $providers = $renderer->getStoreScopedProviders();
        } catch (Throwable) {
            return null;
        }

        if ($scripts === null) {
            return null;
        }
        foreach (['scripts' => $scripts, 'placeOrderHeaders' => $headers, 'storeScopedProviders' => $providers] as $key => $value) {
            if ($value !== []) {
                $descriptor[$key] = $value;
            }
        }

        return $descriptor;
    }

    private function rendererOf(LayoutInterface $layout, string $name): ?PaymentRendererInterface
    {
        $block = $layout->getBlock($name);
        if (!$block instanceof AbstractBlock) {
            return null;
        }
        $renderer = $block->getData(self::ARGUMENT);

        return $renderer instanceof PaymentRendererInterface ? $renderer : null;
    }
}
