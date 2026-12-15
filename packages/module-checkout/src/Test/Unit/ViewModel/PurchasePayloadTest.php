<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\Test\Unit\ViewModel;

use DOMDocument;
use DOMXPath;
use Magento\Checkout\Model\Session as CheckoutSession;
use Magento\Sales\Model\Order;
use Magento\Sales\Model\Order\Item as OrderItem;
use MageObsidian\Checkout\ViewModel\PurchasePayload;
use PHPUnit\Framework\TestCase;
use RuntimeException;
use Twig\Environment;
use Twig\Loader\FilesystemLoader;
use Twig\TwigFunction;

class PurchasePayloadTest extends TestCase
{
    public function testBuildsDisplayCurrencyPurchasePayloadWithoutCustomerPii(): void
    {
        $item = $this->getMockBuilder(OrderItem::class)
            ->disableOriginalConstructor()
            ->onlyMethods([
                'getProductId',
                'getSku',
                'getName',
                'getPrice',
                'getQtyOrdered',
                'getDiscountAmount',
                'getProductOptions',
            ])
            ->getMock();
        $item->method('getProductId')->willReturn(42);
        $item->method('getSku')->willReturn('MH01-M-Gray');
        $item->method('getName')->willReturn('Chaz </script><script>alert(1)</script> Hoodie');
        $item->method('getPrice')->willReturn(52.0);
        $item->method('getQtyOrdered')->willReturn(2.0);
        $item->method('getDiscountAmount')->willReturn(10.0);
        $item->method('getProductOptions')->willReturn([
            'attributes_info' => [
                ['label' => 'Size', 'value' => 'M'],
                ['label' => 'Color', 'value' => 'Gray'],
            ],
        ]);

        $order = $this->getMockBuilder(Order::class)
            ->disableOriginalConstructor()
            ->onlyMethods([
                'getId',
                'getIncrementId',
                'getOrderCurrencyCode',
                'getBaseCurrencyCode',
                'getGrandTotal',
                'getBaseGrandTotal',
                'getTaxAmount',
                'getShippingAmount',
                'getCouponCode',
                'getCustomerEmail',
                'getAllVisibleItems',
            ])
            ->getMock();
        $order->method('getId')->willReturn(99);
        $order->method('getIncrementId')->willReturn('000000123');
        $order->method('getOrderCurrencyCode')->willReturn('EUR');
        $order->method('getBaseCurrencyCode')->willReturn('USD');
        $order->method('getGrandTotal')->willReturn(107.4);
        $order->method('getBaseGrandTotal')->willReturn(118.14);
        $order->method('getTaxAmount')->willReturn(8.4);
        $order->method('getShippingAmount')->willReturn(5.0);
        $order->method('getCouponCode')->willReturn('WELCOME10');
        $order->method('getCustomerEmail')->willReturn('secret@example.com');
        $order->method('getAllVisibleItems')->willReturn([$item]);

        $session = $this->createMock(CheckoutSession::class);
        $session->method('getLastRealOrder')->willReturn($order);

        $viewModel = new PurchasePayload($session);

        $this->assertTrue($viewModel->hasPayload());
        $payload = $viewModel->toArray();
        $this->assertSame([
            'schema' => 1,
            'transactionId' => '000000123',
            'currency' => 'EUR',
            'value' => 107.4,
            'tax' => 8.4,
            'shipping' => 5.0,
            'items' => [
                [
                    'id' => '42',
                    'sku' => 'MH01-M-Gray',
                    'name' => 'Chaz </script><script>alert(1)</script> Hoodie',
                    'price' => 52.0,
                    'quantity' => 2,
                    'index' => 0,
                    'variant' => 'M / Gray',
                    'discount' => 5.0,
                ],
            ],
            'coupon' => 'WELCOME10',
        ], $payload);

        $json = $viewModel->toJson();
        $this->assertStringNotContainsString('</script>', $json);
        $this->assertStringNotContainsString('secret@example.com', $json);
        $this->assertSame($payload, json_decode($json, true, 512, JSON_THROW_ON_ERROR));
    }

    public function testReturnsEmptyPayloadWhenNoOrderExistsOrSessionThrows(): void
    {
        $emptyOrder = $this->createMock(Order::class);
        $emptyOrder->method('getId')->willReturn(null);

        $session = $this->createMock(CheckoutSession::class);
        $session->method('getLastRealOrder')->willReturn($emptyOrder);

        $emptyVm = new PurchasePayload($session);
        $this->assertFalse($emptyVm->hasPayload());
        $this->assertSame([], $emptyVm->toArray());
        $this->assertSame('', $emptyVm->toJson());

        $failingSession = $this->createMock(CheckoutSession::class);
        $failingSession->method('getLastRealOrder')->willThrowException(new RuntimeException('no session'));

        $failingVm = new PurchasePayload($failingSession);
        $this->assertFalse($failingVm->hasPayload());
        $this->assertSame('', $failingVm->toJson());
    }

    public function testSuccessTemplateAndLayoutDeclareUncacheableJsonPurchaseBlock(): void
    {
        $packageRoot = dirname(__DIR__, 4);
        $layoutPath = $packageRoot . '/src/view/frontend/layout/checkout_onepage_success.xml';
        $dom = new DOMDocument();
        $this->assertTrue($dom->load($layoutPath));
        $xpath = new DOMXPath($dom);
        $nodes = $xpath->query('//block[@name="checkout.analytics.purchase" and @cacheable="false"]');
        $this->assertNotFalse($nodes);
        $this->assertSame(1, $nodes->length);

        $templatesDir = $packageRoot . '/src/view/frontend/templates';
        $twig = new Environment(new FilesystemLoader($templatesDir));
        $scripts = [];
        $twig->addFunction(new TwigFunction('script', static function (string $specifier) use (&$scripts): string {
            $scripts[] = $specifier;
            return sprintf('<script type="module" src="%s"></script>', $specifier);
        }, ['is_safe' => ['html']]));

        $order = $this->getMockBuilder(Order::class)
            ->disableOriginalConstructor()
            ->onlyMethods(['getId', 'getIncrementId', 'getOrderCurrencyCode', 'getGrandTotal', 'getTaxAmount', 'getShippingAmount', 'getCouponCode', 'getAllVisibleItems'])
            ->getMock();
        $order->method('getId')->willReturn(7);
        $order->method('getIncrementId')->willReturn('100007');
        $order->method('getOrderCurrencyCode')->willReturn('USD');
        $order->method('getGrandTotal')->willReturn(34.0);
        $order->method('getTaxAmount')->willReturn(0.0);
        $order->method('getShippingAmount')->willReturn(0.0);
        $order->method('getCouponCode')->willReturn(null);
        $order->method('getAllVisibleItems')->willReturn([]);

        $session = $this->createMock(CheckoutSession::class);
        $session->method('getLastRealOrder')->willReturn($order);
        $viewModel = new PurchasePayload($session);

        $block = new class ($viewModel) {
            public function __construct(private readonly PurchasePayload $payload)
            {
            }

            public function getPurchasePayload(): PurchasePayload
            {
                return $this->payload;
            }
        };

        $rendered = $twig->render('checkout/success.twig', ['block' => $block]);
        $this->assertStringContainsString('<script type="application/json" data-analytics-purchase>', $rendered);
        $this->assertStringContainsString('"transactionId":"100007"', $rendered);
        $this->assertSame(['MageObsidian_Storefront::js/analytics-dom'], $scripts);
    }
}
