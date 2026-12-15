<?php
/**
 * This file is part of the MageObsidian - GiftMessage project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\GiftMessage\Test\Unit\ViewModel;

use Magento\Framework\DataObject;
use Magento\GiftMessage\Helper\Message as GiftMessageHelper;
use MageObsidian\GiftMessage\Model\EmailContext;
use MageObsidian\GiftMessage\ViewModel\OrderGiftMessage;
use PHPUnit\Framework\TestCase;

/**
 * Gift-message display VM for the order view. We assert it resolves the stored
 * gift_message_id into sender/recipient/message and degrades to empty strings
 * when there is no message.
 */
class OrderGiftMessageTest extends TestCase
{
    protected function setUp(): void
    {
        if (!class_exists(GiftMessageHelper::class)) {
            $this->markTestSkipped('Magento GiftMessage is not available in this runtime.');
        }
    }

    private function helperReturning(?DataObject $message): GiftMessageHelper
    {
        $helper = $this->createMock(GiftMessageHelper::class);
        $helper->method('getGiftMessage')->willReturn($message ?? new DataObject());

        return $helper;
    }

    private function emailContext(bool $isEmail): EmailContext
    {
        $context = $this->createMock(EmailContext::class);
        $context->method('isEmail')->willReturn($isEmail);

        return $context;
    }

    public function testOrderMessageResolvesTheStoredId(): void
    {
        $message = new DataObject(['sender' => 'Jean', 'recipient' => 'Alex', 'message' => 'Enjoy']);
        $view = new OrderGiftMessage($this->helperReturning($message), $this->emailContext(false));

        $order = new DataObject(['gift_message_id' => 5]);

        $this->assertSame(
            ['sender' => 'Jean', 'recipient' => 'Alex', 'message' => 'Enjoy'],
            $view->getOrderMessage($order)
        );
        $this->assertTrue($view->hasOrderMessage($order));
    }

    public function testEmptyWhenNoMessageId(): void
    {
        $view = new OrderGiftMessage($this->helperReturning(new DataObject()), $this->emailContext(false));
        $order = new DataObject(['gift_message_id' => 0]);

        $this->assertSame(['sender' => '', 'recipient' => '', 'message' => ''], $view->getOrderMessage($order));
        $this->assertFalse($view->hasOrderMessage($order));
    }

    public function testItemMessageResolvesTheStoredId(): void
    {
        $message = new DataObject(['sender' => 'Jean', 'recipient' => 'Mom', 'message' => 'For you']);
        $view = new OrderGiftMessage($this->helperReturning($message), $this->emailContext(false));

        $item = new DataObject(['gift_message_id' => 6]);

        $this->assertSame(
            ['sender' => 'Jean', 'recipient' => 'Mom', 'message' => 'For you'],
            $view->getItemMessage($item)
        );
    }

    public function testTheOrderViewIsNullWithoutAMessage(): void
    {
        $view = new OrderGiftMessage($this->helperReturning(new DataObject()), $this->emailContext(true));

        $this->assertNull($view->getOrderMessageView(new DataObject(['gift_message_id' => 0])));
        $this->assertNull($view->getItemMessageView(new DataObject(['gift_message_id' => 0])));
    }

    public function testTheOrderViewInAnEmailStripsMarkupAndSplitsLines(): void
    {
        $message = new DataObject([
            'sender' => '<b>Jean</b>',
            'recipient' => ' Alex ',
            'message' => "Happy <i>birthday</i>\r\n\r\n  Enjoy  ",
        ]);
        $view = new OrderGiftMessage($this->helperReturning($message), $this->emailContext(true));

        $this->assertSame(
            [
                'sender' => 'Jean',
                'recipient' => 'Alex',
                'message' => "Happy birthday\r\n\r\n  Enjoy",
                'lines' => ['Happy birthday', 'Enjoy'],
                'is_email' => true,
            ],
            $view->getOrderMessageView(new DataObject(['gift_message_id' => 5]))
        );
        $this->assertTrue($view->isEmail());
    }

    public function testTheItemViewOutsideAnEmailKeepsTheStoredText(): void
    {
        $message = new DataObject(['sender' => 'Jean', 'recipient' => 'Mom', 'message' => "For\nyou"]);
        $view = new OrderGiftMessage($this->helperReturning($message), $this->emailContext(false));

        $this->assertSame(
            [
                'sender' => 'Jean',
                'recipient' => 'Mom',
                'message' => "For\nyou",
                'lines' => ['For', 'you'],
                'is_email' => false,
            ],
            $view->getItemMessageView(new DataObject(['gift_message_id' => 6]))
        );
        $this->assertFalse($view->isEmail());
    }
}
