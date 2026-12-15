<?php
/**
 * This file is part of the MageObsidian - Catalog project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Catalog\ViewModel;

use Magento\Catalog\Api\Data\ProductInterface;
use Magento\Catalog\Helper\Image as ImageHelper;
use Magento\Catalog\Model\Product;
use Magento\ConfigurableProduct\Model\Product\Type\Configurable;
use Magento\Csp\Model\Collector\DynamicCollector;
use Magento\Csp\Model\Policy\FetchPolicy;
use Magento\Framework\DataObject;
use Magento\Framework\Registry;
use Magento\Framework\View\Element\Block\ArgumentInterface;
use MageObsidian\Catalog\Service\Product\VideoEmbed;
use MageObsidian\Storefront\Api\ImageSourceDecoratorInterface;
use MageObsidian\Storefront\Model\Image\ImageSource;
use Throwable;

/**
 * Media-gallery data for the product detail page, consumed from Twig as
 * `block.getGallery().getImages()`.
 *
 * The core catalog gallery is suppressed with the rest of the module layout, so
 * the PDP renders its own server-side gallery (LCP-friendly, indexable, lazy
 * thumbs). This ViewModel turns the product's media gallery into a flat list of
 * tiles — a large display URL, a thumb URL and the original full-size URL per
 * image — sized through the theme view.xml ids. When a product has no gallery,
 * it degrades to a single base-image tile (the image helper yields the
 * placeholder if even that is missing) so the template always has something to
 * show. The per-variant image swap on configurables is driven client-side from
 * the configurable island; this only owns the initial, crawlable set.
 */
class ProductGallery implements ArgumentInterface
{
    /**
     * Theme view.xml image ids for each gallery role.
     */
    public const array LARGE_WIDTHS = [400, 640, 800, 1000, 1280];

    public const string LARGE_SIZES = '(min-width: 105rem) 608px, (min-width: 64rem) 44vw, 85vw';

    private const LARGE_ID = 'product_page_image_large';
    private const THUMB_ID = 'product_page_image_small';

    private ?array $images = null;

    private ?array $variantVideos = null;

    /**
     * @param Registry $registry
     * @param ImageHelper $imageHelper
     */
    public function __construct(
        private readonly Registry $registry,
        private readonly ImageHelper $imageHelper,
        private readonly VideoEmbed $videoEmbed,
        private readonly DynamicCollector $contentSecurityPolicy,
        private readonly ImageSourceDecoratorInterface $imageDecorator
    ) {
    }

    /**
     * Gallery tiles for the current product.
     *
     * @return array<int, array{large: string, largeSrcset: string, thumb: string, full: string, label: string, isMain: bool}>
     */
    public function getImages(): array
    {
        if ($this->images !== null) {
            return $this->images;
        }

        try {
            $product = $this->registry->registry('current_product');
            if (!$product instanceof ProductInterface) {
                return $this->images = [];
            }

            $images = $this->fromMediaGallery($product);
            $this->allowVideoFrames($images, $this->variantVideosOf($product));

            return $this->images = $images === [] ? $this->fromBaseImage($product) : $images;
        } catch (Throwable) {
            return $this->images = [];
        }
    }

    public function getVariantVideos(): array
    {
        $product = $this->registry->registry('current_product');

        return $product instanceof ProductInterface ? $this->variantVideosOf($product) : [];
    }

    public function getMainImage(): array
    {
        return $this->getImages()[0] ?? [];
    }

    public function getLargeSizes(): string
    {
        return self::LARGE_SIZES;
    }

    /**
     * Build a tile per visible media-gallery image.
     *
     * @param ProductInterface $product
     * @return array<int, array{large: string, largeSrcset: string, thumb: string, full: string, label: string, isMain: bool}>
     */
    private function fromMediaGallery(ProductInterface $product): array
    {
        $gallery = $product->getMediaGalleryImages();
        if ($gallery === null) {
            return [];
        }

        $baseFile = (string)$product->getData('image');
        $tiles = [];
        foreach ($gallery as $image) {
            $video = $this->videoOf($product, $image);
            if ($video === false || (int)$image->getData('disabled') === 1) {
                continue;
            }
            $file = (string)$image->getData('file');
            $large = $this->largeSource($product, $file, $this->scaled($product, self::LARGE_ID, $file));
            $tiles[] = [
                'large' => $large->getSrc(),
                'largeSrcset' => $large->getSrcset(),
                'thumb' => $this->scaled($product, self::THUMB_ID, $file),
                'full' => (string)$image->getData('url'),
                'label' => (string)($image->getData('label') ?: $product->getName()),
                'isMain' => $file === $baseFile,
                'video' => $video,
            ];
        }

        return $tiles;
    }

