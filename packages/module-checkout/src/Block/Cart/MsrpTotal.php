<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\Block\Cart;

use Magento\Checkout\Block\Cart\AbstractCart;
use Magento\Framework\View\Element\Template;
use Magento\Framework\View\Element\Template\Context;
use MageObsidian\Checkout\ViewModel\MsrpTotals;

class MsrpTotal extends Template
{
    public function __construct(
        Context $context,
        private readonly MsrpTotals $msrpTotals,
        array $data = []
    ) {
        parent::__construct($context, $data);
    }

    protected function _toHtml()
    {
        $original = $this->getLayout()->getBlock((string)$this->getData('original_block_name'));
        if (!$original instanceof AbstractCart || !$this->msrpTotals->appliesTo($original->getQuote())) {
            return '';
        }

        $original->setTemplate('');

        return parent::_toHtml();
    }
}
