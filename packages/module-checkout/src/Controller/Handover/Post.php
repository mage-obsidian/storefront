<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\Controller\Handover;

use Magento\Framework\App\Action\HttpGetActionInterface;
use Magento\Framework\Controller\Result\RedirectFactory;
use Magento\Framework\Controller\ResultInterface;
use Magento\Framework\View\Result\PageFactory;
use MageObsidian\Checkout\Controller\Onepage\Handover;
use MageObsidian\Checkout\Model\Handover\FormActionPolicy;
use MageObsidian\Checkout\Model\PlaceRedirect;
use MageObsidian\Checkout\ViewModel\HandoverPost;

/**
 * Hands the shopper to a gateway that wants a POST rather than a redirect.
 *
 * The page carries no script at all: the form targets an action the page's own
 * form-action policy allows, and the shopper submits it with a visible button.
 */
class Post implements HttpGetActionInterface
{
    /**
     * @param RedirectFactory $redirectFactory
     * @param PageFactory $pageFactory
     * @param PlaceRedirect $placeRedirect
     * @param FormActionPolicy $formActionPolicy
     * @param HandoverPost $handoverPost
     */
    public function __construct(
        private readonly RedirectFactory $redirectFactory,
        private readonly PageFactory $pageFactory,
        private readonly PlaceRedirect $placeRedirect,
        private readonly FormActionPolicy $formActionPolicy,
        private readonly HandoverPost $handoverPost
    ) {
    }

    /**
     * @return ResultInterface
     */
    public function execute(): ResultInterface
    {
        $post = $this->placeRedirect->takePost();
        if ($post === null || !$this->formActionPolicy->allows($post['action'])) {
            return $this->redirectFactory->create()->setPath(Handover::SUCCESS_PATH);
        }

        $this->handoverPost->fill($post['action'], $post['fields']);

        return $this->pageFactory->create();
    }
}
