<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */

declare(strict_types=1);

namespace MageObsidian\Checkout\Model;

use Magento\Checkout\Model\Session as CheckoutSession;

/**
 * Where a payment method wants the shopper next, held between the order being
 * placed and the island acting on it.
 *
 * A gateway computes that URL while it places the order - it needs the token its
 * own API just handed back - so it is not knowable when the checkout renders, and
 * REST answers with an order id alone. The platform reads it off the quote payment
 * (Magento\Checkout\Model\Type\Onepage::saveOrder does the same); this keeps it for
 * the one navigation that follows.
 */
class PlaceRedirect
{
    public const string SESSION_KEY = 'mage_obsidian_place_redirect';

    public const string POST_PAYMENT_KEY = 'mage_obsidian_handover_post';

    public const string POST_SESSION_KEY = 'mage_obsidian_place_redirect_post';

    private const string FIELD_NAME = '/^[A-Za-z0-9_.\[\]-]{1,128}$/';

    /**
     * @param CheckoutSession $checkoutSession
     */
    public function __construct(private readonly CheckoutSession $checkoutSession)
    {
    }

    /**
     * Remember where the method wants the shopper. An empty URL clears it.
     *
     * @param string $url
     * @return void
     */
    public function remember(string $url): void
    {
        $trimmed = trim($url);
        $this->checkoutSession->setData(self::SESSION_KEY, $trimmed === '' ? null : $trimmed);
    }

    /**
     * The remembered URL, cleared as it is read: it belongs to one order only.
     *
     * @return string
     */
    public function take(): string
    {
        return (string)$this->checkoutSession->getData(self::SESSION_KEY, true);
    }

    /**
     * Remember a form the method wants the shopper to post to its gateway. An empty
     * action clears it.
     *
     * @param string $action
     * @param array<string, mixed> $fields
     * @return void
     */
    public function rememberPost(string $action, array $fields): void
    {
        $action = trim($action);
        $this->checkoutSession->setData(
            self::POST_SESSION_KEY,
            $action === '' ? null : ['action' => $action, 'fields' => $this->sanitiseFields($fields)]
        );
    }

    /**
     * @return bool
     */
    public function hasPost(): bool
    {
        return is_array($this->checkoutSession->getData(self::POST_SESSION_KEY));
    }

    /**
     * The remembered form, cleared as it is read.
     *
     * @return array{action: string, fields: array<string, string>}|null
     */
    public function takePost(): ?array
    {
        $post = $this->checkoutSession->getData(self::POST_SESSION_KEY, true);
        if (!is_array($post) || !is_string($post['action'] ?? null) || !is_array($post['fields'] ?? null)) {
            return null;
        }

        return ['action' => $post['action'], 'fields' => $post['fields']];
    }

    /**
     * @param array<string, mixed> $fields
     * @return array<string, string>
     */
    private function sanitiseFields(array $fields): array
    {
        $clean = [];
        foreach ($fields as $name => $value) {
            $name = (string)$name;
            if (preg_match(self::FIELD_NAME, $name) === 1 && (is_scalar($value) || $value === null)) {
                $clean[$name] = (string)$value;
            }
        }

        return $clean;
    }
}
