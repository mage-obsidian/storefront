<?php
/**
 * This file is part of the MageObsidian - Sales project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Sales\Test\Unit\Controller\Order;

use Magento\Customer\Model\Session;
use Magento\Framework\App\Request\InvalidRequestException;
use Magento\Framework\App\RequestInterface;
use Magento\Framework\Controller\Result\Json;
use Magento\Framework\Controller\Result\JsonFactory;
use Magento\Framework\Data\Form\FormKey\Validator as FormKeyValidator;
use Magento\Framework\Exception\LocalizedException;
use Magento\Framework\Exception\NoSuchEntityException;
use Magento\Framework\Phrase;
use Magento\OrderCancellation\Model\CancelOrder;
use Magento\OrderCancellation\Model\Config\Config as CancellationConfig;
use Magento\OrderCancellation\Model\CustomerCanCancel;
use Magento\Sales\Api\OrderRepositoryInterface;
use Magento\Sales\Model\Order;
use MageObsidian\Sales\Controller\Order\Cancel;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\MockObject\MockObject;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

class CancelTest extends TestCase
{
    private const int CUSTOMER = 7;

    private const int ORDER = 42;

    private ?int $code = null;

    private array $data = [];

    private CancelOrder&MockObject $cancelOrder;

    private FormKeyValidator $formKeyValidator;

    protected function setUp(): void
    {
        if (!class_exists(Json::class) || !class_exists(CancelOrder::class)) {
            $this->markTestSkipped('Magento framework is not available in this runtime.');
        }
        $this->cancelOrder = $this->createMock(CancelOrder::class);
        $this->formKeyValidator = $this->createStub(FormKeyValidator::class);
    }

    private function order(array $overrides = []): Order
    {
        $values = [
            'customer' => self::CUSTOMER,
            'store' => 1,
            'shipped' => false,
            ...$overrides,
        ];
        $order = $this->createStub(Order::class);
        $order->method('getCustomerId')->willReturn($values['customer']);
        $order->method('getStoreId')->willReturn($values['store']);
        $order->method('hasShipments')->willReturn($values['shipped']);

        return $order;
    }

    private function controller(
        array $params = ['order_id' => '42', 'reason' => 'Placed by mistake'],
        ?Order $order = null,
        bool $loggedIn = true,
        bool $enabled = true,
        bool $cancellable = true
    ): Cancel {
        $request = $this->createStub(RequestInterface::class);
        $request->method('getParam')->willReturnCallback(
            static fn(string $name, mixed $default = null): mixed => $params[$name] ?? $default
        );

        $json = $this->createStub(Json::class);
        $json->method('setHttpResponseCode')->willReturnCallback(function (int $code) use ($json): Json {
            $this->code = $code;

            return $json;
        });
        $json->method('setData')->willReturnCallback(function (array $data) use ($json): Json {
            $this->data = $data;

            return $json;
        });
        $jsonFactory = $this->createStub(JsonFactory::class);
        $jsonFactory->method('create')->willReturn($json);

        $session = $this->createStub(Session::class);
        $session->method('isLoggedIn')->willReturn($loggedIn);
        $session->method('getCustomerId')->willReturn($loggedIn ? self::CUSTOMER : null);

        $repository = $this->createStub(OrderRepositoryInterface::class);
        $order ??= $this->order();
        $repository->method('get')->willReturnCallback(
            static fn(int $id): Order => $id === self::ORDER
                ? $order
                : throw new NoSuchEntityException(new Phrase('No such entity.'))
        );

        $config = $this->createStub(CancellationConfig::class);
        $config->method('isOrderCancellationEnabledForStore')->willReturn($enabled);

        $canCancel = $this->createStub(CustomerCanCancel::class);
        $canCancel->method('execute')->willReturn($cancellable);

        return new Cancel(
            $request,
            $jsonFactory,
            $this->formKeyValidator,
            $session,
            $repository,
            $config,
            $canCancel,
            $this->cancelOrder,
            $this->createStub(LoggerInterface::class)
        );
    }

    public function testCancelsTheCustomersOwnOrderWithTheChosenReason(): void
    {
        $order = $this->order();
        $controller = $this->controller(order: $order);
        $this->cancelOrder->expects($this->once())->method('execute')->with($order, 'Placed by mistake');

        $controller->execute();

        $this->assertNull($this->code);
        $this->assertSame(['success' => true], $this->data);
    }

    public function testRefusesAnOrderThatBelongsToAnotherCustomer(): void
    {
        $controller = $this->controller(order: $this->order(['customer' => 99]));
        $this->cancelOrder->expects($this->never())->method('execute');

        $controller->execute();

        $this->assertSame(404, $this->code);
        $this->assertFalse($this->data['success']);
    }

    public function testRefusesAGuestOrderEvenThoughItHasNoCustomer(): void
    {
        $controller = $this->controller(order: $this->order(['customer' => null]));
        $this->cancelOrder->expects($this->never())->method('execute');

        $controller->execute();

        $this->assertSame(404, $this->code);
    }

    public function testAnswersAnUnknownOrderLikeSomebodyElsesOrder(): void
    {
        $controller = $this->controller(['order_id' => '43', 'reason' => 'Placed by mistake']);
        $this->cancelOrder->expects($this->never())->method('execute');

        $controller->execute();

        $this->assertSame(404, $this->code);
    }

    public function testRefusesAVisitorWhoIsNotSignedIn(): void
    {
        $controller = $this->controller(loggedIn: false);
        $this->cancelOrder->expects($this->never())->method('execute');

        $controller->execute();

        $this->assertSame(401, $this->code);
    }

    public function testRefusesWhenTheStoreDisabledCancellation(): void
    {
        $controller = $this->controller(enabled: false);
        $this->cancelOrder->expects($this->never())->method('execute');

        $controller->execute();

        $this->assertSame(403, $this->code);
    }

    public function testRefusesAnOrderTheCoreSaysCannotBeCancelled(): void
    {
        $controller = $this->controller(cancellable: false);
        $this->cancelOrder->expects($this->never())->method('execute');

        $controller->execute();

        $this->assertSame(409, $this->code);
        $this->assertSame('Order already closed, complete, cancelled or on hold', $this->data['message']);
    }

    public function testRefusesAnOrderWithShippedItems(): void
    {
        $controller = $this->controller(order: $this->order(['shipped' => true]));
        $this->cancelOrder->expects($this->never())->method('execute');

        $controller->execute();

        $this->assertSame(409, $this->code);
    }

    public function testReportsWhatTheCancellationServiceRefused(): void
    {
        $controller = $this->controller();
        $this->cancelOrder->method('execute')->willThrowException(
            new LocalizedException(new Phrase('The refund failed.'))
        );

        $controller->execute();

        $this->assertSame(409, $this->code);
        $this->assertSame(['success' => false, 'message' => 'The refund failed.'], $this->data);
    }

    public static function malformedRequests(): array
    {
        return [
            'no order' => [['reason' => 'Placed by mistake']],
            'an order that is not a number' => [['order_id' => '42abc', 'reason' => 'Placed by mistake']],
            'an order as an array' => [['order_id' => ['42'], 'reason' => 'Placed by mistake']],
            'no reason' => [['order_id' => '42']],
            'a blank reason' => [['order_id' => '42', 'reason' => '   ']],
        ];
    }

    #[DataProvider('malformedRequests')]
    public function testRefusesAMalformedRequestBeforeLoadingAnyOrder(array $params): void
    {
        $controller = $this->controller($params);
        $this->cancelOrder->expects($this->never())->method('execute');

        $controller->execute();

        $this->assertSame(400, $this->code);
    }

    public function testTheFormKeyDecidesWhetherTheRequestIsGenuine(): void
    {
        $request = $this->createStub(RequestInterface::class);
        $validator = $this->createMock(FormKeyValidator::class);
        $validator->expects($this->exactly(2))->method('validate')->with($request)->willReturnOnConsecutiveCalls(true, false);
        $this->formKeyValidator = $validator;
        $controller = $this->controller();

        $this->assertTrue($controller->validateForCsrf($request));
        $this->assertFalse($controller->validateForCsrf($request));
    }

    public function testAForgedRequestIsAnsweredWithAJsonRefusal(): void
    {
        $controller = $this->controller();
        $this->cancelOrder->expects($this->never())->method('execute');

        $exception = $controller->createCsrfValidationException($this->createStub(RequestInterface::class));

        $this->assertInstanceOf(InvalidRequestException::class, $exception);
        $this->assertInstanceOf(Json::class, $exception->getReplaceResult());
        $this->assertSame(403, $this->code);
        $this->assertFalse($this->data['success']);
    }
}
