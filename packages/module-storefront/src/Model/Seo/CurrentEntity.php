<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Model\Seo;

use Magento\Cms\Model\Page as CmsPage;
use Magento\Framework\App\ObjectManager;
use Magento\Framework\DataObject;
use Magento\Framework\Registry;
use Throwable;

class CurrentEntity
{
    public const string PRODUCT_KEY = 'current_product';
    public const string CATEGORY_KEY = 'current_category';
    public const string CMS_PAGE_KEY = 'cms_page';

    public function __construct(
        private readonly Registry $registry,
        private readonly ?CmsPage $cmsPage = null
    ) {
    }

    public function getProduct(): ?DataObject
    {
        return $this->fromRegistry(self::PRODUCT_KEY);
    }

    public function getCategory(): ?DataObject
    {
        return $this->fromRegistry(self::CATEGORY_KEY);
    }

    public function getCmsPage(): ?DataObject
    {
        $registered = $this->fromRegistry(self::CMS_PAGE_KEY);
        if ($registered !== null) {
            return $registered;
        }

        $page = $this->resolveCmsPage();
        if ($page === null) {
            return null;
        }

        try {
            return (int)$page->getId() > 0 ? $page : null;
        } catch (Throwable) {
            return null;
        }
    }

    private function resolveCmsPage(): ?CmsPage
    {
        if ($this->cmsPage !== null) {
            return $this->cmsPage;
        }

        try {
            $page = ObjectManager::getInstance()->get(CmsPage::class);
        } catch (Throwable) {
            return null;
        }

        return $page instanceof CmsPage ? $page : null;
    }

    private function fromRegistry(string $key): ?DataObject
    {
        try {
            $value = $this->registry->registry($key);
        } catch (Throwable) {
            return null;
        }

        return $value instanceof DataObject ? $value : null;
    }
}
