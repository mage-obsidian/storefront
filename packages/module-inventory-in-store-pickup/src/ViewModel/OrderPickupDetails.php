<?php
/**
 * This file is part of the MageObsidian - InventoryInStorePickup project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\InventoryInStorePickup\ViewModel;

use Magento\Checkout\Model\Session as CheckoutSession;
use Magento\Framework\View\Element\Block\ArgumentInterface;
use Magento\InventoryInStorePickupApi\Api\Data\PickupLocationInterface;
use Magento\InventoryInStorePickupApi\Model\GetPickupLocationInterface;
use Magento\Sales\Api\Data\OrderInterface;
use Magento\Sales\Api\OrderRepositoryInterface;
use Magento\Store\Model\StoreManagerInterface;
use Throwable;

class OrderPickupDetails implements ArgumentInterface
{
    private const string SALES_CHANNEL_WEBSITE = 'website';

    public function __construct(
        private readonly OrderRepositoryInterface $orderRepository,
        private readonly GetPickupLocationInterface $getPickupLocation,
        private readonly StoreManagerInterface $storeManager,
        private readonly CheckoutSession $checkoutSession
    ) {
    }

    public function getForLastOrder(): ?array
    {
        return $this->getForOrderId((int)$this->checkoutSession->getData('last_order_id'));
    }

    public function getForOrderId(int $orderId): ?array
    {
        if ($orderId <= 0) {
            return null;
        }

        try {
            return $this->getForOrder($this->orderRepository->get($orderId));
        } catch (Throwable) {
            return null;
        }
    }

    private const string PICKUP_METHOD = 'instore_pickup';

    public function getForOrder(OrderInterface $order): ?array
    {
        $code = $this->pickupLocationCode($order);
        if ($code === '' && $this->isPickupOrder($order)) {
            $orderId = (int)$order->getEntityId();
            if ($orderId > 0) {
                try {
                    $code = $this->pickupLocationCode($this->orderRepository->get($orderId));
                } catch (Throwable) {
                    $code = '';
                }
            }
        }
        if ($code === '') {
            return null;
        }

        try {
            $store = $this->storeManager->getStore($order->getStoreId());
            $website = $this->storeManager->getWebsite($store->getWebsiteId());
            $location = $this->getPickupLocation->execute(
                $code,
                self::SALES_CHANNEL_WEBSITE,
                (string)$website->getCode()
            );
        } catch (Throwable) {
            return null;
        }

        return $this->describe($code, $location);
    }

    private function isPickupOrder(OrderInterface $order): bool
    {
        if (method_exists($order, 'getShippingMethod') && (string)$order->getShippingMethod() === self::PICKUP_METHOD) {
            return true;
        }
        $attributes = $order->getExtensionAttributes();
        $assignments = $attributes !== null && method_exists($attributes, 'getShippingAssignments')
            ? ($attributes->getShippingAssignments() ?? [])
            : [];
        foreach ($assignments as $assignment) {
            if ((string)$assignment->getShipping()?->getMethod() === self::PICKUP_METHOD) {
                return true;
            }
        }

        return false;
    }

    private function pickupLocationCode(OrderInterface $order): string
    {
        $attributes = $order->getExtensionAttributes();
        $getter = [$attributes, 'getPickupLocationCode'];
        if (!is_callable($getter)) {
            return '';
        }

        return trim((string)$getter());
    }

    private function describe(string $code, PickupLocationInterface $location): array
    {
        $lines = array_values(array_filter(
            [
                ...preg_split('/\R/', (string)$location->getStreet()) ?: [],
                trim((string)$location->getPostcode() . ' ' . (string)$location->getCity()),
                (string)$location->getRegion(),
                (string)$location->getCountryId(),
            ],
            static fn (string $line): bool => trim($line) !== ''
        ));
        $lines = array_map('trim', $lines);

        return [
            'code' => $code,
            'name' => trim((string)$location->getName()),
            'address' => implode(', ', $lines),
            'lines' => $lines,
            'phone' => trim((string)$location->getPhone()),
        ];
    }
}
