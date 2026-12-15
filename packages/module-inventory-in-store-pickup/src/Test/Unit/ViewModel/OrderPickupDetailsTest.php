<?php
/**
 * This file is part of the MageObsidian - InventoryInStorePickup project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\InventoryInStorePickup\Test\Unit\ViewModel;

use Magento\Checkout\Model\Session as CheckoutSession;
use Magento\Framework\Exception\NoSuchEntityException;
use Magento\InventoryInStorePickupApi\Api\Data\PickupLocationInterface;
use Magento\InventoryInStorePickupApi\Model\GetPickupLocationInterface;
use Magento\Sales\Api\Data\OrderInterface;
use Magento\Sales\Api\OrderRepositoryInterface;
use Magento\Store\Api\Data\WebsiteInterface;
use Magento\Store\Model\Store;
use Magento\Store\Model\StoreManagerInterface;
use MageObsidian\InventoryInStorePickup\ViewModel\OrderPickupDetails;
use PHPUnit\Framework\MockObject\MockObject;
use PHPUnit\Framework\TestCase;

class OrderPickupDetailsTest extends TestCase
{
    private OrderRepositoryInterface&MockObject $orderRepository;

    private GetPickupLocationInterface&MockObject $getPickupLocation;

    private CheckoutSession&MockObject $checkoutSession;

    protected function setUp(): void
    {
        if (!interface_exists(GetPickupLocationInterface::class) || !class_exists(CheckoutSession::class)) {
            $this->markTestSkipped('Magento and the pickup modules are not available in this runtime.');
        }

        $this->orderRepository = $this->createMock(OrderRepositoryInterface::class);
        $this->getPickupLocation = $this->createMock(GetPickupLocationInterface::class);
        $this->checkoutSession = $this->createMock(CheckoutSession::class);
    }

    private function viewModel(): OrderPickupDetails
    {
        $store = $this->createStub(Store::class);
        $store->method('getWebsiteId')->willReturn(3);
        $website = $this->createStub(WebsiteInterface::class);
        $website->method('getCode')->willReturn('base');
        $storeManager = $this->createStub(StoreManagerInterface::class);
        $storeManager->method('getStore')->willReturn($store);
        $storeManager->method('getWebsite')->with(3)->willReturn($website);

        return new OrderPickupDetails(
            $this->orderRepository,
            $this->getPickupLocation,
            $storeManager,
            $this->checkoutSession
        );
    }

    private function order(?string $pickupLocationCode): OrderInterface
    {
        $attributes = null;
        if ($pickupLocationCode !== null) {
            $attributes = new class ($pickupLocationCode) {
                public function __construct(private readonly string $code)
                {
                }

                public function getPickupLocationCode(): string
                {
                    return $this->code;
                }
            };
        }
        $order = $this->createStub(OrderInterface::class);
        $order->method('getExtensionAttributes')->willReturn($attributes);
        $order->method('getStoreId')->willReturn(1);

        return $order;
    }

    private function location(array $data = []): PickupLocationInterface
    {
        $data += [
            'name' => 'Downtown Store',
            'street' => "12 Main St\nUnit 4",
            'postcode' => '10001',
            'city' => 'New York',
            'region' => 'NY',
            'country' => 'US',
            'phone' => '555-0100',
        ];
        $location = $this->createStub(PickupLocationInterface::class);
        $location->method('getName')->willReturn($data['name']);
        $location->method('getStreet')->willReturn($data['street']);
        $location->method('getPostcode')->willReturn($data['postcode']);
        $location->method('getCity')->willReturn($data['city']);
        $location->method('getRegion')->willReturn($data['region']);
        $location->method('getCountryId')->willReturn($data['country']);
        $location->method('getPhone')->willReturn($data['phone']);

        return $location;
    }

    public function testExposesTheStoreNameAndAddressOfAPickupOrder(): void
    {
        $this->getPickupLocation->expects($this->once())
            ->method('execute')
            ->with('downtown', 'website', 'base')
            ->willReturn($this->location());

        $this->assertSame(
            [
                'code' => 'downtown',
                'name' => 'Downtown Store',
                'address' => '12 Main St, Unit 4, 10001 New York, NY, US',
                'lines' => ['12 Main St', 'Unit 4', '10001 New York', 'NY', 'US'],
                'phone' => '555-0100',
            ],
            $this->viewModel()->getForOrder($this->order('downtown'))
        );
    }

    public function testReloadsOrderWhenPickupExtensionAttributeIsNotHydratedYet(): void
    {
        $shipping = new class {
            public function getMethod(): string
            {
                return 'instore_pickup';
            }
        };
        $assignment = new class ($shipping) {
            public function __construct(private readonly object $shipping)
            {
            }

            public function getShipping(): object
            {
                return $this->shipping;
            }
        };
        $attributes = new class ([$assignment]) {
            public function __construct(private readonly array $assignments)
            {
            }

            public function getShippingAssignments(): array
            {
                return $this->assignments;
            }
        };
        $freshOrder = $this->createStub(OrderInterface::class);
        $freshOrder->method('getEntityId')->willReturn(77);
        $freshOrder->method('getStoreId')->willReturn(1);
        $freshOrder->method('getExtensionAttributes')->willReturn($attributes);

        $this->orderRepository->expects($this->once())
            ->method('get')
            ->with(77)
            ->willReturn($this->order('downtown'));
        $this->getPickupLocation->expects($this->once())
            ->method('execute')
            ->with('downtown', 'website', 'base')
            ->willReturn($this->location());

        $details = $this->viewModel()->getForOrder($freshOrder);

        $this->assertSame('Downtown Store', $details['name'] ?? null);
    }

    public function testSkipsEmptyAddressParts(): void
    {
        $this->getPickupLocation->method('execute')->willReturn($this->location([
            'street' => '12 Main St',
            'postcode' => '',
            'region' => '',
            'phone' => '',
        ]));

        $details = $this->viewModel()->getForOrder($this->order('downtown'));

        $this->assertSame('12 Main St, New York, US', $details['address']);
        $this->assertSame('', $details['phone']);
    }

    public function testAnOrderWithoutAPickupLocationHasNoDetails(): void
    {
        $this->getPickupLocation->expects($this->never())->method('execute');

        $this->assertNull($this->viewModel()->getForOrder($this->order(null)));
        $this->assertNull($this->viewModel()->getForOrder($this->order('  ')));
    }

    public function testAnOrderWhoseExtensionAttributesLackThePickupCodeHasNoDetails(): void
    {
        $order = $this->createStub(OrderInterface::class);
        $order->method('getExtensionAttributes')->willReturn(new \stdClass());
        $this->getPickupLocation->expects($this->never())->method('execute');

        $this->assertNull($this->viewModel()->getForOrder($order));
    }

    public function testAPickupLocationThatNoLongerExistsDegradesToNoDetails(): void
    {
        $this->getPickupLocation->method('execute')
            ->willThrowException(new NoSuchEntityException(__('gone')));

        $this->assertNull($this->viewModel()->getForOrder($this->order('closed')));
    }

    public function testLoadsTheOrderThroughTheRepository(): void
    {
        $this->orderRepository->expects($this->once())
            ->method('get')
            ->with(42)
            ->willReturn($this->order('downtown'));
        $this->getPickupLocation->method('execute')->willReturn($this->location());

        $this->assertSame('Downtown Store', $this->viewModel()->getForOrderId(42)['name']);
    }

    public function testAnUnknownOrderIdDegradesToNoDetails(): void
    {
        $this->orderRepository->method('get')->willThrowException(new NoSuchEntityException(__('gone')));

        $this->assertNull($this->viewModel()->getForOrderId(42));
    }

    public function testANonPositiveOrderIdNeverQueriesTheRepository(): void
    {
        $this->orderRepository->expects($this->never())->method('get');

        $this->assertNull($this->viewModel()->getForOrderId(0));
    }

    public function testTheSuccessPageReadsTheLastOrderOfTheCheckoutSession(): void
    {
        $this->checkoutSession->method('getData')->with('last_order_id')->willReturn('77');
        $this->orderRepository->expects($this->once())
            ->method('get')
            ->with(77)
            ->willReturn($this->order('downtown'));
        $this->getPickupLocation->method('execute')->willReturn($this->location());

        $this->assertSame('downtown', $this->viewModel()->getForLastOrder()['code']);
    }

    public function testTheSuccessPageWithoutALastOrderHasNoDetails(): void
    {
        $this->checkoutSession->method('getData')->willReturn(null);
        $this->orderRepository->expects($this->never())->method('get');

        $this->assertNull($this->viewModel()->getForLastOrder());
    }
}
