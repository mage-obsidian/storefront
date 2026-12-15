<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Plugin\PageBuilder;

use Magento\Framework\Filter\Template;
use MageObsidian\ModernFrontend\Service\Theme\ObsidianThemeDetector;
use MageObsidian\Storefront\Model\PageBuilder\Enhancer;
use MageObsidian\Storefront\Model\PageBuilder\HistoryBackLink;
use MageObsidian\Storefront\Model\PageBuilder\ImageDimensions;
use MageObsidian\Storefront\Model\PageBuilder\MapProvider;
use MageObsidian\Storefront\Model\PageBuilder\StyleBlock;

/**
 * Hooks the filter every piece of authored content passes through — a CMS page,
 * a CMS block, a product or category description, a widget — rather than any one
 * of their blocks, so Page Builder content is treated the same wherever a
 * merchant put it.
 *
 * Sorted after Page Builder's own plugin on the same method: it is the one that
 * produces the markup this rewrites. Two things happen here — the author's
 * stylesheet is handed to the platform so the policy does not drop it, and the
 * behaviour the interactive content types need is pulled in beside them.
 */
class SecureAuthoredStyles
{
    /**
     * @param StyleBlock $styleBlock
     * @param Enhancer $enhancer
     * @param ImageDimensions $imageDimensions
     * @param MapProvider $mapProvider
     * @param ObsidianThemeDetector $themeDetector
     */
    private readonly HistoryBackLink $historyBackLink;

    public function __construct(
        private readonly StyleBlock $styleBlock,
        private readonly Enhancer $enhancer,
        private readonly ImageDimensions $imageDimensions,
        private readonly MapProvider $mapProvider,
        private readonly ObsidianThemeDetector $themeDetector,
        ?HistoryBackLink $historyBackLink = null
    ) {
        $this->historyBackLink = $historyBackLink ?? new HistoryBackLink();
    }

    /**
     * @param Template $subject
     * @param string $result
     *
     * @return string
     * @SuppressWarnings(PHPMD.UnusedFormalParameter)
     */
    public function afterFilter(Template $subject, $result): string
    {
        if (!$this->themeDetector->isActive()) {
            return (string)$result;
        }

        return $this->enhancer->enhance(
            $this->historyBackLink->rewrite(
                $this->mapProvider->inject(
                    $this->imageDimensions->inject($this->styleBlock->rewrite((string)$result))
                )
            )
        );
    }
}
