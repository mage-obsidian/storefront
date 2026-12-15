<?php
/**
 * This file is part of the MageObsidian - Catalog project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Catalog\ViewModel;

use Magento\Catalog\Model\Product;
use Magento\ConfigurableProduct\Model\Product\Type\Configurable;
use Magento\Framework\Registry;
use Magento\Framework\Serialize\SerializerInterface;
use Magento\Framework\View\Element\Block\ArgumentInterface;
use MageObsidian\Catalog\Service\Product\VariantFpt;
use Throwable;

class ProductVariantFpt implements ArgumentInterface
{
    public function __construct(
        private readonly Registry $registry,
        private readonly VariantFpt $variantFpt,
        private readonly SerializerInterface $serializer
    ) {
    }

    public function getJson(): string
    {
        return $this->serializer->serialize($this->getData());
    }

    public function getData(): array
    {
        try {
            $product = $this->registry->registry('current_product');
            $type = $product instanceof Product ? $product->getTypeInstance() : null;
            if (!$type instanceof Configurable) {
                return $this->variantFpt->build([]);
            }

            return $this->variantFpt->build($type->getUsedProducts($product));
        } catch (Throwable) {
            return $this->variantFpt->build([]);
        }
    }
}
