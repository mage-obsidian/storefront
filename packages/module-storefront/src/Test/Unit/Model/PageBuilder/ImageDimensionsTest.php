<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Test\Unit\Model\PageBuilder;

use Magento\Framework\App\Cache\Type\Block as BlockCache;
use Magento\Framework\Filesystem;
use Magento\Framework\Filesystem\Directory\ReadInterface;
use Magento\Framework\Serialize\Serializer\Json;
use MageObsidian\Storefront\Model\Cache\BlockCacheGuard;
use MageObsidian\Storefront\Model\PageBuilder\ImageDimensions;
use PHPUnit\Framework\TestCase;

class ImageDimensionsTest extends TestCase
{
    private string $file = '';

    protected function setUp(): void
    {
        $this->file = tempnam(sys_get_temp_dir(), 'obsidian') . '.png';
        $image = imagecreatetruecolor(320, 180);
        imagepng($image, $this->file);
    }

    protected function tearDown(): void
    {
        if ($this->file !== '' && is_file($this->file)) {
            unlink($this->file);
        }
    }

    public function testGivesAPageBuilderImageItsOwnDimensions(): void
    {
        $html = '<img class="pagebuilder-mobile-hidden" src="https://shop.test/media/wysiwyg/hero.png" '
            . 'alt="" data-element="desktop_image">';

        $injected = $this->dimensions()->inject($html);

        $this->assertStringContainsString('width="320"', $injected);
        $this->assertStringContainsString('height="180"', $injected);
    }

    public function testLeavesAnImageThatAlreadyDeclaresThemAlone(): void
    {
        $html = '<img src="https://shop.test/media/wysiwyg/hero.png" width="10" height="10" data-element="desktop_image">';

        $this->assertSame($html, $this->dimensions()->inject($html));
    }

    public function testLeavesAnImageThatIsNotPageBuilderAlone(): void
    {
        $html = '<img src="https://shop.test/media/wysiwyg/hero.png" alt="">';

        $this->assertSame($html, $this->dimensions()->inject($html));
    }

    public function testLeavesTheOutputAloneWhenTheFileIsNotThere(): void
    {
        $html = '<img src="https://shop.test/media/wysiwyg/gone.png" data-element="desktop_image">';

        $this->assertSame($html, $this->dimensions(false)->inject($html));
    }

    public function testLeavesASourceOutsideTheMediaDirectoryAlone(): void
    {
        $html = '<img src="https://elsewhere.test/assets/hero.png" data-element="desktop_image">';

        $this->assertSame($html, $this->dimensions()->inject($html));
    }

    public function testRefusesASourceThatClimbsOutOfTheMediaDirectory(): void
    {
        $html = '<img src="https://shop.test/media/../../app/etc/env.php" data-element="desktop_image">';

        $this->assertSame($html, $this->dimensions()->inject($html));
    }

    public function testReadsEachFileOnceHoweverOftenItAppears(): void
    {
        $one = '<img src="https://shop.test/media/wysiwyg/hero.png" data-element="desktop_image">';
        $media = $this->createMock(ReadInterface::class);
        $media->method('isExist')->willReturn(true);
        $media->expects($this->once())->method('getAbsolutePath')->willReturn($this->file);

        $filesystem = $this->createMock(Filesystem::class);
        $filesystem->method('getDirectoryRead')->willReturn($media);

        $injected = (new ImageDimensions($filesystem))->inject($one . $one . $one);

        $this->assertSame(3, substr_count($injected, 'width="320"'));
    }

    public function testLeavesContentWithNoImagesAlone(): void
    {
        $html = '<div data-content-type="text"><p>Words</p></div>';

        $this->assertSame($html, $this->dimensions()->inject($html));
    }

    public function testReadsAndWritesProbedDimensionsInBlockCacheWhenEnabled(): void
    {
        $html = '<img src="https://shop.test/media/wysiwyg/hero.png" data-element="desktop_image">';
        $serializer = new Json();
        $expectedKey = 'mageobsidian_image_dimensions_' . sha1('wysiwyg/hero.png');

        $media = $this->createMock(ReadInterface::class);
        $media->expects($this->once())->method('isExist')->willReturn(true);
        $media->expects($this->once())->method('getAbsolutePath')->willReturn($this->file);
        $filesystem = $this->createMock(Filesystem::class);
        $filesystem->method('getDirectoryRead')->willReturn($media);

        $cache = $this->createMock(BlockCache::class);
        $cache->expects($this->exactly(2))
            ->method('load')
            ->with($expectedKey)
            ->willReturnOnConsecutiveCalls(false, $serializer->serialize([640, 360]));
        $cache->expects($this->once())
            ->method('save')
            ->with($serializer->serialize([320, 180]), $expectedKey, [], 86400);

        $guard = $this->createStub(BlockCacheGuard::class);
        $guard->method('isEnabled')->willReturn(true);

        $first = (new ImageDimensions($filesystem, $cache, $serializer, 86400, $guard))->inject($html);
        $second = (new ImageDimensions($filesystem, $cache, $serializer, 86400, $guard))->inject($html);

        $this->assertStringContainsString('width="320" height="180"', $first);
        $this->assertStringContainsString('width="640" height="360"', $second);
    }

    private function dimensions(bool $exists = true): ImageDimensions
    {
        $media = $this->createMock(ReadInterface::class);
        $media->method('isExist')->willReturn($exists);
        $media->method('getAbsolutePath')->willReturn($this->file);

        $filesystem = $this->createMock(Filesystem::class);
        $filesystem->method('getDirectoryRead')->willReturn($media);

        return new ImageDimensions($filesystem);
    }
}
