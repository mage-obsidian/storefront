<?php
/**
 * This file is part of the MageObsidian - CloudflareTurnstile project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\CloudflareTurnstile\Model\Validator;

use Magento\Framework\HTTP\Client\CurlFactory;
use Magento\Framework\Validation\ValidationResult;
use Magento\Framework\Validation\ValidationResultFactory;
use Magento\ReCaptchaValidationApi\Api\Data\ValidationConfigInterface;
use Magento\ReCaptchaValidationApi\Api\ValidatorInterface;
use Magento\ReCaptchaValidationApi\Model\ErrorMessagesProvider;
use MageObsidian\CloudflareTurnstile\Model\Validation\AllowedHostnames;
use MageObsidian\CloudflareTurnstile\Model\Validation\TurnstileValidationConfig;
use Psr\Log\LoggerInterface;
use Throwable;

class TurnstileValidator implements ValidatorInterface
{
    public const string ENDPOINT = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

    public const int TIMEOUT_SECONDS = 5;

    public const int CONNECT_TIMEOUT_SECONDS = 3;

    public const int MAX_TOKEN_LENGTH = 2048;

    private const array SHOPPER_CODES = ['missing-input-response', 'invalid-input-response', 'timeout-or-duplicate'];

    public function __construct(
        private readonly CurlFactory $curlFactory,
        private readonly ValidationResultFactory $resultFactory,
        private readonly ErrorMessagesProvider $messages,
        private readonly LoggerInterface $logger,
        private readonly AllowedHostnames $hostnames
    ) {
    }

    public function isValid(string $reCaptchaResponse, ValidationConfigInterface $validationConfig): ValidationResult
    {
        $token = trim($reCaptchaResponse);
        if ($token === '') {
            return $this->failure(['missing-input-response']);
        }
        if (strlen($token) > self::MAX_TOKEN_LENGTH) {
            return $this->failure(['invalid-input-response']);
        }
        if ($validationConfig->getPrivateKey() === '') {
            $this->logger->error('Cloudflare Turnstile verification skipped: the secret key is not configured.');

            return $this->failure(['missing-input-secret']);
        }

        try {
            $curl = $this->curlFactory->create();
            $curl->setTimeout(self::TIMEOUT_SECONDS);
            $curl->setOption(CURLOPT_CONNECTTIMEOUT, self::CONNECT_TIMEOUT_SECONDS);
            $curl->post(self::ENDPOINT, $this->parameters($token, $validationConfig));
            $status = (int)$curl->getStatus();
            $body = (string)$curl->getBody();
        } catch (Throwable $exception) {
            $this->logger->error(
                'Cloudflare Turnstile verification failed: siteverify could not be reached.',
                ['reason' => $exception->getMessage()]
            );

            return $this->failure(['connection-failed']);
        }

        if ($status !== 200) {
            $this->logger->error(
                'Cloudflare Turnstile verification failed: siteverify answered with an unexpected status.',
                ['status' => $status]
            );

            return $this->failure(['bad-response']);
        }

        $payload = json_decode($body, true);
        if (!is_array($payload)) {
            $this->logger->error('Cloudflare Turnstile verification failed: siteverify answered with invalid JSON.');

            return $this->failure(['invalid-json']);
        }

        if (($payload['success'] ?? false) === true) {
            return $this->failure($this->mismatches($payload, $validationConfig));
        }

        return $this->failure($this->codesOf($payload));
    }

    private function mismatches(array $payload, ValidationConfigInterface $validationConfig): array
    {
        $codes = [];

        $received = strtolower(trim((string)($payload['hostname'] ?? '')));
        $expected = $this->hostnames->get();
        if (!in_array($received, $expected, true)) {
            $this->logger->error(
                'Cloudflare Turnstile verification failed: the token was issued for another hostname.',
                ['expected' => $expected, 'received' => $received]
            );
            $codes[] = 'hostname-mismatch';
        }

        $expectedAction = $validationConfig instanceof TurnstileValidationConfig
            ? $validationConfig->getExpectedAction()
            : '';
        $receivedAction = (string)($payload['action'] ?? '');
        if ($expectedAction !== '' && $receivedAction !== $expectedAction) {
            $this->logger->error(
                'Cloudflare Turnstile verification failed: the token was issued for another form.',
                ['expected' => $expectedAction, 'received' => $receivedAction]
            );
            $codes[] = 'action-mismatch';
        }

        return $codes;
    }

    private function parameters(string $token, ValidationConfigInterface $validationConfig): array
    {
        $parameters = ['secret' => $validationConfig->getPrivateKey(), 'response' => $token];
        if ($validationConfig->getRemoteIp() !== '') {
            $parameters['remoteip'] = $validationConfig->getRemoteIp();
        }

        return $parameters;
    }

    private function codesOf(array $payload): array
    {
        $codes = [];
        foreach ((array)($payload['error-codes'] ?? []) as $code) {
            if (is_string($code) && $code !== '') {
                $codes[] = $code;
            }
        }
        $codes = $codes === [] ? ['unknown-error'] : array_values(array_unique($codes));

        $technical = array_values(array_diff($codes, self::SHOPPER_CODES));
        if ($technical !== []) {
            $this->logger->error(
                'Cloudflare Turnstile verification failed: siteverify rejected the request.',
                ['error-codes' => $technical]
            );
        }

        return $codes;
    }

    private function failure(array $codes): ValidationResult
    {
        $errors = [];
        foreach ($codes as $code) {
            $errors[$code] = $this->messages->getErrorMessage($code);
        }

        return $this->resultFactory->create(['errors' => $errors]);
    }
}
