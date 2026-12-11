<?php
/**
 * This file is part of the MageObsidian - Sales project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Sales\Controller\Order;

use Magento\Customer\Model\Session;
use Magento\Framework\App\Action\HttpPostActionInterface;
use Magento\Framework\App\CsrfAwareActionInterface;
use Magento\Framework\App\Request\InvalidRequestException;
use Magento\Framework\App\RequestInterface;
use Magento\Framework\Controller\Result\Json;
use Magento\Framework\Controller\Result\JsonFactory;
use Magento\Framework\Controller\ResultInterface;
use Magento\Framework\Data\Form\FormKey\Validator as FormKeyValidator;
use Magento\Framework\Exception\LocalizedException;
use Magento\Framework\Exception\NoSuchEntityException;
use Magento\OrderCancellation\Model\CancelOrder;
use Magento\OrderCancellation\Model\Config\Config as CancellationConfig;
use Magento\OrderCancellation\Model\CustomerCanCancel;
use Magento\Sales\Api\OrderRepositoryInterface;
use Magento\Sales\Model\Order;
use Psr\Log\LoggerInterface;

class Cancel implements HttpPostActionInterface, CsrfAwareActionInterface
{
    private const string POSITIVE_INTEGER = '/^[1-9][0-9]{0,9}$/';

    public function __construct(
        private readonly RequestInterface $request,
        private readonly JsonFactory $jsonFactory,
        private readonly FormKeyValidator $formKeyValidator,
        private readonly Session $customerSession,
        private readonly OrderRepositoryInterface $orderRepository,
        private readonly CancellationConfig $cancellationConfig,
        private readonly CustomerCanCancel $customerCanCancel,
        private readonly CancelOrder $cancelOrder,
        private readonly LoggerInterface $logger
    ) {
    }

    public function execute(): ResultInterface
    {
        if (!$this->customerSession->isLoggedIn()) {
            return $this->failure(401, __('Sign in to cancel this order.'));
        }

        $orderId = $this->request->getParam('order_id');
        $reason = $this->request->getParam('reason');
        if (!is_string($orderId) || !preg_match(self::POSITIVE_INTEGER, $orderId)
            || !is_string($reason) || trim($reason) === ''
        ) {
            return $this->failure(400, __('Choose a reason to cancel this order.'));
        }

        $order = $this->customerOrder((int)$orderId);
        if ($order === null) {
            return $this->failure(404, __('This order cannot be found.'));
        }

        if (!$this->cancellationConfig->isOrderCancellationEnabledForStore((int)$order->getStoreId())) {
            return $this->failure(403, __('Order cancellation is not enabled for requested store.'));
        }

        if (!$this->customerCanCancel->execute($order)) {
            return $this->failure(409, __('Order already closed, complete, cancelled or on hold'));
        }

        if ($order->hasShipments()) {
            return $this->failure(409, __('Order with one or more items shipped cannot be cancelled'));
        }

        try {
            $this->cancelOrder->execute($order, trim($reason));
        } catch (LocalizedException $exception) {
            return $this->failure(409, __($exception->getMessage()));
        } catch (\Throwable $exception) {
            $this->logger->error($exception);

            return $this->failure(500, __('Unable to cancel the order.'));
        }

        return $this->jsonFactory->create()->setData(['success' => true]);
    }

    public function validateForCsrf(RequestInterface $request): ?bool
    {
        return $this->formKeyValidator->validate($request);
    }

    public function createCsrfValidationException(RequestInterface $request): ?InvalidRequestException
    {
        return new InvalidRequestException(
            $this->failure(403, __('Invalid Form Key. Please refresh the page.'))
        );
    }

    private function customerOrder(int $orderId): ?Order
    {
        $customerId = (int)$this->customerSession->getCustomerId();
        try {
            $order = $this->orderRepository->get($orderId);
        } catch (NoSuchEntityException) {
            return null;
        }

        return $order instanceof Order && $customerId > 0 && (int)$order->getCustomerId() === $customerId
            ? $order
            : null;
    }

    private function failure(int $code, \Stringable|string $message): Json
    {
        return $this->jsonFactory->create()
            ->setHttpResponseCode($code)
            ->setData(['success' => false, 'message' => (string)$message]);
    }
}
