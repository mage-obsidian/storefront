<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */

declare(strict_types=1);

namespace MageObsidian\Checkout\Controller\Onepage;

use Magento\Framework\App\Action\HttpGetActionInterface;
use Magento\Framework\Controller\Result\Redirect;
use Magento\Framework\Controller\Result\RedirectFactory;
use MageObsidian\Checkout\Model\Handover\RedirectPolicy;
use MageObsidian\Checkout\Model\PlaceRedirect;

/**
 * The one place the island sends a shopper after the order is placed.
 *
 * Only the server knows whether the payment method wants them somewhere else
 * first, so the island navigates here and this decides: the gateway when one
 * asked for it, the success page otherwise. Without it a method whose flow
 * continues off-site lands the shopper on the success page with the payment
 * untaken.
 */
class Handover implements HttpGetActionInterface
{
    public const string SUCCESS_PATH = 'checkout/onepage/success';

    public const string POST_PATH = 'mage-obsidian-checkout/handover/post';

    /**
     * @param RedirectFactory $redirectFactory
     * @param PlaceRedirect $placeRedirect
     * @param RedirectPolicy $redirectPolicy
     */
    public function __construct(
        private readonly RedirectFactory $redirectFactory,
        private readonly PlaceRedirect $placeRedirect,
        private readonly RedirectPolicy $redirectPolicy
    ) {
    }

    /**
     * @return Redirect
     */
    public function execute(): Redirect
    {
        $redirect = $this->redirectFactory->create();
        if ($this->placeRedirect->hasPost()) {
            return $redirect->setPath(self::POST_PATH);
        }

        $url = $this->placeRedirect->take();

        return $url !== '' && $this->redirectPolicy->allows($url)
            ? $redirect->setUrl($url)
            : $redirect->setPath(self::SUCCESS_PATH);
    }
}
