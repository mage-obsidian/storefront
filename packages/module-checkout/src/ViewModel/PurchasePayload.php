<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\ViewModel;

use Magento\Checkout\Model\Session as CheckoutSession;
use Magento\Framework\View\Element\Block\ArgumentInterface;
use Magento\Sales\Model\Order\Item as OrderItem;
use Throwable;

class PurchasePayload implements ArgumentInterface
{
    private const int SCHEMA_VERSION = 1;

    public function __construct(
        private readonly CheckoutSession $checkoutSession
    ) {
    }

    public function hasPayload(): bool
    {
        return $this->toArray() !== [];
    }

    public function toArray(): array
    {
        try {
            $order = $this->checkoutSession->getLastRealOrder();
            if (!$order->getId()) {
                return [];
            }

            $transactionId = trim((string)$order->getIncrementId());
            $currency = trim((string)$order->getOrderCurrencyCode());
            if ($transactionId === '' || $currency === '') {
                return [];
            }

            $items = [];
            $index = 0;
            foreach ($order->getAllVisibleItems() as $item) {
                if (!$item instanceof OrderItem) {
                    continue;
                }
                $items[] = $this->mapItem($item, $index);
                $index++;
            }

            $payload = [
                'schema' => self::SCHEMA_VERSION,
                'transactionId' => $transactionId,
                'currency' => $currency,
                'value' => round((float)$order->getGrandTotal(), 2),
                'tax' => round((float)$order->getTaxAmount(), 2),
                'shipping' => round((float)$order->getShippingAmount(), 2),
                'items' => $items,
            ];

            $coupon = trim((string)$order->getCouponCode());
            if ($coupon !== '') {
                $payload['coupon'] = $coupon;
            }

            return $payload;
        } catch (Throwable) {
            return [];
        }
    }

    public function toJson(): string
    {
        $payload = $this->toArray();
        if ($payload === []) {
            return '';
        }

        return json_encode(
            $payload,
            JSON_HEX_TAG | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_HEX_AMP | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION | JSON_THROW_ON_ERROR
        );
    }

    private function mapItem(OrderItem $item, int $index): array
    {
        $qty = (float)$item->getQtyOrdered();
        $normalizedQty = $qty > 0.0 ? $qty : 1.0;
        $sku = (string)$item->getSku();
        $productId = (string)$item->getProductId();

        $mapped = [
            'id' => $productId !== '' && $productId !== '0' ? $productId : $sku,
            'sku' => $sku,
            'name' => (string)$item->getName(),
            'price' => round((float)$item->getPrice(), 2),
            'quantity' => fmod($normalizedQty, 1.0) === 0.0 ? (int)$normalizedQty : round($normalizedQty, 4),
            'index' => $index,
        ];

        $variant = $this->extractVariant($item);
        if ($variant !== '') {
            $mapped['variant'] = $variant;
        }

        $discount = round((float)$item->getDiscountAmount(), 2);
        if ($discount > 0.0) {
            $mapped['discount'] = round($discount / $normalizedQty, 2);
        }

        return $mapped;
    }

    private function extractVariant(OrderItem $item): string
    {
        $options = $item->getProductOptions();
        if ($options === []) {
            return '';
        }

        $values = [];
        foreach (['attributes_info', 'options'] as $group) {
            if (!is_array($options[$group] ?? null)) {
                continue;
            }
            foreach ($options[$group] as $option) {
                if (!is_array($option)) {
                    continue;
                }
                $raw = $option['value'] ?? '';
                if (is_array($raw)) {
                    $raw = implode(', ', array_map('strval', $raw));
                }
                $clean = trim(strip_tags((string)$raw));
                if ($clean !== '') {
                    $values[] = $clean;
                }
            }
        }

        return implode(' / ', $values);
    }
}
