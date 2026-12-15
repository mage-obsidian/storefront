<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\Test\Unit\Controller\Handover;

use Magento\Framework\Controller\Result\Redirect;
use Magento\Framework\Controller\Result\RedirectFactory;
use Magento\Framework\View\Result\Page;
use Magento\Framework\View\Result\PageFactory;
use MageObsidian\Checkout\Controller\Handover\Post;
use MageObsidian\Checkout\Model\Handover\FormActionPolicy;
use MageObsidian\Checkout\Model\PlaceRedirect;
use MageObsidian\Checkout\ViewModel\HandoverPost;
use PHPUnit\Framework\TestCase;

class PostTest extends TestCase
{
    private function post(?array $remembered, bool $allowed, Redirect $redirect, Page $page, HandoverPost $view): Post
    {
        $redirects = $this->createStub(RedirectFactory::class);
        $redirects->method('create')->willReturn($redirect);
        $pages = $this->createStub(PageFactory::class);
        $pages->method('create')->willReturn($page);
        $placeRedirect = $this->createStub(PlaceRedirect::class);
        $placeRedirect->method('takePost')->willReturn($remembered);
        $policy = $this->createStub(FormActionPolicy::class);
        $policy->method('allows')->willReturn($allowed);

        return new Post($redirects, $pages, $placeRedirect, $policy, $view);
    }

    public function testAnAllowedFormRendersThePageAndFillsItsViewModel(): void
    {
        $redirect = $this->createMock(Redirect::class);
        $redirect->expects($this->never())->method('setPath');
        $page = $this->createStub(Page::class);
        $view = new HandoverPost();

        $result = $this->post(
            ['action' => 'https://pay.gateway.test/hosted', 'fields' => ['token' => 'abc']],
            true,
            $redirect,
            $page,
            $view
        )->execute();

        $this->assertSame($page, $result);
        $this->assertSame('https://pay.gateway.test/hosted', $view->getAction());
        $this->assertSame(['token' => 'abc'], $view->getFields());
    }

    public function testAFormTheCspDoesNotAllowSendsTheShopperToTheSuccessPage(): void
    {
        $redirect = $this->createMock(Redirect::class);
        $redirect->expects($this->once())->method('setPath')->with('checkout/onepage/success')->willReturnSelf();
        $view = new HandoverPost();

        $result = $this->post(
            ['action' => 'https://evil.test/hosted', 'fields' => ['token' => 'abc']],
            false,
            $redirect,
            $this->createStub(Page::class),
            $view
        )->execute();

        $this->assertSame($redirect, $result);
        $this->assertSame('', $view->getAction());
    }

    public function testWithoutARememberedFormTheShopperGoesToTheSuccessPage(): void
    {
        $redirect = $this->createMock(Redirect::class);
        $redirect->expects($this->once())->method('setPath')->with('checkout/onepage/success')->willReturnSelf();

        $this->post(null, true, $redirect, $this->createStub(Page::class), new HandoverPost())->execute();
    }
}
