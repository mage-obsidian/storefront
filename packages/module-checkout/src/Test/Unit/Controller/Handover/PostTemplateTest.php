<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\Test\Unit\Controller\Handover;

use DOMDocument;
use DOMXPath;
use MageObsidian\Checkout\ViewModel\HandoverPost;
use PHPUnit\Framework\TestCase;
use Twig\Environment;
use Twig\Loader\ArrayLoader;
use Twig\TwigFunction;

class PostTemplateTest extends TestCase
{
    private const string TEMPLATE = __DIR__ . '/../../../../view/frontend/templates/handover/post.twig';

    private function render(string $action, array $fields): string
    {
        $view = new HandoverPost();
        $view->fill($action, $fields);
        $environment = new Environment(
            new ArrayLoader(['post' => (string)file_get_contents(self::TEMPLATE)]),
            ['cache' => false, 'autoescape' => 'html', 'strict_variables' => true]
        );
        $environment->addFunction(new TwigFunction('__', static fn (string $text): string => $text));

        return $environment->render('post', ['block' => new class ($view) {
            public function __construct(private readonly HandoverPost $view)
            {
            }

            public function getHandover(): HandoverPost
            {
                return $this->view;
            }
        }]);
    }

    private function xpath(string $html): DOMXPath
    {
        $document = new DOMDocument();
        $document->loadHTML('<?xml encoding="utf-8"?>' . $html, LIBXML_NOERROR | LIBXML_NOWARNING);

        return new DOMXPath($document);
    }

    public function testThePageCarriesNoScriptAtAll(): void
    {
        $html = $this->render('https://pay.gateway.test/hosted', ['token' => 'abc']);
        $xpath = $this->xpath($html);

        $this->assertSame(0, $xpath->query('//script')->length);
        $this->assertSame(0, $xpath->query('//*[@*[starts-with(name(), "on")]]')->length);
        $this->assertSame(0, $xpath->query('//*[@style]')->length);
        $this->assertStringNotContainsString('javascript:', strtolower($html));
    }

    public function testTheFormPostsToTheValidatedActionWithAVisibleSubmitButton(): void
    {
        $xpath = $this->xpath($this->render('https://pay.gateway.test/hosted', ['token' => 'abc']));

        $form = $xpath->query('//form[@data-handover-form]');
        $this->assertSame(1, $form->length);
        $this->assertSame('post', strtolower($form->item(0)->attributes->getNamedItem('method')->nodeValue));
        $this->assertSame('https://pay.gateway.test/hosted', $form->item(0)->attributes->getNamedItem('action')->nodeValue);

        $button = $xpath->query('//form//button[@type="submit" and not(@hidden)]');
        $this->assertSame(1, $button->length);
        $this->assertNotSame('', trim($button->item(0)->textContent));
    }

    public function testEveryFieldBecomesAHiddenInput(): void
    {
        $xpath = $this->xpath($this->render('https://pay.gateway.test/hosted', ['token' => 'abc', 'amount' => '12.50']));

        $this->assertSame('abc', $xpath->query('//input[@type="hidden" and @name="token"]/@value')->item(0)->nodeValue);
        $this->assertSame('12.50', $xpath->query('//input[@type="hidden" and @name="amount"]/@value')->item(0)->nodeValue);
    }

    public function testValuesAreEscapedSoTheyCannotBreakOutOfTheirAttribute(): void
    {
        $html = $this->render('https://pay.gateway.test/hosted', ['note' => '"><script>alert(1)</script>']);

        $this->assertSame(0, $this->xpath($html)->query('//script')->length);
        $this->assertStringNotContainsString('<script', $html);
    }
}
