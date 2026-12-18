<?php
/**
 * This file is part of the MageObsidian - CloudflareTurnstile project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\CloudflareTurnstile\Test\Unit\Model\Validator;

use Exception;
use Magento\Framework\HTTP\Client\Curl;
use Magento\Framework\HTTP\Client\CurlFactory;
use Magento\Framework\Validation\ValidationResult;
use Magento\Framework\Validation\ValidationResultFactory;
use Magento\ReCaptchaValidationApi\Model\ErrorMessagesProvider;
use Magento\Framework\UrlInterface;
use MageObsidian\CloudflareTurnstile\Model\Validation\AllowedHostnames;
use MageObsidian\CloudflareTurnstile\Model\Validation\TurnstileValidationConfig;
use MageObsidian\CloudflareTurnstile\Model\Validator\TurnstileValidator;
use PHPUnit\Framework\MockObject\MockObject;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

class TurnstileValidatorTest extends TestCase
{
    private LoggerInterface&MockObject $logger;

    protected function setUp(): void
    {
        $this->logger = $this->createMock(LoggerInterface::class);
    }

    public function testAcceptsATokenCloudflareConfirms(): void
    {
        $curl = $this->curl(200, '{"success":true,"error-codes":[],"hostname":"shop.example"}');
        $curl->expects($this->once())
            ->method('post')
            ->with(
                'https://challenges.cloudflare.com/turnstile/v0/siteverify',
                ['secret' => 'secret', 'response' => 'token', 'remoteip' => '203.0.113.9']
            );
        $this->logger->expects($this->never())->method('error');

        $result = $this->validator($curl)->isValid('token', $this->config());

        $this->assertTrue($result->isValid());
        $this->assertSame([], $result->getErrors());
    }

    public function testBoundsHowLongTheVerificationMayBlockACheckout(): void
    {
        $curl = $this->curl(200, '{"success":true,"hostname":"shop.example"}');
        $curl->expects($this->once())->method('setTimeout')->with(5);
        $curl->expects($this->once())->method('setOption')->with(CURLOPT_CONNECTTIMEOUT, 3);

        $this->validator($curl)->isValid('token', $this->config());
    }

    public function testLeavesTheVisitorAddressOutWhenItIsUnknown(): void
    {
        $curl = $this->curl(200, '{"success":true,"hostname":"shop.example"}');
        $curl->expects($this->once())
            ->method('post')
            ->with($this->anything(), ['secret' => 'secret', 'response' => 'token']);

        $this->validator($curl)->isValid('token', $this->config(remoteIp: ''));
    }

    public function testTrimsTheToken(): void
    {
        $curl = $this->curl(200, '{"success":true,"hostname":"shop.example"}');
        $curl->expects($this->once())
            ->method('post')
            ->with($this->anything(), $this->callback(static fn (array $parameters): bool => $parameters['response'] === 'token'));

        $this->validator($curl)->isValid("  token\n", $this->config());
    }

    public function testRejectsAMissingTokenWithoutCallingCloudflare(): void
    {
        $curl = $this->createMock(Curl::class);
        $curl->expects($this->never())->method('post');
        $this->logger->expects($this->never())->method('error');

        $result = $this->validator($curl)->isValid('   ', $this->config());

        $this->assertFalse($result->isValid());
        $this->assertSame(['missing-input-response'], array_keys($result->getErrors()));
    }

    public function testRejectsATokenLongerThanCloudflareIssues(): void
    {
        $curl = $this->createMock(Curl::class);
        $curl->expects($this->never())->method('post');

        $result = $this->validator($curl)->isValid(str_repeat('a', 2049), $this->config());

        $this->assertSame(['invalid-input-response'], array_keys($result->getErrors()));
    }

    public function testAcceptsATokenOfTheMaximumLength(): void
    {
        $curl = $this->curl(200, '{"success":true,"hostname":"shop.example"}');
        $curl->expects($this->once())->method('post');

        $this->assertTrue($this->validator($curl)->isValid(str_repeat('a', 2048), $this->config())->isValid());
    }

    public function testFailsAndLogsWhenNoSecretIsConfigured(): void
    {
        $curl = $this->createMock(Curl::class);
        $curl->expects($this->never())->method('post');
        $this->logger->expects($this->once())->method('error')->with($this->stringContains('secret key is not configured'));

        $result = $this->validator($curl)->isValid('token', $this->config(secret: ''));

        $this->assertSame(['missing-input-secret'], array_keys($result->getErrors()));
    }

    public function testReportsAnExpiredOrReusedTokenAsTheShoppersMistake(): void
    {
        $curl = $this->curl(200, '{"success":false,"error-codes":["timeout-or-duplicate"]}');
        $this->logger->expects($this->never())->method('error');

        $result = $this->validator($curl)->isValid('token', $this->config());

        $this->assertFalse($result->isValid());
        $this->assertSame(['timeout-or-duplicate'], array_keys($result->getErrors()));
    }

    public function testReportsAnInvalidTokenAsTheShoppersMistake(): void
    {
        $curl = $this->curl(200, '{"success":false,"error-codes":["invalid-input-response"]}');
        $this->logger->expects($this->never())->method('error');

        $result = $this->validator($curl)->isValid('token', $this->config());

        $this->assertSame(['invalid-input-response'], array_keys($result->getErrors()));
    }

    public function testReportsEveryCodeCloudflareReturns(): void
    {
        $curl = $this->curl(200, '{"success":false,"error-codes":["invalid-input-response","timeout-or-duplicate"]}');

        $result = $this->validator($curl)->isValid('token', $this->config());

        $this->assertSame(['invalid-input-response', 'timeout-or-duplicate'], array_keys($result->getErrors()));
    }

    public function testLogsTheCodesThatMeanTheStoreIsMisconfigured(): void
    {
        $curl = $this->curl(200, '{"success":false,"error-codes":["invalid-input-secret"]}');
        $this->logger->expects($this->once())
            ->method('error')
            ->with($this->stringContains('rejected the request'), ['error-codes' => ['invalid-input-secret']]);

        $result = $this->validator($curl)->isValid('token', $this->config());

        $this->assertFalse($result->isValid());
        $this->assertSame(['invalid-input-secret'], array_keys($result->getErrors()));
    }

    public function testNeverLogsTheSecretOrTheToken(): void
    {
        $curl = $this->curl(200, '{"success":false,"error-codes":["bad-request"]}');
        $logged = [];
        $this->logger->method('error')->willReturnCallback(
            static function (string $message, array $context = []) use (&$logged): void {
                $logged[] = $message . json_encode($context);
            }
        );

        $this->validator($curl)->isValid('visitor-token', $this->config(secret: 'the-secret'));

        $this->assertNotEmpty($logged);
        foreach ($logged as $line) {
            $this->assertStringNotContainsString('the-secret', $line);
            $this->assertStringNotContainsString('visitor-token', $line);
        }
    }

    public function testFailsWithAnUnknownErrorWhenCloudflareGivesNoCode(): void
    {
        $curl = $this->curl(200, '{"success":false}');
        $this->logger->expects($this->once())->method('error');

        $result = $this->validator($curl)->isValid('token', $this->config());

        $this->assertSame(['unknown-error'], array_keys($result->getErrors()));
    }

    public function testTreatsATimeoutAsAFailureAndLogsWhy(): void
    {
        $curl = $this->createMock(Curl::class);
        $curl->method('post')->willThrowException(new Exception('Operation timed out after 5001 milliseconds'));
        $this->logger->expects($this->once())
            ->method('error')
            ->with($this->stringContains('could not be reached'), ['reason' => 'Operation timed out after 5001 milliseconds']);

        $result = $this->validator($curl)->isValid('token', $this->config());

        $this->assertFalse($result->isValid());
        $this->assertSame(['connection-failed'], array_keys($result->getErrors()));
    }

    public function testTreatsAnUnexpectedStatusAsAFailureAndLogsIt(): void
    {
        $curl = $this->curl(503, '<html>Service Unavailable</html>');
        $this->logger->expects($this->once())->method('error')->with($this->anything(), ['status' => 503]);

        $result = $this->validator($curl)->isValid('token', $this->config());

        $this->assertFalse($result->isValid());
        $this->assertSame(['bad-response'], array_keys($result->getErrors()));
    }

    public function testTreatsAnAnswerThatIsNotJsonAsAFailureAndLogsIt(): void
    {
        $curl = $this->curl(200, 'not json');
        $this->logger->expects($this->once())->method('error')->with($this->stringContains('invalid JSON'));

        $result = $this->validator($curl)->isValid('token', $this->config());

        $this->assertFalse($result->isValid());
        $this->assertSame(['invalid-json'], array_keys($result->getErrors()));
    }

    public function testDoesNotTrustASuccessThatIsNotExactlyTrue(): void
    {
        $curl = $this->curl(200, '{"success":"true","hostname":"shop.example"}');

        $this->assertFalse($this->validator($curl)->isValid('token', $this->config())->isValid());
    }

    public function testExplainsEachFailureWithTheMessageTheCoreFrameworkKnows(): void
    {
        $curl = $this->curl(200, '{"success":false,"error-codes":["timeout-or-duplicate"]}');

        $result = $this->validator($curl)->isValid('token', $this->config());

        $this->assertSame(
            ['timeout-or-duplicate' => 'The response is no longer valid.'],
            $result->getErrors()
        );
    }

    public function testRejectsATokenIssuedForAnotherHostname(): void
    {
        $curl = $this->curl(200, '{"success":true,"hostname":"evil.example"}');
        $this->logger->expects($this->once())
            ->method('error')
            ->with(
                $this->stringContains('another hostname'),
                ['expected' => ['shop.example', 'secure.shop.example'], 'received' => 'evil.example']
            );

        $result = $this->validator($curl)->isValid('token', $this->config());

        $this->assertFalse($result->isValid());
        $this->assertSame(['hostname-mismatch'], array_keys($result->getErrors()));
    }

    public function testAcceptsEitherTheSecureOrTheUnsecureHostOfTheStoreView(): void
    {
        foreach (['shop.example', 'secure.shop.example', 'SHOP.Example'] as $hostname) {
            $curl = $this->curl(200, '{"success":true,"hostname":"' . $hostname . '"}');

            $this->assertTrue($this->validator($curl)->isValid('token', $this->config())->isValid(), $hostname);
        }
    }

    public function testRejectsASuccessThatNamesNoHostname(): void
    {
        $curl = $this->curl(200, '{"success":true}');

        $result = $this->validator($curl)->isValid('token', $this->config());

        $this->assertSame(['hostname-mismatch'], array_keys($result->getErrors()));
    }

    public function testRejectsEveryHostnameWhenTheStoreViewHostsCannotBeDetermined(): void
    {
        $curl = $this->curl(200, '{"success":true,"hostname":"shop.example"}');
        $this->logger->expects($this->once())->method('error')->with($this->anything(), ['expected' => [], 'received' => 'shop.example']);

        $result = $this->validator($curl, hosts: [])->isValid('token', $this->config());

        $this->assertSame(['hostname-mismatch'], array_keys($result->getErrors()));
    }

    public function testRejectsATokenIssuedForAnotherForm(): void
    {
        $curl = $this->curl(200, '{"success":true,"hostname":"shop.example","action":"contact"}');
        $this->logger->expects($this->once())
            ->method('error')
            ->with($this->stringContains('another form'), ['expected' => 'customer_login', 'received' => 'contact']);

        $result = $this->validator($curl)->isValid('token', $this->config()->withExpectedAction('customer_login'));

        $this->assertFalse($result->isValid());
        $this->assertSame(['action-mismatch'], array_keys($result->getErrors()));
    }

    public function testRejectsATokenThatCarriesNoAction(): void
    {
        $curl = $this->curl(200, '{"success":true,"hostname":"shop.example"}');

        $result = $this->validator($curl)->isValid('token', $this->config()->withExpectedAction('customer_login'));

        $this->assertSame(['action-mismatch'], array_keys($result->getErrors()));
    }

    public function testAcceptsATokenIssuedForTheFormBeingSubmitted(): void
    {
        $curl = $this->curl(200, '{"success":true,"hostname":"shop.example","action":"customer_login"}');
        $this->logger->expects($this->never())->method('error');

        $this->assertTrue(
            $this->validator($curl)->isValid('token', $this->config()->withExpectedAction('customer_login'))->isValid()
        );
    }

    public function testReportsBothMismatchesWhenBothApply(): void
    {
        $curl = $this->curl(200, '{"success":true,"hostname":"evil.example","action":"contact"}');

        $result = $this->validator($curl)->isValid('token', $this->config()->withExpectedAction('customer_login'));

        $this->assertSame(['hostname-mismatch', 'action-mismatch'], array_keys($result->getErrors()));
    }

    public function testChecksNeitherWhenCloudflareRejectsTheToken(): void
    {
        $curl = $this->curl(200, '{"success":false,"error-codes":["invalid-input-response"],"hostname":"evil.example"}');

        $result = $this->validator($curl)->isValid('token', $this->config()->withExpectedAction('contact'));

        $this->assertSame(['invalid-input-response'], array_keys($result->getErrors()));
    }

    private function config(string $secret = 'secret', string $remoteIp = '203.0.113.9'): TurnstileValidationConfig
    {
        return new TurnstileValidationConfig($secret, $remoteIp, 'failed');
    }

    private function curl(int $status, string $body): Curl&MockObject
    {
        $curl = $this->createMock(Curl::class);
        $curl->method('getStatus')->willReturn($status);
        $curl->method('getBody')->willReturn($body);

        return $curl;
    }

    /**
     * @param string[] $hosts
     */
    private function validator(Curl $curl, array $hosts = ['https://shop.example/', 'https://secure.shop.example/']): TurnstileValidator
    {
        $urlBuilder = $this->createStub(UrlInterface::class);
        $urlBuilder->method('getBaseUrl')->willReturnCallback(
            static fn (array $params): string => $hosts[(int)$params['_secure']] ?? ''
        );
        $curlFactory = $this->createMock(CurlFactory::class);
        $curlFactory->method('create')->willReturn($curl);
        $resultFactory = $this->createMock(ValidationResultFactory::class);
        $resultFactory->method('create')->willReturnCallback(
            static fn (array $data): ValidationResult => new ValidationResult($data['errors'])
        );
        $messages = new ErrorMessagesProvider(['timeout-or-duplicate' => 'The response is no longer valid.']);

        return new TurnstileValidator($curlFactory, $resultFactory, $messages, $this->logger, new AllowedHostnames($urlBuilder));
    }
}
