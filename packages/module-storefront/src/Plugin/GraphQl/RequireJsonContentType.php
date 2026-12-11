<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Plugin\GraphQl;

use Magento\Framework\App\FrontControllerInterface;
use Magento\Framework\App\Request\Http as HttpRequest;
use Magento\Framework\App\RequestInterface;
use Magento\Framework\App\Response\Http as HttpResponse;
use Magento\Framework\App\ResponseInterface;
use Magento\Framework\Controller\Result\JsonFactory;
use MageObsidian\Storefront\Model\Theme\StoreFrontendTheme;

class RequireJsonContentType
{
    public const int STATUS_UNSUPPORTED_MEDIA_TYPE = 415;

    public const string MESSAGE = 'Request content type must be application/json or application/graphql';

    private const array ACCEPTED_MEDIA_TYPES = ['application/json', 'application/graphql'];

    public function __construct(
        private readonly StoreFrontendTheme $storeTheme,
        private readonly JsonFactory $jsonFactory,
        private readonly HttpResponse $httpResponse
    ) {
    }

    public function aroundDispatch(
        FrontControllerInterface $subject,
        callable $proceed,
        RequestInterface $request
    ): ResponseInterface {
        if (!$this->isForbiddenPost($request) || !$this->storeTheme->isObsidian()) {
            return $proceed($request);
        }

        $result = $this->jsonFactory->create();
        $result->setHttpResponseCode(self::STATUS_UNSUPPORTED_MEDIA_TYPE);
        $result->setData([
            'errors' => [
                [
                    'message' => self::MESSAGE,
                    'extensions' => ['category' => 'graphql-input'],
                ],
            ],
        ]);
        $result->renderResult($this->httpResponse);

        return $this->httpResponse;
    }

    private function isForbiddenPost(RequestInterface $request): bool
    {
        if (!$request instanceof HttpRequest || !$request->isPost()) {
            return false;
        }

        return !in_array($this->mediaType($request), self::ACCEPTED_MEDIA_TYPES, true);
    }

    private function mediaType(HttpRequest $request): string
    {
        $header = (string) $request->getHeader('Content-Type');

        return strtolower(trim(explode(';', $header, 2)[0]));
    }
}