    private function allowVideoFrames(array $tiles, array $variantVideos): void
    {
        $hasVideo = $variantVideos !== [];
        foreach ($tiles as $tile) {
            $hasVideo = $hasVideo || $tile['video'] !== null;
        }
        if (!$hasVideo) {
            return;
        }

        $this->contentSecurityPolicy->add(new FetchPolicy(
            'frame-src',
            false,
            [VideoEmbed::YOUTUBE_PLAYER_HOST, VideoEmbed::VIMEO_PLAYER_HOST]
        ));
    }

    private function variantVideosOf(ProductInterface $product): array
    {
        if ($this->variantVideos !== null) {
            return $this->variantVideos;
        }

        $this->variantVideos = [];
        if (!$product instanceof Product || $product->getTypeId() !== Configurable::TYPE_CODE) {
            return $this->variantVideos;
        }

        try {
            $type = $product->getTypeInstance();
            if (!$type instanceof Configurable) {
                return $this->variantVideos;
            }
            foreach ($type->getUsedProducts($product) as $child) {
                $gallery = $child->getMediaGalleryImages();
                if ($gallery === null) {
                    continue;
                }
                foreach ($gallery as $image) {
                    $video = $this->videoOf($child, $image);
                    if (is_array($video) && (int)$image->getData('disabled') !== 1) {
                        $this->variantVideos[(int)$child->getId()][(string)$image->getData('video_url')] = $video;
                    }
                }
            }
        } catch (Throwable) {
            $this->variantVideos = [];
        }

        return $this->variantVideos;
    }

    private function videoOf(ProductInterface $product, DataObject $image): array|null|false
    {
        $type = (string)$image->getData('media_type');
        if ($type === 'image') {
            return null;
        }
        if ($type !== 'external-video') {
            return false;
        }

        $resolved = $this->videoEmbed->resolve((string)$image->getData('video_url'));
        if ($resolved === null) {
            return false;
        }

        return $resolved + [
            'title' => (string)($image->getData('video_title') ?: $image->getData('label') ?: $product->getName()),
        ];
    }

    /**
     * Single tile from the base image (or placeholder) when there is no gallery.
     *
     * @param ProductInterface $product
     * @return array<int, array{large: string, largeSrcset: string, thumb: string, full: string, label: string, isMain: bool}>
     */
    private function fromBaseImage(ProductInterface $product): array
    {
        $baseUrl = (string)$this->imageHelper->init($product, self::LARGE_ID)->getUrl();
        if ($baseUrl === '') {
            return [];
        }
        $large = $this->largeSource($product, null, $baseUrl);

        return [[
            'large' => $large->getSrc(),
            'largeSrcset' => $large->getSrcset(),
            'thumb' => (string)$this->imageHelper->init($product, self::THUMB_ID)->getUrl(),
            'full' => $baseUrl,
            'label' => (string)$product->getName(),
            'isMain' => true,
            'video' => null,
        ]];
    }

    /**
     * Resolve a sized URL for one gallery file under the given view.xml id.
     *
     * @param ProductInterface $product
     * @param string $imageId
     * @param string $file
     * @return string
     */
    private function scaled(ProductInterface $product, string $imageId, string $file): string
    {
        return (string)$this->imageHelper->init($product, $imageId)->setImageFile($file)->getUrl();
    }

    private function largeSource(ProductInterface $product, ?string $file, string $src): ImageSource
    {
        $source = new ImageSource($src, $this->candidates($product, $file), self::LARGE_SIZES);

        return $this->imageDecorator->decorate($source);
    }

    private function candidates(ProductInterface $product, ?string $file): array
    {
        $candidates = [];
        foreach (self::LARGE_WIDTHS as $width) {
            $helper = $this->imageHelper->init($product, self::LARGE_ID);
            if ($file !== null) {
                $helper = $helper->setImageFile($file);
            }

            try {
                $url = (string)$helper->resize($width)->getUrl();
            } catch (Throwable) {
                continue;
            }

            if ($url !== '') {
                $candidates[] = ['url' => $url, 'width' => $width];
            }
        }

        return $candidates;
    }
}
