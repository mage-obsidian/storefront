<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Test\Unit\Model\Image;

use MageObsidian\Storefront\Model\Image\ImageSource;
use PHPUnit\Framework\TestCase;

class ImageSourceTest extends TestCase
{
    public function testSerializesWidthDescriptorsAlongsideSizes(): void
    {
        $source = new ImageSource(
            '/a-640.jpg',
            [['url' => '/a-1280.jpg', 'width' => 1280], ['url' => '/a-640.jpg', 'width' => 640]],
            '(min-width: 64rem) 44vw, 85vw'
        );

        $this->assertSame('/a-640.jpg 640w, /a-1280.jpg 1280w', $source->getSrcset());
        $this->assertSame('(min-width: 64rem) 44vw, 85vw', $source->getSizes());
    }

    public function testDropsCandidatesThatAreNotWidthDescriptors(): void
    {
        $source = new ImageSource('/a.jpg', [
            ['url' => '/a-2x.jpg', 'density' => 2],
            ['url' => '/a-0.jpg', 'width' => 0],
            ['url' => '/a-neg.jpg', 'width' => -5],
            ['url' => '/a-str.jpg', 'width' => '400'],
            ['url' => '', 'width' => 300],
            ['url' => '/a-400.jpg', 'width' => 400],
        ], '100vw');

        $this->assertSame([['url' => '/a-400.jpg', 'width' => 400]], $source->getCandidates());
        $this->assertSame('/a-400.jpg 400w', $source->getSrcset());
    }

    public function testRejectsDensityDescriptorsParsedFromAnExistingSrcsetWhenSizesAreSet(): void
    {
        $source = ImageSource::fromSrcset('/a.jpg', '/a-1x.jpg 1x, /a-400.jpg 400w, /a-2x.jpg 2x', '50vw');

        $this->assertSame('/a-400.jpg 400w', $source->getSrcset());
    }

    public function testParsesOnlyWellFormedEntries(): void
    {
        $source = ImageSource::fromSrcset('/a.jpg', ' /a-400.jpg 400w ,/b.jpg,, /c-800.jpg   800w, /d.jpg 12 w');

        $this->assertSame('/a-400.jpg 400w, /c-800.jpg 800w', $source->getSrcset());
    }

    public function testAnEmptySrcsetSerializesToNothing(): void
    {
        $this->assertSame('', (new ImageSource('/a.jpg'))->getSrcset());
        $this->assertSame('', ImageSource::fromSrcset('/a.jpg', '')->getSrcset());
    }

    public function testKeepsTheFirstCandidateOfADuplicatedWidth(): void
    {
        $source = new ImageSource('/a.jpg', [
            ['url' => '/first.jpg', 'width' => 400],
            ['url' => '/second.jpg', 'width' => 400],
        ]);

        $this->assertSame('/first.jpg 400w', $source->getSrcset());
    }

    public function testADecoratorCannotSmuggleSrcsetSizesOrSrcThroughAttributes(): void
    {
        $source = new ImageSource('/a.jpg', [], '50vw', [
            'srcset' => '/a-2x.jpg 2x',
            'SizeS' => '10px',
            'src' => '/evil.jpg',
            'loading' => 'lazy',
            'data-n' => 3,
            'bad' => ['array'],
        ]);

        $this->assertSame(['loading' => 'lazy', 'data-n' => '3'], $source->getAttributes());
        $this->assertSame('50vw', $source->getSizes());
        $this->assertSame('/a.jpg', $source->getSrc());
    }

    public function testWithersReturnNewInstancesAndLeaveTheOriginalAlone(): void
    {
        $source = new ImageSource('/a.jpg', [['url' => '/a-400.jpg', 'width' => 400]], '50vw', ['loading' => 'lazy']);

        $changed = $source->withSrc('/b.jpg')->withSizes('100vw')->withCandidates([['url' => '/b-300.jpg', 'width' => 300]]);

        $this->assertNotSame($source, $changed);
        $this->assertSame('/a.jpg', $source->getSrc());
        $this->assertSame('/a-400.jpg 400w', $source->getSrcset());
        $this->assertSame('/b.jpg', $changed->getSrc());
        $this->assertSame('100vw', $changed->getSizes());
        $this->assertSame('/b-300.jpg 300w', $changed->getSrcset());
        $this->assertSame(['loading' => 'lazy'], $changed->getAttributes());
    }

    public function testWithAttributesMergesAndKeepsTheReservedNamesOut(): void
    {
        $source = (new ImageSource('/a.jpg', [], '', ['loading' => 'lazy']))
            ->withAttributes(['decoding' => 'async', 'srcset' => '/x 2x']);

        $this->assertSame(['decoding' => 'async', 'loading' => 'lazy'], $source->getAttributes());
    }
}
