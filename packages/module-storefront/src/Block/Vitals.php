<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Block;

use Magento\Framework\View\Element\AbstractBlock;
use Magento\Framework\View\Element\Context;
use Magento\Framework\View\Helper\SecureHtmlRenderer;
use MageObsidian\ModernFrontend\ViewModel\ViteResolver;
use MageObsidian\Storefront\ViewModel\Vitals as VitalsViewModel;

class Vitals extends AbstractBlock
{
    private const string ASSET = 'MageObsidian_Storefront::js/vitals';

    public function __construct(
        Context $context,
        private readonly VitalsViewModel $vitals,
        private readonly ViteResolver $viteResolver,
        private readonly SecureHtmlRenderer $secureRenderer,
        array $data = []
    ) {
        parent::__construct($context, $data);
    }

    protected function _toHtml(): string
    {
        if (!$this->vitals->isEnabled() || $this->vitals->getSampleRate() === 0) {
            return '';
        }

        return $this->secureRenderer->renderTag(
            'script',
            ['type' => 'application/json', 'data-vitals-config' => 'true'],
            $this->vitals->getConfigJson(),
            false
        ) . $this->secureRenderer->renderTag(
            'script',
            [
                'type' => 'module',
                'src' => $this->viteResolver->getViteFileUrl(self::ASSET),
                'fetchpriority' => 'low',
            ] + $this->viteResolver->getIntegrityAttributes(self::ASSET),
            '',
            false
        );
    }
}
