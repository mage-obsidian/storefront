<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Plugin\Cms;

use Magento\Framework\App\Response\Http as HttpResponse;
use Magento\Framework\Controller\ResultInterface;
use MageObsidian\ModernFrontend\Controller\Cms\Css;

class MarkDeltaCssNotCacheable
{
    public function afterExecute(Css $subject, ResultInterface|HttpResponse $result): ResultInterface|HttpResponse
    {
        if ($result instanceof HttpResponse) {
            $result->setMetadata('NotCacheable', true);
        }

        return $result;
    }
}
